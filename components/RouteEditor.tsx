"use client";

/**
 * Small fixes to a finished route, over the whole screen (Ralph, Dec 26): move
 * the start, take out a stray line, pull a part over to another street. The
 * edits themselves are in lib/routeEdit.ts.
 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fetchMapboxWalkingDirectionsJson } from "../lib/mapboxClient";
import { facing, gapToJoin, isLoop, moveStart, pull, pullStretch, pullVia, removeStretch, sameDrawing, startNear, strayAt, tidy, withoutTip } from "../lib/routeEdit";
import { formatDistance, useRunnerProfile } from "../lib/runnerProfile";
import { lineLengthMeters, type LatLng } from "../lib/tapRoute";
import MapChunkFallback from "./MapChunkFallback";
import type { Cut, Grab } from "./RouteEditorMap";

const RouteEditorMap = dynamic(() => import("./RouteEditorMap"), { ssr: false, loading: () => <MapChunkFallback className="h-full min-h-0" /> });

type Tool = "start" | "remove" | "move";
const TOOLS: { id: Tool; label: string; how: string }[] = [
  { id: "start", label: "Move the start", how: "Tap the spot on the red line where you want to start." },
  { id: "remove", label: "Remove a line", how: "Tap the stray line you want gone. Zoom in first if it is small." },
  { id: "move", label: "Move a line", how: "Tap the red line, then drag the white dot to another street." },
];

/** the walking way through these spots, or null when it cannot be had */
async function streets(through: LatLng[]): Promise<LatLng[] | null> {
  for (let go = 0; go < 3; go++) {
    if (go) await new Promise((r) => setTimeout(r, 300 * 2 ** go));
    try {
      const data = (await fetchMapboxWalkingDirectionsJson({ coordinates: through, steps: false })) as {
        routes?: { geometry?: { coordinates?: [number, number][] } }[];
      };
      const line = data.routes?.[0]?.geometry?.coordinates;
      return line && line.length > 1 ? line.map(([lng, lat]) => [lat, lng]) : null;
    } catch {
      /* again */
    }
  }
  return null;
}

const NO_STREETS = "We could not find the streets for that. Check your connection and try again.";

export default function RouteEditor({
  points,
  title,
  earns = false,
  onDone,
  onClose,
}: {
  points: LatLng[];
  title: string;
  /** a brand's logo: a run of it is checked against the original */
  earns?: boolean;
  onDone: (points: LatLng[]) => void;
  onClose: () => void;
}) {
  const [profile] = useRunnerProfile();
  /** every version so far; the last one is on the map */
  const [versions, setVersions] = useState<LatLng[][]>(() => [tidy(points)]);
  const [tool, setTool] = useState<Tool>("start");
  const [cut, setCut] = useState<Cut | null>(null);
  const [grab, setGrab] = useState<Grab | null>(null);
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  const [fit, setFit] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const line = versions[versions.length - 1];
  const changed = versions.length > 1;
  const long = (m: number) =>
    m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m (${Math.round((m * 3.28084) / 10) * 10} ft)` : formatDistance(m / 1000, profile.unit);

  const pick = (t: Tool) => {
    setTool(t);
    setCut(null);
    setGrab(null);
    setSay(null);
  };
  const close = useCallback(() => {
    if (changed) setLeaving(true);
    else onClose();
  }, [changed, onClose]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    box.current?.focus();
    return () => {
      document.body.style.overflow = scroll;
      before?.focus?.();
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // the gallery's preview below also closes on Escape
      e.stopImmediatePropagation();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [close]);

  /** puts a new version on the map, unless it is no longer this drawing */
  function add(next: LatLng[], text: string) {
    setCut(null);
    setGrab(null);
    const round = tidy(next.map(([a, b]) => [+a.toFixed(6), +b.toFixed(6)]));
    if (!sameDrawing(points, round)) return setSay("That would take too much of the drawing away, or put it too far off. Nothing was changed.");
    setVersions((v) => [...v, round]);
    setSay(text);
  }

  function tap(m: number | null) {
    if (m === null) return setSay("Tap on the red line itself.");
    setSay(null);
    if (tool === "start") {
      const r = moveStart(line, m);
      if (r.how === "same") return setSay(isLoop(line) ? "It starts there already." : "This route has two ends, so it can only start at one of them. It starts at the one nearer to your tap already.");
      return add(r.line, r.how === "moved" ? "Done. You start and finish at the green dot now." : "This route has two ends, so it can only start at one of them. You start at the other end now.");
    }
    // a loop is worked on from its far side, so the start is never in the way
    const f = facing(line, m);
    if (tool === "remove") setCut({ line: f.line, at: strayAt(f.line, f.m) });
    else setGrab({ line: f.line, m: f.m, stretch: pullStretch(f.line, f.m) });
  }

  async function remove() {
    if (!cut) return;
    const gap = gapToJoin(cut.line, cut.at);
    let join: LatLng[] = [];
    if (gap) {
      setBusy(true);
      const found = await streets(gap);
      setBusy(false);
      if (!found) return setSay(NO_STREETS);
      join = found;
      if (lineLengthMeters([gap[0], ...join, gap[1]]) > cut.at.to - cut.at.from - 10)
        return setSay("There is no shorter way between the two white dots, so this line has to stay. To put it on another street, use Move a line.");
    }
    const next = startNear(removeStretch(cut.line, cut.at, join), line[0]);
    add(next, `Gone. The route is ${long(Math.max(0, lineLengthMeters(line) - lineLengthMeters(next)))} shorter.`);
  }

  async function drop(to: LatLng) {
    if (!grab) return;
    setBusy(true);
    setSay(null);
    const found = await streets(pullVia(grab.line, grab.m, grab.stretch, to));
    setBusy(false);
    if (!found) {
      setGrab(null);
      return setSay(NO_STREETS);
    }
    add(startNear(pull(grab.line, grab.m, grab.stretch, withoutTip(found, to)), line[0]), "Moved. Not what you wanted? Tap Undo.");
  }

  const undo = () => {
    setVersions((v) => (v.length > 1 ? v.slice(0, -1) : v));
    setCut(null);
    setGrab(null);
    setSay(null);
  };

  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={`Edit ${title}`}
      tabIndex={-1}
      className="fixed inset-0 z-[1400] flex h-[100dvh] flex-col bg-pace-white font-dm text-pace-ink outline-none"
    >
      <div className="flex items-center justify-between gap-2 border-b border-pace-line px-3 py-2 sm:px-4">
        <div className="min-w-0">
          <h2 className="truncate font-bebas text-lg leading-tight tracking-[0.08em]">Edit {title}</h2>
          <p className="font-bebas text-sm leading-tight tracking-[0.1em] text-pace-muted">{long(lineLengthMeters(line))}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" className="pace-btn-ghost pace-btn-ghost--sm" onClick={close}>
            Cancel
          </button>
          <button type="button" disabled={!changed || busy} className="pace-btn-primary px-5 py-2 text-xs" onClick={() => onDone(line)}>
            Save
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <RouteEditorMap
          original={versions[0]}
          line={line}
          cut={cut}
          grab={grab}
          busy={busy}
          fit={fit}
          follow={tool === "move"}
          onTap={tap}
          onHover={(m) => {
            const f = facing(line, m);
            setGrab({ line: f.line, m: f.m, stretch: pullStretch(f.line, f.m) });
          }}
          onCut={(at) => setCut((c) => c && { ...c, at })}
          onPull={(to) => void drop(to)}
        />
        <button
          type="button"
          onClick={() => setFit((n) => n + 1)}
          className="absolute left-3 top-3 z-[500] min-h-11 rounded-full border border-pace-line bg-pace-white px-5 text-sm font-semibold shadow"
        >
          Whole route
        </button>
        <button
          type="button"
          disabled={!changed || busy}
          onClick={undo}
          className="absolute right-3 top-3 z-[500] min-h-11 rounded-full border border-pace-line bg-pace-white px-5 text-sm font-semibold shadow disabled:opacity-40"
        >
          Undo
        </button>
      </div>

      <div className="border-t border-pace-line px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-4">
        {leaving ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold">Leave without saving your changes?</p>
            <div className="flex gap-2">
              <button type="button" className="pace-btn-ghost pace-btn-ghost--sm" onClick={onClose}>
                Leave
              </button>
              <button type="button" className="pace-btn-primary px-5 py-2 text-xs" onClick={() => setLeaving(false)}>
                Keep editing
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 sm:flex">
              {TOOLS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={tool === t.id}
                  disabled={busy}
                  onClick={() => pick(t.id)}
                  className={`min-h-11 rounded border-2 px-2 text-[13px] font-semibold leading-tight sm:px-5 ${
                    tool === t.id ? "border-pace-blue bg-pace-blue text-white" : "border-pace-line bg-pace-white text-pace-ink"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex min-h-[3.25rem] items-center justify-between gap-3">
              <p role="status" className="text-sm leading-snug">
                {busy
                  ? "Finding the streets..."
                  : (say ??
                    (cut ? `The dotted part goes: ${long(cut.at.to - cut.at.from)}. Slide the white dots to change it.` : TOOLS.find((t) => t.id === tool)!.how))}
              </p>
              {cut ? (
                <button type="button" disabled={busy} className="pace-btn-primary shrink-0 px-5 py-2 text-xs" onClick={() => void remove()}>
                  Remove it
                </button>
              ) : tool === "start" ? (
                <button
                  type="button"
                  disabled={busy}
                  className="shrink-0 text-left text-xs font-semibold text-pace-blue underline underline-offset-2"
                  onClick={() => add([...line].reverse(), "You run it the other way round now.")}
                >
                  Run it the other way round
                </button>
              ) : null}
            </div>
            {earns ? <p className="text-xs text-pace-muted">For the reward the logo has to stay whole. Moving the start is fine.</p> : null}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
