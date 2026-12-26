"use client";

/**
 * Manual drawing, onthegomap-style: tap the map and each new leg follows
 * walkable streets from the last point. Drag a point to move it, drag the
 * line to bend it, right-click / long-press for per-point and per-leg
 * options, or switch to Freehand and draw where there are no streets (parks,
 * plazas). Distance and run time update live in the corner.
 *
 * The route is points + one mode per leg (lib/tapRoute); leg geometry lives
 * in a cache keyed by (from, to, mode), so undo/redo never refetches a leg
 * it has already routed and a late fetch can never overwrite a newer edit.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { Map as LeafletMap, LeafletMouseEvent } from "leaflet";
import { fetchMapboxWalkingDirectionsJson } from "../lib/mapboxClient";
import {
  EMPTY_TAP_ROUTE,
  addPoint,
  addStroke,
  assembleLegs,
  closeLoop,
  insertPoint,
  isClosedLoop,
  isDrawn,
  joinLegs,
  legCount,
  lineLengthMeters,
  missingStreetLegs,
  movePoint,
  outAndBack,
  removeLastPoint,
  removePoint,
  reverseRoute,
  setLegMode,
  simplifyLine,
  type LatLng,
  type LegGeometry,
  type LegMode,
  type TapRouteState,
} from "../lib/tapRoute";
import { haversineMeters } from "../lib/haversine";
import { useRunnerProfile } from "../lib/runnerProfile";
import MapChunkFallback from "./MapChunkFallback";
import MapStepSplitLayout from "./MapStepSplitLayout";
import type { RouteContextRequest } from "./routeMap/RouteMapLayers";
import {
  DistanceBadge,
  Icons,
  isTypingTarget,
  MapPill,
  PillButton,
  RouteContextMenu,
  type ContextMenuItem,
} from "./routeMap/RouteMapChrome";

const StepTapRouteMap = dynamic(() => import("./StepTapRouteMap"), {
  ssr: false,
  loading: () => <MapChunkFallback className="h-full min-h-0" />,
});

const HISTORY_LIMIT = 200;
/** A freehand line this close (on screen) to a route end joins onto it. */
const JOIN_PX = 26;
/** How long the "we don't check this" note stays up after switching to Freehand. */
const FREEHAND_NOTE_MS = 7000;

async function routeWalkingLeg(from: LatLng, to: LatLng): Promise<LegGeometry> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 250 * 2 ** (attempt - 1)));
    try {
      const data = (await fetchMapboxWalkingDirectionsJson({
        coordinates: [from, to],
        steps: false,
        overview: "full",
      })) as { routes?: { geometry?: { coordinates?: [number, number][] } }[] };
      const coords = data.routes?.[0]?.geometry?.coordinates;
      if (coords && coords.length >= 2) {
        return { coords: coords.map(([lng, lat]) => [lat, lng] as LatLng), fallback: false };
      }
    } catch {
      /* retry */
    }
  }
  return { coords: [from, to], fallback: true };
}

export type TapRouteResult = {
  route: TapRouteState;
  coordinates: [number, number][];
  distanceMeters: number;
};

type Props = {
  defaultCenter: [number, number];
  initialRoute?: TapRouteState | null;
  /** Every edit, so the drawing survives leaving the page. */
  onRouteChange?: (route: TapRouteState) => void;
  onBack: () => void;
  onSwitchToSketch?: () => void;
  onComplete: (r: TapRouteResult) => void;
};

export default function StepTapRoute({
  defaultCenter,
  initialRoute,
  onRouteChange,
  onBack,
  onSwitchToSketch,
  onComplete,
}: Props) {
  const [route, setRoute] = useState<TapRouteState>(initialRoute ?? EMPTY_TAP_ROUTE);
  const [past, setPast] = useState<TapRouteState[]>([]);
  const [future, setFuture] = useState<TapRouteState[]>([]);
  const [mode, setMode] = useState<"streets" | "freehand">("streets");
  /**
   * Freehand with a mouse has no second finger to move the map with: the
   * "Move map" button, or holding Space, puts the pen down meanwhile.
   */
  const [moveMap, setMoveMap] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const moving = mode === "freehand" && (moveMap || spaceHeld);
  /** Freehand lines are never checked against streets: say so on every switch. */
  const [freehandNote, setFreehandNote] = useState(false);
  const switchMode = useCallback((next: "streets" | "freehand") => {
    setMode(next);
    setMoveMap(false);
    setSpaceHeld(false);
    if (next !== mode) setFreehandNote(next === "freehand");
  }, [mode]);
  useEffect(() => {
    if (mode !== "freehand") return;
    const onSpace = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTypingTarget(e.target)) return;
      // Not a page scroll, nor a press of the button clicked last.
      e.preventDefault();
      if (!e.repeat) setSpaceHeld(e.type === "keydown");
    };
    const release = () => setSpaceHeld(false);
    window.addEventListener("keydown", onSpace);
    window.addEventListener("keyup", onSpace);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", onSpace);
      window.removeEventListener("keyup", onSpace);
      window.removeEventListener("blur", release);
    };
  }, [mode]);
  useEffect(() => {
    if (!freehandNote) return;
    const t = window.setTimeout(() => setFreehandNote(false), FREEHAND_NOTE_MS);
    return () => window.clearTimeout(t);
  }, [freehandNote]);
  const [selected, setSelected] = useState<number | null>(null);
  const [menu, setMenu] = useState<RouteContextRequest | null>(null);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [profile, setProfile] = useRunnerProfile();

  // Leg geometry cache; `cacheVersion` re-renders when a fetch lands.
  const cacheRef = useRef(new Map<string, LegGeometry>());
  const inFlightRef = useRef(new Set<string>());
  const [cacheVersion, setCacheVersion] = useState(0);
  const mapRef = useRef<LeafletMap | null>(null);
  const menuClosedAtRef = useRef(0);
  const routeRef = useRef(route);
  routeRef.current = route;
  // layout effect: saved before the line is even on screen
  useLayoutEffect(() => onRouteChange?.(route), [onRouteChange, route]);

  const commit = useCallback((next: TapRouteState) => {
    const cur = routeRef.current;
    if (next === cur) return;
    setPast((p) => [...p.slice(-HISTORY_LIMIT + 1), cur]);
    setFuture([]);
    setRoute(next);
    setSelected(null);
  }, []);

  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      const prev = p[p.length - 1]!;
      setFuture((f) => [routeRef.current, ...f]);
      setRoute(prev);
      setSelected(null);
      return p.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0]!;
      setPast((p) => [...p, routeRef.current]);
      setRoute(next);
      setSelected(null);
      return f.slice(1);
    });
  }, []);

  // Route every street leg the cache does not have yet.
  useEffect(() => {
    const todo = missingStreetLegs(route, cacheRef.current).filter(
      (l) => !inFlightRef.current.has(l.key),
    );
    for (const leg of todo) {
      inFlightRef.current.add(leg.key);
      void routeWalkingLeg(leg.from, leg.to).then((geom) => {
        inFlightRef.current.delete(leg.key);
        cacheRef.current.set(leg.key, geom);
        setCacheVersion((v) => v + 1);
      });
    }
  }, [route]);

  const legs = useMemo(
    () => assembleLegs(route, cacheRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [route, cacheVersion],
  );
  const line = useMemo(() => joinLegs(legs), [legs]);
  const meters = useMemo(() => lineLengthMeters(line), [line]);
  const pending = legs.some((l) => l.pending);
  const fallbackCount = legs.filter((l) => l.fallback).length;
  const mapLegs = useMemo(
    () =>
      legs.map((l) => ({
        coords: l.coords,
        pending: l.pending,
        fallback: l.fallback,
        straight: l.mode === "straight",
      })),
    [legs],
  );

  const fitRoute = useCallback(() => {
    const m = mapRef.current;
    if (!m || line.length < 2) return;
    m.fitBounds(line.map(([a, b]) => [a, b] as [number, number]), {
      padding: [60, 60],
      maxZoom: 17,
    });
  }, [line]);

  // Reopening a saved route: frame it once the map exists.
  const didInitialFit = useRef(false);
  const [reopened] = useState(() => joinLegs(assembleLegs(initialRoute ?? EMPTY_TAP_ROUTE, new Map())));
  const handleMapReady = useCallback(
    (m: LeafletMap) => {
      mapRef.current = m;
      if (!didInitialFit.current && reopened.length >= 2) {
        didInitialFit.current = true;
        m.fitBounds(reopened.map(([a, b]) => [a, b] as [number, number]), {
          padding: [60, 60],
          maxZoom: 17,
          animate: false,
        });
      }
    },
    [reopened],
  );

  const locate = useCallback(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => mapRef.current?.setView([pos.coords.latitude, pos.coords.longitude], 16),
      () => {},
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }, []);

  const toggleUnit = useCallback(() => {
    setProfile({ ...profile, unit: profile.unit === "mi" ? "km" : "mi" });
  }, [profile, setProfile]);

  const handleMapClick = useCallback(
    (at: LatLng, e: LeafletMouseEvent) => {
      // A click that only dismissed the menu must not also add a point.
      if (moving || menu || Date.now() - menuClosedAtRef.current < 400) return;
      const oe = e.originalEvent;
      // Ctrl / Cmd: one straight leg (onthegomap's control-click).
      const flip = Boolean(oe && (oe.ctrlKey || oe.metaKey));
      const legMode: LegMode = flip ? "straight" : "streets";
      commit(addPoint(routeRef.current, at, legMode));
    },
    [commit, menu, moving],
  );

  const handleStroke = useCallback(
    (stroke: LatLng[], mpp: number) => {
      commit(addStroke(routeRef.current, simplifyLine(stroke, Math.max(1, mpp * 1.5)), mpp * JOIN_PX));
    },
    [commit],
  );

  /** Freehand mode, a tap without drawing: a straight line to there. */
  const handleFreehandTap = useCallback(
    (at: LatLng, mpp: number) => {
      if (Date.now() - menuClosedAtRef.current < 400) return;
      const r = routeRef.current;
      const nearStart = r.points.length > 0 && haversineMeters(r.points[0]!, at) <= mpp * JOIN_PX;
      if (nearStart) {
        if (r.points.length >= 3) commit(closeLoop(r, "straight"));
        return;
      }
      commit(addPoint(r, at, "straight"));
    },
    [commit],
  );

  const handlePointClick = useCallback(
    (index: number, e: LeafletMouseEvent) => {
      const r = routeRef.current;
      if (e.originalEvent?.shiftKey) {
        commit(removePoint(r, index));
        return;
      }
      // Tapping the start closes the loop, like routing "back to here".
      if (!moving && index === 0 && r.points.length >= 3 && !isClosedLoop(r)) {
        commit(closeLoop(r, "streets"));
        return;
      }
      setSelected((s) => (s === index ? null : index));
    },
    [commit, moving],
  );

  const handlePointDragEnd = useCallback(
    (index: number, to: LatLng) => {
      const r = routeRef.current;
      // A closed loop's start and finish are the same place: move both.
      if (isClosedLoop(r) && (index === 0 || index === r.points.length - 1)) {
        commit(movePoint(movePoint(r, 0, to), r.points.length - 1, to));
        return;
      }
      commit(movePoint(r, index, to));
    },
    [commit],
  );

  const handleLineDragInsert = useCallback(
    (legIndex: number, from: LatLng, to: LatLng) => {
      commit(insertPoint(routeRef.current, legIndex, to, from));
    },
    [commit],
  );

  const removeSelectedOrLast = useCallback(() => {
    const r = routeRef.current;
    if (selected !== null) commit(removePoint(r, selected));
    else commit(removeLastPoint(r));
  }, [commit, selected]);

  // Keyboard shortcuts (onthegomap's set where it applies).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if ((mod && k === "z" && e.shiftKey) || (!mod && k === "y") || (mod && k === "y")) {
        e.preventDefault();
        redo();
      } else if (k === "z") {
        e.preventDefault();
        undo();
      } else if (k === "delete" || k === "backspace") {
        e.preventDefault();
        removeSelectedOrLast();
      } else if (mod) {
        return;
      } else if (k === "f") {
        fitRoute();
      } else if (k === "u") {
        toggleUnit();
      } else if (k === "r") {
        switchMode(mode === "streets" ? "freehand" : "streets");
      } else if (k === "v") {
        commit(reverseRoute(routeRef.current));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commit, fitRoute, mode, redo, removeSelectedOrLast, switchMode, toggleUnit, undo]);

  const menuItems = useMemo((): ContextMenuItem[] => {
    if (!menu) return [];
    const r = route;
    if (menu.target.kind === "point") {
      const i = menu.target.index;
      const incoming = i > 0 ? r.modes[i - 1] : undefined;
      const items: ContextMenuItem[] = [];
      if (incoming) {
        items.push(
          {
            label: "Follow streets to here",
            icon: Icons.walk,
            checked: incoming === "streets",
            onSelect: () => commit(setLegMode(routeRef.current, i - 1, "streets")),
          },
          {
            label: "Straight line to here",
            icon: Icons.ruler,
            checked: incoming === "straight",
            onSelect: () => commit(setLegMode(routeRef.current, i - 1, "straight")),
          },
        );
      }
      if (i === r.points.length - 1 && r.points.length >= 3 && !isClosedLoop(r)) {
        items.push({
          label: "Route back to start",
          icon: Icons.loop,
          onSelect: () => commit(closeLoop(routeRef.current, "streets")),
        });
      }
      items.push({
        label: "Remove point",
        icon: Icons.clear,
        onSelect: () => commit(removePoint(routeRef.current, i)),
      });
      return items;
    }
    const { legIndex, at } = menu.target;
    const legMode = r.modes[legIndex];
    return [
      {
        label: "Add point here",
        icon: Icons.dots,
        onSelect: () => commit(insertPoint(routeRef.current, legIndex, at)),
      },
      {
        label: "Follow streets",
        icon: Icons.walk,
        checked: legMode === "streets",
        onSelect: () => commit(setLegMode(routeRef.current, legIndex, "streets")),
      },
      {
        label: "Straight line",
        icon: Icons.ruler,
        checked: legMode === "straight",
        onSelect: () => commit(setLegMode(routeRef.current, legIndex, "straight")),
      },
    ];
  }, [menu, route, commit]);

  const closeMenu = useCallback(() => {
    menuClosedAtRef.current = Date.now();
    setMenu(null);
  }, []);

  const canFinish = line.length >= 2 && !pending;
  const handleDone = useCallback(() => {
    if (!canFinish) return;
    onComplete({
      route: routeRef.current,
      coordinates: line.map(([a, b]) => [a, b] as [number, number]),
      distanceMeters: Math.round(meters),
    });
  }, [canFinish, line, meters, onComplete]);

  const nPoints = route.points.length;
  /** phones: the how-to list above the map, closed until asked for */
  const [tipsOpen, setTipsOpen] = useState(false);

  return (
    <MapStepSplitLayout
      railCollapsed={railCollapsed}
      onToggleRail={() => setRailCollapsed((c) => !c)}
      sidebar={
        <>
          <div className="pace-highlight flex flex-col gap-0.5">
            <span className="font-bebas text-xs tracking-[0.12em] text-pace-yellow">
              Draw your route
            </span>
            <span className="font-dm text-[11px] leading-snug text-pace-muted">
              {moving ? "Drag to move the map." : mode === "freehand" ? "Drag on the map to draw." : "Tap the map. We follow the streets."}
            </span>
          </div>
          {/* a phone shows this panel above the map: with the tips open it left a
              250 px strip of map to draw on (Nov 12), so there they sit behind a tap */}
          <button
            type="button"
            aria-expanded={tipsOpen}
            onClick={() => setTipsOpen((o) => !o)}
            className="mt-2 block py-1.5 font-dm text-[13px] font-semibold text-pace-blue lg:hidden"
          >
            {tipsOpen ? "Hide drawing tips" : "Show drawing tips"}
          </button>
          <ul
            className={`mt-3 space-y-1.5 font-dm text-[12px] leading-snug text-pace-ink/80 lg:block ${tipsOpen ? "" : "hidden"}`}
          >
            <li>
              <strong className="text-pace-ink">Drag a point</strong>{" "}to move it.{" "}
              <strong className="text-pace-ink">Drag the line</strong>{" "}to bend it.
            </li>
            <li>
              <strong className="text-pace-ink">Right-click</strong>{" "}(long-press on a phone) for more.
            </li>
            <li>
              <strong className="text-pace-ink">Follow streets</strong>{" "}keeps you on the roads.{" "}
              <strong className="text-pace-ink">Freehand</strong>{" "}goes wherever you draw, good for parks. We don&apos;t check if you can run it.
            </li>
            <li>
              Moving the map in Freehand: two fingers on a phone. On a computer, press{" "}
              <strong className="text-pace-ink">Move map</strong>{" "}or hold the space bar and drag.
            </li>
            <li>
              Tap the <span className="font-semibold text-green-700">green start</span>{" "}
              to close the loop.
            </li>
          </ul>
          {fallbackCount > 0 ? (
            <p className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 font-dm text-[11px] text-amber-900">
              {fallbackCount} leg{fallbackCount === 1 ? "" : "s"} missed the streets (amber dashes). Move the points nearby onto a street.
            </p>
          ) : null}
          <p className="mt-3 hidden font-dm text-[10px] text-pace-muted lg:block">
            Keys: Z undo · Y redo · Del remove point · R streets or freehand · Space move map · V reverse · F fit · U km/mi
          </p>
          {onSwitchToSketch ? (
            <button
              type="button"
              onClick={onSwitchToSketch}
              className="pace-tap mt-3 block font-dm text-[11px] font-semibold text-pace-blue underline-offset-2 hover:underline max-lg:mt-1 max-lg:text-[13px]"
            >
              Sketch a shape, then snap it to streets
            </button>
          ) : null}
        </>
      }
      sidebarFooter={
        <div className="flex gap-2">
          <button type="button" onClick={onBack} className="pace-toolbar-btn px-3 py-2">
            Back
          </button>
          <button
            type="button"
            disabled={!canFinish}
            onClick={handleDone}
            className="pace-toolbar-btn-primary flex-1 px-3 py-2 font-bebas tracking-[0.08em] disabled:opacity-40"
          >
            {pending ? "Routing…" : nPoints < 2 ? (mode === "freehand" ? "Draw to start" : "Tap the map to start") : "Done — export →"}
          </button>
        </div>
      }
      map={
        <div className="relative h-full min-h-0 w-full">
          <StepTapRouteMap
            center={defaultCenter}
            legs={mapLegs}
            line={line}
            points={route.points}
            selectedIndex={selected}
            unit={profile.unit}
            onMapReady={handleMapReady}
            onMapClick={handleMapClick}
            onPointClick={handlePointClick}
            onPointDragEnd={handlePointDragEnd}
            onLineDragInsert={handleLineDragInsert}
            onContextMenu={setMenu}
            freehand={mode === "freehand" && !moving}
            onStroke={handleStroke}
            onFreehandTap={handleFreehandTap}
          />

          <MapPill className={`top-3 max-sm:left-2 ${railCollapsed ? "left-3 lg:left-[7.25rem]" : "left-3"}`}>
            <PillButton label="Clear route" onClick={() => commit(EMPTY_TAP_ROUTE)} disabled={!nPoints}>
              {Icons.clear}
            </PillButton>
            <PillButton label="Undo" shortcut="Z" onClick={undo} disabled={!past.length}>
              {Icons.undo}
            </PillButton>
            <PillButton label="Redo" shortcut="Y" onClick={redo} disabled={!future.length}>
              {Icons.redo}
            </PillButton>
            <PillButton
              label="Reverse direction"
              shortcut="V"
              onClick={() => commit(reverseRoute(route))}
              disabled={legCount(route) < 1}
            >
              {Icons.reverse}
            </PillButton>
            <PillButton
              label="Out and back"
              onClick={() => commit(outAndBack(route))}
              disabled={legCount(route) < 1}
            >
              {Icons.outBack}
            </PillButton>
            <PillButton
              label="Close the loop"
              onClick={() => commit(closeLoop(route, mode === "freehand" ? "straight" : "streets"))}
              disabled={nPoints < 3 || isClosedLoop(route)}
            >
              {Icons.loop}
            </PillButton>
          </MapPill>

          {/* With words, not icons alone (Ralph, Dec 26: "not clear what the
              difference is"). Its own row under the toolbar on anything narrower
              than a laptop, where the two would overlap. */}
          <MapPill className="left-1/2 top-3 -translate-x-1/2 max-xl:top-[4.1rem] max-sm:left-2 max-sm:translate-x-0">
            <PillButton
              words
              label="Follow streets"
              shortcut="R"
              active={mode === "streets"}
              onClick={() => switchMode("streets")}
            >
              {Icons.walk}
            </PillButton>
            <PillButton
              words
              label="Freehand"
              shortcut="R"
              active={mode === "freehand" && !moving}
              onClick={() => switchMode("freehand")}
            >
              {Icons.pencil}
            </PillButton>
            {mode === "freehand" ? (
              /* only where there is a mouse: fingers already move the map */
              <span className="hidden [@media(any-pointer:fine)]:contents">
                <PillButton words label="Move map" shortcut="hold Space" active={moving} onClick={() => setMoveMap((m) => !m)}>
                  {Icons.move}
                </PillButton>
              </span>
            ) : null}
          </MapPill>

          <MapPill className="bottom-3 left-3">
            <PillButton label="Fit route to screen" shortcut="F" onClick={fitRoute} disabled={line.length < 2}>
              {Icons.fit}
            </PillButton>
            <PillButton label="Find your location" onClick={locate}>
              {Icons.locate}
            </PillButton>
          </MapPill>

          <MapPill className="bottom-[5.25rem] right-3 flex-col max-sm:hidden">
            <PillButton label="Zoom in" onClick={() => mapRef.current?.zoomIn()}>
              <span className="text-lg leading-none">+</span>
            </PillButton>
            <PillButton label="Zoom out" onClick={() => mapRef.current?.zoomOut()}>
              <span className="text-lg leading-none">−</span>
            </PillButton>
          </MapPill>

          <DistanceBadge
            meters={meters}
            profile={profile}
            onToggleUnit={toggleUnit}
            busy={pending}
          />

          {/* never in the way of the pen: presses go straight through */}
          <div className="pointer-events-none absolute left-1/2 top-16 z-[1000] flex w-max max-w-[calc(100%-1rem)] -translate-x-1/2 flex-col items-center gap-1.5 text-center max-xl:top-[7.6rem]">
            <div role="status">
              {freehandNote ? (
                <p className="rounded-xl border-2 border-pace-yellow bg-white px-3 py-1.5 font-dm text-xs font-semibold text-pace-ink shadow">
                  Heads up: we don&apos;t check if you can run a freehand line.
                </p>
              ) : null}
            </div>
            {nPoints === 0 || (mode === "freehand" && !route.modes.some(isDrawn)) ? (
              <p className="rounded-full bg-pace-ink/80 px-3 py-1.5 font-dm text-xs font-semibold text-white shadow">
                {moving ? "Drag to move the map" : mode === "freehand" ? "Drag to draw your line" : "Tap the map to place your start"}
              </p>
            ) : null}
          </div>

          {menu ? (
            <RouteContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={closeMenu} />
          ) : null}
        </div>
      }
    />
  );
}
