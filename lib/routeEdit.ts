/**
 * Small fixes to a finished route (Ralph, Dec 26: "they may want to change the
 * start point, or remove a small stray line here or there").
 *
 * The route is one line of [lat, lng] points. Three edits: move the start,
 * take a stretch out, pull a stretch over to another street. The last two may
 * need new streets between two spots; the page fetches those and hands them in.
 * Everything here is pure, and spots on the line are metres from its start.
 */
import { cumulativeMeters, lineLengthMeters, projectOntoLine, type LatLng } from "./tapRoute";
import { haversineMeters } from "./haversine";
import { turnCues } from "./turnCues";

/** ends this close are the same corner: the route is a loop, and can start anywhere */
const LOOP_GAP_M = 30;
/** two passes of one street this far apart are the way out and the way back (both pavements) */
const SAME_STREET_M = 22;
/** a longer out-and-back is part of the drawing, not a stray line */
const MAX_STRAY_M = 900;
/** the most that is offered on either side of the tap along one straight street */
const PIECE_M = 150;
/** a gap this short is crossing the street: no new streets needed */
export const SMALL_GAP_M = 25;
/** a pulled stretch is replaced from the corner before to the corner after, at least this far away */
const MIN_ARM_M = 40;

export type Stretch = { from: number; to: number };

/** drops points that repeat the one before */
export function tidy(line: LatLng[]): LatLng[] {
  return line.filter((p, i) => i === 0 || p[0] !== line[i - 1][0] || p[1] !== line[i - 1][1]);
}

export function pointAt(line: LatLng[], m: number, cum = cumulativeMeters(line)): LatLng {
  const n = line.length;
  if (m <= 0) return line[0];
  if (m >= cum[n - 1]) return line[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= m) lo = mid;
    else hi = mid;
  }
  const t = (m - cum[lo]) / (cum[hi] - cum[lo] || 1);
  const [a, b] = [line[lo], line[hi]];
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}

/** the part of the line between two spots, both ends included */
export function part(line: LatLng[], from: number, to: number): LatLng[] {
  const cum = cumulativeMeters(line);
  return tidy([pointAt(line, from, cum), ...line.filter((_, i) => cum[i] > from && cum[i] < to), pointAt(line, to, cum)]);
}

export function isLoop(line: LatLng[]): boolean {
  return line.length > 3 && haversineMeters(line[0], line[line.length - 1]) <= LOOP_GAP_M && lineLengthMeters(line) > 200;
}

/**
 * Starts the route at this spot. A loop can start anywhere on it. A line with
 * two ends can only start at one of them, so it starts at the nearer one.
 */
export function moveStart(line: LatLng[], m: number): { line: LatLng[]; how: "moved" | "other-end" | "same" } {
  const total = lineLengthMeters(line);
  if (isLoop(line)) {
    if (m < 1 || m > total - 1) return { line, how: "same" };
    // closed for certain, so the loop has no gap in its middle and ends where it starts
    return { line: tidy([...part(line, m, total), ...part(line, 0, m)]), how: "moved" };
  }
  return m > total / 2 ? { line: [...line].reverse(), how: "other-end" } : { line, how: "same" };
}

/** a loop, started on its far side: the spot is then in the middle, never beside the start */
export function facing(line: LatLng[], m: number): { line: LatLng[]; m: number } {
  if (!isLoop(line)) return { line, m };
  const total = lineLengthMeters(line);
  const spot = pointAt(line, m);
  const turned = moveStart(line, (m + total / 2) % total).line;
  // the same street may be passed twice: take the pass in the middle
  const near = lineLengthMeters(turned) / 2;
  const mid = part(turned, near - 60, near + 60);
  const hit = projectOntoLine(mid, spot);
  return { line: turned, m: hit ? Math.max(0, near - 60) + hit.alongM : near };
}

/** after an edit of a turned loop: start again where it started, or at the nearest spot left */
export function startNear(line: LatLng[], start: LatLng): LatLng[] {
  if (!isLoop(line)) return line;
  return moveStart(line, projectOntoLine(line, start)?.alongM ?? 0).line;
}

/** how far the line comes back along itself on both sides of a turning point */
function outAndBack(line: LatLng[], cum: number[], tip: number): Stretch {
  const total = cum[cum.length - 1];
  const STEP = 5;
  let a = tip;
  let b = tip;
  while (a > 0 && b < total) {
    // the two pavements are not the same length: let either side wait for the other
    const tries: [number, number][] = [
      [a - STEP, b + STEP],
      [a - STEP, b],
      [a, b + STEP],
    ];
    const d = tries.map(([x, y]) => (x < 0 || y > total ? Infinity : haversineMeters(pointAt(line, x, cum), pointAt(line, y, cum))));
    const pick = d[0] <= Math.min(d[1], d[2]) + 3 ? 0 : d[1] < d[2] ? 1 : 2;
    if (d[pick] > SAME_STREET_M) break;
    [a, b] = tries[pick];
    if (b - a > 2 * MAX_STRAY_M) break;
  }
  return { from: a, to: b };
}

/**
 * The stray line at this spot, as a first guess the runner can adjust:
 * 1. a dead end the route runs into and out of again;
 * 2. a loose end: from the start (or the finish) to where the route first meets itself;
 * 3. otherwise the street from the corner before to the corner after, or a
 *    piece of it when it runs straight for a long way.
 */
export function strayAt(line: LatLng[], m: number): Stretch {
  const cum = cumulativeMeters(line);
  const total = cum[cum.length - 1];
  const most = Math.min(MAX_STRAY_M, total * 0.2);

  let best: Stretch | null = null;
  for (let i = 1; i < line.length - 1; i++) {
    if (Math.abs(cum[i] - m) > most) continue;
    const s = outAndBack(line, cum, cum[i]);
    if (s.to - s.from < 30 || s.to - s.from > 2 * most || m < s.from || m > s.to) continue;
    // a corner turned sharply also "comes back" for a few metres; a real dead end goes deep
    const deep = Math.max(haversineMeters(pointAt(line, s.from, cum), line[i]), haversineMeters(pointAt(line, s.to, cum), line[i]));
    if (deep < 25) continue;
    if (!best || s.to - s.from > best.to - best.from) best = s;
  }
  if (best) return best;

  if (!isLoop(line)) {
    for (const end of ["start", "finish"] as const) {
      const far = end === "start" ? m : total - m;
      if (far > most) continue;
      const look = end === "start" ? line : [...line].reverse();
      const c = end === "start" ? cum : cumulativeMeters(look);
      for (let s = Math.max(far, 20); s <= most; s += 10) {
        // the rest of the route, a little further on: does it pass here again?
        const rest = part(look, s + 80, total);
        const hit = projectOntoLine(rest, pointAt(look, s, c));
        if (hit && hit.offM < 12) return end === "start" ? { from: 0, to: s } : { from: total - s, to: total };
      }
    }
  }

  const corners = [0, ...turnCues(line).map((c) => cum[c.index]), total];
  return {
    from: Math.max(...corners.filter((c) => c <= m - 5), m - PIECE_M, 0),
    to: Math.min(...corners.filter((c) => c >= m + 5), m + PIECE_M, total),
  };
}

/** the two spots that need joining once a stretch is out, or null when nothing has to be fetched */
export function gapToJoin(line: LatLng[], s: Stretch): [LatLng, LatLng] | null {
  const total = lineLengthMeters(line);
  if (s.from < 5 || s.to > total - 5) return null;
  const ends: [LatLng, LatLng] = [pointAt(line, s.from), pointAt(line, s.to)];
  return haversineMeters(...ends) <= SMALL_GAP_M ? null : ends;
}

/** takes a stretch out; `join` is the way between its two ends, when they are not at the same corner */
export function removeStretch(line: LatLng[], s: Stretch, join: LatLng[] = []): LatLng[] {
  const total = lineLengthMeters(line);
  if (s.from < 5) return part(line, s.to, total);
  if (s.to > total - 5) return part(line, 0, s.from);
  return tidy([...part(line, 0, s.from), ...join, ...part(line, s.to, total)]);
}

/** which stretch gives way when the line is pulled at this spot; an end of the route can be pulled along */
export function pullStretch(line: LatLng[], m: number): Stretch {
  const cum = cumulativeMeters(line);
  const total = cum[cum.length - 1];
  const corners = turnCues(line).map((c) => cum[c.index]);
  return {
    from: Math.max(0, ...corners.filter((c) => c <= m - MIN_ARM_M)),
    to: Math.min(total, ...corners.filter((c) => c >= m + MIN_ARM_M)),
  };
}

/** what to ask the street finder for: the corner before, the new spot, the corner after */
export function pullVia(line: LatLng[], m: number, s: Stretch, to: LatLng): LatLng[] {
  const total = lineLengthMeters(line);
  const loose = !isLoop(line);
  if (loose && m < 30) return [to, pointAt(line, s.to)];
  if (loose && m > total - 30) return [pointAt(line, s.from), to];
  return [pointAt(line, s.from), to, pointAt(line, s.to)];
}

/**
 * The street finder goes all the way to the spot the line was dropped on, which
 * is often a little way down a side street, and comes back: a new stray line.
 * It is cut off again, unless going there and back is all there is to the pull.
 */
export function withoutTip(streets: LatLng[], dropped: LatLng): LatLng[] {
  const hit = projectOntoLine(streets, dropped);
  if (!hit) return streets;
  const cum = cumulativeMeters(streets);
  const total = cum[cum.length - 1];
  let best: Stretch | null = null;
  streets.forEach((_, i) => {
    if (Math.abs(cum[i] - hit.alongM) > 60) return;
    const s = outAndBack(streets, cum, cum[i]);
    if (!best || s.to - s.from > best.to - best.from) best = s;
  });
  const s = best as Stretch | null;
  if (!s || s.to - s.from < 20 || s.from < 5 || s.to > total - 5 || s.to - s.from > total * 0.6) return streets;
  return removeStretch(streets, s);
}

/** puts the new streets in place of the stretch */
export function pull(line: LatLng[], m: number, s: Stretch, streets: LatLng[]): LatLng[] {
  const total = lineLengthMeters(line);
  const loose = !isLoop(line);
  const before = loose && m < 30 ? [] : part(line, 0, s.from);
  const after = loose && m > total - 30 ? [] : part(line, s.to, total);
  return tidy([...before, ...streets, ...after]);
}

/** a line sent in by a page, or null */
export function cleanLine(v: unknown): LatLng[] | null {
  if (!Array.isArray(v) || v.length < 2 || v.length > 6000) return null;
  const ok = v.every((p) => Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === "number" && Number.isFinite(x)) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
  return ok ? (v as LatLng[]) : null;
}

/** is an edited route still that drawing? Its server copy must not become a way to store any line at all */
export function sameDrawing(original: LatLng[], edited: LatLng[]): boolean {
  if (edited.length < 2 || edited.length > 6000) return false;
  const [was, is] = [lineLengthMeters(original), lineLengthMeters(edited)];
  if (is < Math.min(300, was) || is > was * 2 + 2000) return false;
  for (let i = 1; i < edited.length; i++) if (haversineMeters(edited[i - 1], edited[i]) > 2000) return false;
  const lat = original.map((p) => p[0]);
  const lng = original.map((p) => p[1]);
  const m = 0.03; // about 3 km (2 mi) around the drawing
  const [a, b, c, d] = [Math.min(...lat) - m, Math.max(...lat) + m, Math.min(...lng) - m, Math.max(...lng) + m];
  return edited.every(([y, x]) => y >= a && y <= b && x >= c && x <= d);
}
