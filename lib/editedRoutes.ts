"use client";

import { useCallback, useEffect, useState } from "react";
import { lineLengthMeters, type LatLng } from "./tapRoute";

/**
 * Routes this person changed, kept in this browser: a reload, or the walk to
 * the profile page to save it, must not lose the edit. Keyed by where the
 * route came from: "<draw job>-<index>", or a gallery route's id.
 */
const KEY = "pace-edited-routes";
const KEEP = 20;
type Edits = Record<string, { points: LatLng[]; at: number }>;

function read(): Edits {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Edits;
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export const editedPoints = (id: string): LatLng[] | null => read()[id]?.points ?? null;

export type EditedRoute = { points: LatLng[]; km: number };

export function useEditedRoutes(): [(id: string) => EditedRoute | null, (id: string, points: LatLng[] | null) => void] {
  const [edits, setEdits] = useState<Edits>({});
  useEffect(() => setEdits(read()), []);
  const put = useCallback((id: string, points: LatLng[] | null) => {
    // read again: another tab may have added one
    const all = read();
    if (points) all[id] = { points, at: Date.now() };
    else delete all[id];
    const next = Object.fromEntries(
      Object.entries(all)
        .sort((a, b) => b[1].at - a[1].at)
        .slice(0, KEEP),
    );
    setEdits(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* storage full or blocked: the edit still holds until the page closes */
    }
  }, []);
  const get = useCallback(
    (id: string) => {
      const points = edits[id]?.points;
      return points ? { points, km: lineLengthMeters(points) / 1000 } : null;
    },
    [edits],
  );
  return [get, put];
}
