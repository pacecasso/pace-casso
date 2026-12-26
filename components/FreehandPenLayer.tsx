"use client";

/**
 * The pen for StepTapRoute's Freehand mode: one finger (or the mouse) draws,
 * two fingers move and zoom the map as usual, a tap without moving is a tap.
 *
 * It listens in the capture phase and keeps single-finger presses from
 * Leaflet, so a line can start on top of a route point (where the last line
 * ended) without dragging that point. The mouse wheel, right-click and
 * two-finger gestures go through to Leaflet untouched.
 */

import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { LatLng } from "../lib/tapRoute";
import { ROUTE_COLOR } from "./routeMap/RouteMapLayers";

/** Below this much movement a press is a tap, not a line. */
const TAP_PX = 6;
const STEP_PX = 3;

type Props = {
  onStroke: (stroke: LatLng[], metersPerPixel: number) => void;
  onTap: (at: LatLng, metersPerPixel: number) => void;
};

export default function FreehandPenLayer({ onStroke, onTap }: Props) {
  const map = useMap();
  const live = useRef({ onStroke, onTap });
  live.current = { onStroke, onTap };

  useEffect(() => {
    const el = map.getContainer();
    const oldTouchAction = el.style.touchAction;
    const oldCursor = el.style.cursor;
    // "none": Leaflet does the two-finger zoom itself, not the browser.
    el.style.touchAction = "none";
    el.style.cursor = "crosshair";
    map.dragging.disable();
    map.boxZoom.disable();

    const down = new Set<number>();
    let active: number | null = null;
    let x0 = 0;
    let y0 = 0;
    let lastX = 0;
    let lastY = 0;
    let moved = false;
    let stroke: LatLng[] = [];
    let ink: L.Polyline | null = null;

    const at = (e: PointerEvent): LatLng => {
      const ll = map.mouseEventToLatLng(e as unknown as MouseEvent);
      return [ll.lat, ll.lng];
    };
    const drop = () => {
      active = null;
      stroke = [];
      ink?.remove();
      ink = null;
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.stopPropagation();
      down.add(e.pointerId);
      if (down.size > 1) {
        // A second finger means "move the map", so forget the line.
        drop();
        return;
      }
      active = e.pointerId;
      x0 = lastX = e.clientX;
      y0 = lastY = e.clientY;
      moved = false;
      stroke = [at(e)];
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== active) return;
      e.stopPropagation();
      if (!moved && Math.hypot(e.clientX - x0, e.clientY - y0) < TAP_PX) return;
      if (moved && Math.hypot(e.clientX - lastX, e.clientY - lastY) < STEP_PX) return;
      moved = true;
      lastX = e.clientX;
      lastY = e.clientY;
      stroke.push(at(e));
      if (ink) ink.setLatLngs(stroke);
      else ink = L.polyline(stroke, { color: ROUTE_COLOR, weight: 5, interactive: false }).addTo(map);
    };
    const onUp = (e: PointerEvent) => {
      down.delete(e.pointerId);
      if (e.pointerId !== active) return;
      const done = stroke;
      const wasLine = moved;
      const end = at(e);
      drop();
      const c = map.getSize().divideBy(2);
      const mpp = map.distance(
        map.containerPointToLatLng(c),
        map.containerPointToLatLng(c.add([1, 0])),
      );
      if (wasLine) live.current.onStroke([...done, end], mpp);
      else live.current.onTap(end, mpp);
    };
    const onCancel = (e: PointerEvent) => {
      down.delete(e.pointerId);
      if (e.pointerId === active) drop();
    };
    /** Leaflet must not also drag a point or add one for the same press. */
    const swallowMouse = (e: MouseEvent) => {
      if (e.button === 0) e.stopPropagation();
    };
    const swallowOneFinger = (e: TouchEvent) => {
      if (e.touches.length < 2) e.stopPropagation();
    };
    const swallowHold = (e: Event) => {
      if (active === null) return;
      e.preventDefault();
      e.stopPropagation();
    };

    el.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
    el.addEventListener("mousedown", swallowMouse, true);
    el.addEventListener("click", swallowMouse, true);
    el.addEventListener("touchstart", swallowOneFinger, true);
    el.addEventListener("contextmenu", swallowHold, true);
    return () => {
      drop();
      el.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
      el.removeEventListener("mousedown", swallowMouse, true);
      el.removeEventListener("click", swallowMouse, true);
      el.removeEventListener("touchstart", swallowOneFinger, true);
      el.removeEventListener("contextmenu", swallowHold, true);
      el.style.touchAction = oldTouchAction;
      el.style.cursor = oldCursor;
      map.dragging.enable();
      map.boxZoom.enable();
    };
  }, [map]);

  return null;
}
