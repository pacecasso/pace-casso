"use client";

/** The map of RouteEditor: static react-leaflet imports in one client-only module, like StepTapRouteMap. */

import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Polyline, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { OSM_TILE_ATTRIBUTION, OSM_TILE_URL } from "../lib/mapAttribution";
import { part, pointAt, type Stretch } from "../lib/routeEdit";
import { projectOntoLine, type LatLng } from "../lib/tapRoute";
import { useLeafletContainerId } from "../lib/useLeafletContainerId";
import LeafletInvalidateOnResize from "./LeafletInvalidateOnResize";

/** a thumb is wider than a line: a tap this near counts as on it */
const TAP_PX = 28;

const icon = (size: number, dot: string) =>
  L.divIcon({
    className: "",
    html: `<div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center">${dot}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
const dot = (px: number, fill: string, border: string) =>
  `<div style="width:${px}px;height:${px}px;border-radius:99px;background:${fill};border:3px solid ${border};box-shadow:0 1px 5px rgba(0,0,0,.5)"></div>`;
const START = icon(24, dot(18, "#16a34a", "#fff"));
const FINISH = icon(20, dot(14, "#111827", "#fff"));
const GRIP = icon(44, dot(22, "#fff", "#0d0d0d"));

export type Cut = { line: LatLng[]; at: Stretch };
export type Grab = { line: LatLng[]; m: number; stretch: Stretch };

type Props = {
  /** the route as it was before any change, shown faintly */
  original: LatLng[];
  line: LatLng[];
  cut: Cut | null;
  grab: Grab | null;
  busy: boolean;
  /** counts up each time the whole route is asked for */
  fit: number;
  /** the handle also follows a mouse along the line */
  follow: boolean;
  onTap: (m: number | null) => void;
  onHover: (m: number) => void;
  onCut: (at: Stretch) => void;
  onPull: (to: LatLng) => void;
};

function Events({ line, busy, follow, onTap, onHover }: Pick<Props, "line" | "busy" | "follow" | "onTap" | "onHover">) {
  const map = useMap();
  const spot = (e: L.LeafletMouseEvent) => {
    const hit = projectOntoLine(line, [e.latlng.lat, e.latlng.lng]);
    if (!hit || map.latLngToContainerPoint(hit.point).distanceTo(e.containerPoint) > TAP_PX) return null;
    return hit.alongM;
  };
  useMapEvents({
    click: (e) => void (busy || onTap(spot(e))),
    mousemove: (e) => {
      // buttons: a map or handle being dragged
      if (!follow || busy || e.originalEvent.buttons) return;
      const m = spot(e);
      if (m !== null) onHover(m);
    },
  });
  return null;
}

/** a short stretch on a phone is hidden under its own two dots: go closer */
function Closer({ cut }: { cut: Cut | null }) {
  const map = useMap();
  useEffect(() => {
    if (!cut) return;
    const s = part(cut.line, cut.at.from, cut.at.to);
    const box = L.latLngBounds(s);
    const [a, b] = [map.latLngToContainerPoint(box.getSouthWest()), map.latLngToContainerPoint(box.getNorthEast())];
    if (a.distanceTo(b) < 90) map.flyToBounds(box, { padding: [90, 90], maxZoom: 17, duration: 0.5 });
  }, [map, cut]);
  return null;
}

function Fit({ line, again }: { line: LatLng[]; again: number }) {
  const map = useMap();
  // once, and when asked: in between the view is the runner's
  useEffect(() => {
    map.fitBounds(L.latLngBounds(line), { padding: [30, 30], maxZoom: 17, animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, again]);
  return null;
}

/** one end of the stretch to take out: slides along the line */
function CutEnd({ cut, end, onLive, onDone }: { cut: Cut; end: "from" | "to"; onLive: (s: Stretch) => void; onDone: (s: Stretch) => void }) {
  // a new position only when the stretch changes, or Leaflet would pull the handle back mid-drag
  const position = useMemo(() => pointAt(cut.line, cut.at[end]), [cut, end]);
  const slid = (e: L.LeafletEvent): Stretch => {
    const { lat, lng } = (e.target as L.Marker).getLatLng();
    const now = cut.at[end];
    // the route may pass here twice: stay on the pass the handle is on
    const low = Math.max(end === "from" ? 0 : cut.at.from + 10, now - 1200);
    const high = Math.min(end === "from" ? cut.at.to - 10 : Infinity, now + 1200);
    const hit = projectOntoLine(part(cut.line, low, high), [lat, lng]);
    return hit ? { ...cut.at, [end]: low + hit.alongM } : cut.at;
  };
  return (
    <Marker
      position={position}
      icon={GRIP}
      draggable
      autoPan
      zIndexOffset={1000}
      title={end === "from" ? "Slide to where the stray line begins" : "Slide to where the stray line ends"}
      eventHandlers={{ drag: (e) => onLive(slid(e)), dragend: (e) => onDone(slid(e)) }}
    />
  );
}

export default function RouteEditorMap({ original, line, cut, grab, busy, fit, follow, onTap, onHover, onCut, onPull }: Props) {
  const id = useLeafletContainerId();
  const [live, setLive] = useState<Stretch | null>(null);
  const [ghost, setGhost] = useState<LatLng | null>(null);
  useEffect(() => setLive(null), [cut]);
  useEffect(() => setGhost(null), [grab]);
  const grip = useMemo(() => grab && pointAt(grab.line, grab.m), [grab]);
  const red = useMemo(() => {
    const s = live ?? cut?.at;
    return cut && s ? part(cut.line, s.from, s.to) : null;
  }, [cut, live]);

  return (
    <MapContainer id={id} center={line[0]} zoom={14} className="z-0 h-full w-full" zoomControl={false} doubleClickZoom={false}>
      <TileLayer attribution={OSM_TILE_ATTRIBUTION} url={OSM_TILE_URL} opacity={0.75} />
      <LeafletInvalidateOnResize />
      <Fit line={line} again={fit} />
      <Closer cut={cut} />
      <Events line={line} busy={busy} follow={follow} onTap={onTap} onHover={onHover} />
      {original !== line ? <Polyline positions={original} pathOptions={{ color: "#6b7280", weight: 3, opacity: 0.6, dashArray: "2 7", interactive: false }} /> : null}
      <Polyline positions={line} pathOptions={{ color: "#fff", weight: 9, opacity: 0.9, interactive: false }} />
      <Polyline positions={line} pathOptions={{ color: "#b91c1c", weight: 5, opacity: busy ? 0.5 : 1, interactive: false }} />
      {red ? <Polyline positions={red} pathOptions={{ color: "#111827", weight: 8, opacity: 0.95, dashArray: "1 11", interactive: false }} /> : null}
      {ghost && grab ? (
        <Polyline
          positions={[pointAt(grab.line, grab.stretch.from), ghost, pointAt(grab.line, grab.stretch.to)]}
          pathOptions={{ color: "#111827", weight: 3, dashArray: "4 7", interactive: false }}
        />
      ) : null}
      <Marker position={line[line.length - 1]} icon={FINISH} interactive={false} />
      <Marker position={line[0]} icon={START} interactive={false} />
      {cut && !busy ? (
        <>
          <CutEnd cut={cut} end="from" onLive={setLive} onDone={onCut} />
          <CutEnd cut={cut} end="to" onLive={setLive} onDone={onCut} />
        </>
      ) : null}
      {grab && grip && !busy ? (
        <Marker
          position={grip}
          icon={GRIP}
          draggable
          autoPan
          zIndexOffset={1000}
          title="Drag to another street"
          eventHandlers={{
            drag: (e) => {
              const { lat, lng } = (e.target as L.Marker).getLatLng();
              setGhost([lat, lng]);
            },
            dragend: (e) => {
              const { lat, lng } = (e.target as L.Marker).getLatLng();
              onPull([lat, lng]);
            },
          }}
        />
      ) : null}
    </MapContainer>
  );
}
