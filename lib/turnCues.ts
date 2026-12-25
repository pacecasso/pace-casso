/**
 * Turn cues for a /draw route (Ralph, Dec 24: turn-by-turn in the download).
 *
 * The geometry engine returns a bare line of street-graph points with no
 * street names, so the turns are read off the line itself: at each point
 * the heading over the last few metres is compared with the heading over
 * the next few. A GPS-art route doubles back on itself often (a spur out
 * and back draws a line), so "turn around" is a cue of its own.
 *
 * gpxWithCues: the track plus one waypoint per turn, for apps that read
 * waypoints. tcxCourse: a Garmin course with course points, which a Garmin
 * watch shows (and beeps) as turn alerts.
 */

export type LatLng = [number, number];

export type TurnKind = "left" | "right" | "bear-left" | "bear-right" | "u-turn";

export type TurnCue = {
  /** index of the route point the turn is at */
  index: number;
  lat: number;
  lng: number;
  kind: TurnKind;
  /** signed heading change, degrees: left is positive */
  angle: number;
  /** metres from the start of the route */
  atM: number;
  /** metres to the next turn, or to the finish for the last one */
  nextM: number;
  /** "Turn left" */
  text: string;
};

/** how far back and ahead the heading is measured: longer than a kerb wiggle, shorter than a short block */
const LOOK_M = 18;
/** a change of heading smaller than this is the street bending, not a turn */
const MIN_TURN_DEG = 35;
/** side steps smaller than this are kerbs and crossings, not part of the route's shape */
const STRAIGHT_M = 9;
const BEAR_DEG = 60;
const UTURN_DEG = 150;

const TEXT: Record<TurnKind, string> = {
  left: "Turn left",
  right: "Turn right",
  "bear-left": "Bear left",
  "bear-right": "Bear right",
  "u-turn": "Turn around",
};

const M_PER_DEG_LAT = 110540;
const mPerDegLng = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);

function clean(points: LatLng[]): LatLng[] {
  const out: LatLng[] = [];
  for (const p of points) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const last = out[out.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    out.push([p[0], p[1]]);
  }
  return out;
}

/** metres along the line at each point */
export function alongMeters(points: LatLng[]): number[] {
  const d: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const kx = mPerDegLng((points[i][0] + points[i - 1][0]) / 2);
    const dx = (points[i][1] - points[i - 1][1]) * kx;
    const dy = (points[i][0] - points[i - 1][0]) * M_PER_DEG_LAT;
    d.push(d[i - 1] + Math.hypot(dx, dy));
  }
  return d;
}

/**
 * The walk graph has a point at every kerb and crossing, so a route that
 * runs straight down a street still steps a few metres side to side at each
 * corner. Those are dropped first (Douglas-Peucker): on the first real
 * routes they made 115 "turns" in 19 km, a third of them under 30 m apart.
 * Returns the indices of the points kept.
 */
function straighten(xy: number[][], tol: number): number[] {
  const keep = new Array(xy.length).fill(false);
  keep[0] = keep[xy.length - 1] = true;
  const stack: [number, number][] = [[0, xy.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b - a < 2) continue;
    const dx = xy[b][0] - xy[a][0];
    const dy = xy[b][1] - xy[a][1];
    const len = Math.hypot(dx, dy);
    let far = -1;
    let worst = tol;
    for (let i = a + 1; i < b; i++) {
      const px = xy[i][0] - xy[a][0];
      const py = xy[i][1] - xy[a][1];
      // distance to the segment a-b (to point a when the route comes back to where it was)
      const t = len > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / (len * len))) : 0;
      const dist = Math.hypot(px - t * dx, py - t * dy);
      if (dist > worst) {
        worst = dist;
        far = i;
      }
    }
    if (far < 0) continue;
    keep[far] = true;
    stack.push([a, far], [far, b]);
  }
  return keep.flatMap((k, i) => (k ? [i] : []));
}

export function turnCues(input: LatLng[]): TurnCue[] {
  const all = clean(input);
  if (all.length < 3) return [];
  const kx = mPerDegLng(all[0][0]);
  const allXy = all.map(([lat, lng]) => [(lng - all[0][1]) * kx, (lat - all[0][0]) * M_PER_DEG_LAT]);
  const kept = straighten(allXy, STRAIGHT_M);
  const pts = kept.map((i) => all[i]);
  const xy = kept.map((i) => allXy[i]);
  const n = pts.length;
  if (n < 3) return [];
  // distances are measured along the straightened line, which is within a few metres of the real one
  const d = alongMeters(pts);
  const total = d[n - 1];

  /** the point `at` metres along the line */
  const pointAt = (at: number, from: number): [number, number] => {
    const a = Math.max(0, Math.min(total, at));
    let i = from;
    while (i > 0 && d[i] > a) i--;
    while (i < n - 2 && d[i + 1] < a) i++;
    const span = d[i + 1] - d[i];
    const t = span > 0 ? Math.max(0, Math.min(1, (a - d[i]) / span)) : 0;
    return [xy[i][0] + t * (xy[i + 1][0] - xy[i][0]), xy[i][1] + t * (xy[i + 1][1] - xy[i][1])];
  };

  const angle: number[] = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const back = pointAt(d[i] - LOOK_M, i - 1);
    const ahead = pointAt(d[i] + LOOK_M, i);
    const ax = xy[i][0] - back[0];
    const ay = xy[i][1] - back[1];
    const bx = ahead[0] - xy[i][0];
    const by = ahead[1] - xy[i][1];
    if (Math.hypot(ax, ay) < 1 || Math.hypot(bx, by) < 1) continue;
    angle[i] = (Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * 180) / Math.PI;
  }

  // One corner shows up at every point within LOOK_M of it; keep the
  // sharpest of each run of same-way candidates.
  const picked: number[] = [];
  let run: number[] = [];
  const flush = () => {
    if (run.length) picked.push(run.reduce((best, i) => (Math.abs(angle[i]) > Math.abs(angle[best]) ? i : best), run[0]));
    run = [];
  };
  for (let i = 1; i < n - 1; i++) {
    if (Math.abs(angle[i]) < MIN_TURN_DEG) {
      flush();
      continue;
    }
    const prev = run[run.length - 1];
    if (prev !== undefined && (Math.sign(angle[prev]) !== Math.sign(angle[i]) || d[i] - d[prev] > LOOK_M)) flush();
    run.push(i);
  }
  flush();

  return picked.map((i, k) => {
    const a = angle[i];
    const mag = Math.abs(a);
    const kind: TurnKind =
      mag >= UTURN_DEG ? "u-turn" : mag < BEAR_DEG ? (a > 0 ? "bear-left" : "bear-right") : a > 0 ? "left" : "right";
    const next = k + 1 < picked.length ? d[picked[k + 1]] : total;
    return {
      index: kept[i],
      lat: pts[i][0],
      lng: pts[i][1],
      kind,
      angle: Math.round(a),
      atM: Math.round(d[i]),
      nextM: Math.round(next - d[i]),
      text: TEXT[kind],
    };
  });
}

export const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const metres = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`);

/** one GPX waypoint per turn: "Turn left", "then 240 m to the next turn" */
export function cueWaypoints(input: LatLng[]): string {
  const cues = turnCues(clean(input));
  return cues
    .map(
      (c, k) =>
        `<wpt lat="${c.lat}" lon="${c.lng}"><name>${xmlEscape(c.text)}</name><desc>${xmlEscape(
          `${metres(c.atM)} from the start, then ${metres(c.nextM)} to ${k + 1 < cues.length ? "the next turn" : "the finish"}`,
        )}</desc><sym>${c.kind === "u-turn" ? "U-Turn" : c.kind.endsWith("left") ? "Left" : "Right"}</sym><type>${xmlEscape(c.text)}</type></wpt>`,
    )
    .join("");
}

/** the track, with its turns */
export function gpxWithCues(input: LatLng[], name: string): string {
  const pts = clean(input);
  const wpts = cueWaypoints(pts);
  const trk = pts.map(([lat, lng]) => `<trkpt lat="${lat}" lon="${lng}"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="PaceCasso" xmlns="http://www.topografix.com/GPX/1/1">${wpts}<trk><name>${xmlEscape(name)}</name><trkseg>${trk}</trkseg></trk></gpx>`;
}

/** Garmin's course point types; it has none for a U-turn */
const TCX_TYPE: Record<TurnKind, string> = {
  left: "Left",
  right: "Right",
  "bear-left": "Left",
  "bear-right": "Right",
  "u-turn": "Generic",
};
/** a course point's name is at most 10 characters */
const TCX_NAME: Record<TurnKind, string> = {
  left: "Left",
  right: "Right",
  "bear-left": "Bear left",
  "bear-right": "Bear right",
  "u-turn": "Turn back",
};

/**
 * A Garmin course (TCX) with a course point at every turn. A course needs
 * a time at each point; they are made up from the runner's pace, starting
 * at a fixed date so the same route always gives the same file.
 */
export function tcxCourse(input: LatLng[], name: string, paceSecPerKm: number): string {
  const pts = clean(input);
  const d = alongMeters(pts);
  const pace = Number.isFinite(paceSecPerKm) && paceSecPerKm > 0 ? paceSecPerKm : 360;
  const t0 = Date.UTC(2026, 0, 1, 12, 0, 0);
  const time = (m: number) => new Date(t0 + Math.round((m / 1000) * pace) * 1000).toISOString().replace(".000Z", "Z");
  const total = d[d.length - 1] ?? 0;
  const pos = (p: LatLng) => `<Position><LatitudeDegrees>${p[0]}</LatitudeDegrees><LongitudeDegrees>${p[1]}</LongitudeDegrees></Position>`;
  const track = pts
    .map((p, i) => `<Trackpoint><Time>${time(d[i])}</Time>${pos(p)}<DistanceMeters>${d[i].toFixed(1)}</DistanceMeters></Trackpoint>`)
    .join("");
  const cps = turnCues(pts)
    .map(
      (c) =>
        `<CoursePoint><Name>${TCX_NAME[c.kind]}</Name><Time>${time(d[c.index])}</Time>${pos(pts[c.index])}<PointType>${TCX_TYPE[c.kind]}</PointType><Notes>${xmlEscape(c.text)}</Notes></CoursePoint>`,
    )
    .join("");
  const first = pts[0] ?? [0, 0];
  const last = pts[pts.length - 1] ?? first;
  // a course name is at most 15 characters
  const short = xmlEscape(name.slice(0, 15));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2 http://www.garmin.com/xmlschemas/TrainingCenterDatabasev2.xsd"><Courses><Course><Name>${short}</Name><Lap><TotalTimeSeconds>${Math.round((total / 1000) * pace)}</TotalTimeSeconds><DistanceMeters>${total.toFixed(1)}</DistanceMeters><BeginPosition>${pos(first).replace(/<\/?Position>/g, "")}</BeginPosition><EndPosition>${pos(last).replace(/<\/?Position>/g, "")}</EndPosition><Intensity>Active</Intensity></Lap><Track>${track}</Track>${cps}</Course></Courses></TrainingCenterDatabase>`;
}
