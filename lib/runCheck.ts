/**
 * Did this recorded run follow this route? (Ralph, Dec 25: brands will reward
 * people for RUNNING their logo, so the run has to come back and be checked.)
 *
 * parseRun reads the file a running app exports (GPX or TCX). checkRun walks
 * the route from start to finish and asks that every stretch of it was passed,
 * in order, by a recording that has real times at a pace a person can run.
 * Running further than the route (to it, home from it) is fine.
 *
 * What it cannot catch: a file made up with care, a slow bike, or someone
 * else's run. Pure code with no storage, so it runs in the page or on a server.
 */
import type { LatLng } from "./turnCues";

export type RunPoint = { lat: number; lng: number; /** ms since 1970, null when the file has no time there */ t: number | null };

export type PlannedRoute = {
  points: LatLng[];
  /** run round this many times; the start corner and the direction are then free */
  laps?: number;
};

export type RunProblem = "no-times" | "bad-times" | "too-fast" | "too-perfect" | "not-near" | "missed";

export type RunCheck = {
  ok: boolean;
  problems: RunProblem[];
  /** share of the route passed in order, 0..1 */
  covered: number;
  /** longest stretch of the route not passed, metres */
  longestMissM: number;
  routeM: number;
  runM: number;
  /** seconds from first to last point, null without times */
  seconds: number | null;
  startedAt: number | null;
  /** seconds for the fastest 400 m, null when the run is shorter */
  best400s: number | null;
};

/** a phone's GPS beside buildings, plus the width of a street */
const NEAR_M = 30;
const STEP_M = 10;
const MIN_COVERED = 0.9;
/** shorter than one side of a city block, so skipping a street is always a no */
const MAX_MISS_M = 100;
/** two recorded points further apart than this are a hole in the recording, not a run between them */
const HOLE_M = 100;
/** 400 m faster than this is a bike or a car (the world record is 43 s, but not in the middle of a logo) */
const MIN_400_S = 60;
/** a point this fast from the last good one, with the recording back at a normal pace soon after, is a GPS jump (m/s) */
const JUMP_MS = 10;
const JUMP_POINTS = 10;
const JUMP_S = 30;
/** a recorder may miss the time on a few points; more than this share and it is not a recording */
const MAX_UNTIMED = 0.02;
/** real GPS wanders by metres; a recording this close to our own line was drawn, not run */
const PERFECT_M = 0.7;
/** how much comparing (route points times run points) the search for a loop's start may take: a second or two */
const MAX_START_WORK = 300_000_000;

const num = (s: string | undefined) => (s == null || s.trim() === "" ? NaN : Number(s));
const time = (s: string | undefined) => {
  const t = s ? Date.parse(s.trim()) : NaN;
  return Number.isFinite(t) ? t : null;
};

/** the recorded points of a GPX or TCX file, in file order; empty when there are none */
export function parseRun(text: string): RunPoint[] {
  const out: RunPoint[] = [];
  const add = (lat: number, lng: number, t: number | null) => {
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0)) out.push({ lat, lng, t });
  };
  for (const m of text.matchAll(/<(?:\w+:)?trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?trkpt>)/g)) {
    add(
      num(m[1].match(/\blat\s*=\s*["']([^"']+)["']/)?.[1]),
      num(m[1].match(/\blon\s*=\s*["']([^"']+)["']/)?.[1]),
      time(m[2]?.match(/<(?:\w+:)?time>([^<]+)</)?.[1]),
    );
  }
  if (out.length) return out;
  for (const m of text.matchAll(/<(?:\w+:)?Trackpoint\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Trackpoint>/g)) {
    add(
      num(m[1].match(/<(?:\w+:)?LatitudeDegrees>([^<]+)</)?.[1]),
      num(m[1].match(/<(?:\w+:)?LongitudeDegrees>([^<]+)</)?.[1]),
      time(m[1].match(/<(?:\w+:)?Time>([^<]+)</)?.[1]),
    );
  }
  return out;
}

type XY = [number, number];
const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** points every STEP_M along a line; nothing is filled in across a hole longer than `hole` */
function sample(line: XY[], hole = Infinity): XY[] {
  if (!line.length) return [];
  const out: XY[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const d = dist(a, b);
    const n = d > hole ? 1 : Math.max(1, Math.ceil(d / STEP_M));
    // a standing runner, or one recorded every second, adds nothing between steps
    if (d < STEP_M && i < line.length - 1 && dist(out[out.length - 1], b) < STEP_M / 2) continue;
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/**
 * The most of the route that can be paired with the run without ever going
 * backwards along either (longest common subsequence, where one spot of the
 * run may answer for several of the route). -> which route samples were passed.
 */
function passedInOrder(route: XY[], run: XY[]): boolean[] {
  const w = run.length + 1;
  const best = new Uint16Array((route.length + 1) * w);
  const near = (i: number, j: number) => {
    const dx = route[i - 1][0] - run[j - 1][0];
    const dy = route[i - 1][1] - run[j - 1][1];
    return dx * dx + dy * dy <= NEAR_M * NEAR_M;
  };
  for (let i = 1; i <= route.length; i++)
    for (let j = 1; j < w; j++) {
      const stay = best[(i - 1) * w + j] + (near(i, j) ? 1 : 0);
      best[i * w + j] = Math.max(best[i * w + j - 1], stay);
    }
  const passed = new Array<boolean>(route.length).fill(false);
  let i = route.length;
  let j = run.length;
  while (i > 0 && j > 0) {
    if (best[i * w + j] === best[i * w + j - 1]) j--;
    else {
      passed[i - 1] = near(i, j);
      i--;
    }
  }
  return passed;
}

/**
 * Where on a loop this run may have begun, likeliest first: the spots of the
 * route beside the run's first and last points on it, one for each time the
 * route passes there. Someone who warms up along the route before starting is
 * found by laying two laps end to end: the run's first match is the start.
 */
function* loopStarts(ways: XY[][], run: XY[]): Generator<{ way: XY[]; from: number }> {
  for (const end of [run[0], run[run.length - 1]])
    for (const way of ways) {
      let best = -1;
      for (let i = 0; i <= way.length; i++) {
        const near = i < way.length && dist(way[i], end) <= NEAR_M;
        if (near && (best < 0 || dist(way[i], end) < dist(way[best], end))) best = i;
        if (!near && best >= 0) {
          yield { way, from: best };
          best = -1;
        }
      }
    }
  for (const way of ways) {
    if (way.length * 2 * run.length > MAX_START_WORK / 4) return;
    yield { way, from: Math.max(0, passedInOrder([...way, ...way], run).indexOf(true)) % way.length };
  }
}

/** at most `max` of them, evenly spread: a file made to be huge must not tie up the server */
function atMost<T>(list: T[], max: number): T[] {
  if (list.length <= max) return list;
  const every = list.length / max;
  return Array.from({ length: max }, (_, i) => list[Math.floor(i * every)]);
}

/**
 * The recording without its GPS jumps. Beside tall buildings a phone now and
 * then puts a point or a few 100 m away and comes straight back; one of those
 * read as 400 m in 2 seconds and an honest run was refused (review, Dec 25).
 * A car does not come back to a running pace, so it is still seen.
 */
function withoutJumps(run: RunPoint[], xy: XY[]): number[] {
  const speed = (a: number, b: number) => {
    const s = ((run[b].t ?? 0) - (run[a].t ?? 0)) / 1000;
    const d = dist(xy[a], xy[b]);
    return d <= NEAR_M ? 0 : s > 0 ? d / s : Infinity;
  };
  let from = 0;
  let to = run.length - 1;
  // the first and last fix are the likeliest to be off
  for (let k = 0; k < 3 && to - from > 3 && speed(from, from + 1) > JUMP_MS && speed(from + 1, from + 2) <= JUMP_MS; k++) from++;
  for (let k = 0; k < 3 && to - from > 3 && speed(to - 1, to) > JUMP_MS && speed(to - 2, to - 1) <= JUMP_MS; k++) to--;
  const keep = [from];
  for (let i = from + 1; i <= to; i++) {
    const last = keep[keep.length - 1];
    if (speed(last, i) > JUMP_MS)
      for (let j = i + 1; j <= Math.min(to, i + JUMP_POINTS) && (run[j].t ?? 0) - (run[last].t ?? 0) <= JUMP_S * 1000; j++)
        if (speed(last, j) <= JUMP_MS) {
          i = j;
          break;
        }
    keep.push(i);
  }
  return keep;
}

function longestMiss(passed: boolean[]): number {
  let worst = 0;
  let now = 0;
  for (const p of passed) {
    now = p ? 0 : now + 1;
    worst = Math.max(worst, now);
  }
  return worst;
}

function fastest400(xy: XY[], t: number[]): number | null {
  let best: number | null = null;
  const d = [0];
  for (let i = 1; i < xy.length; i++) d.push(d[i - 1] + dist(xy[i - 1], xy[i]));
  let a = 0;
  for (let b = 1; b < xy.length; b++) {
    while (d[b] - d[a + 1] >= 400) a++;
    if (d[b] - d[a] < 400) continue;
    // scaled to exactly 400 m, so two far-apart points do not read as slow
    const s = (((t[b] - t[a]) / 1000) * 400) / (d[b] - d[a]);
    if (best === null || s < best) best = s;
  }
  return best;
}

export function checkRun(plan: PlannedRoute, recorded: RunPoint[], now = Date.now()): RunCheck {
  const withTime = recorded.filter((p) => p.t !== null);
  let run = recorded.length - withTime.length <= recorded.length * MAX_UNTIMED ? withTime : recorded;
  const [lat0, lng0] = plan.points[0];
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const flat = (lat: number, lng: number): XY => [(lng - lng0) * kx, (lat - lat0) * 110540];

  const once = sample(plan.points.map(([a, b]) => flat(a, b)));
  // each way this route may be run: both directions, and for laps from any spot on the loop
  const ways: XY[][] = [];
  for (const line of [once, [...once].reverse()]) {
    if (!plan.laps) {
      ways.push(line);
      continue;
    }
    const ring = line.slice(0, -1);
    for (let s = 0; s < ring.length; s += 4) {
      const lap = [...ring.slice(s), ...ring.slice(0, s)];
      ways.push(Array.from({ length: plan.laps }, () => lap).flat());
    }
  }

  let xy = run.map((p) => flat(p.lat, p.lng));
  if (run === withTime && run.length > 2 && !run.some((p, i) => i > 0 && p.t! < run[i - 1].t!)) {
    const keep = withoutJumps(run, xy);
    run = keep.map((i) => run[i]);
    xy = keep.map((i) => xy[i]);
  }
  const steps = xy.slice(1).map((p, i) => dist(xy[i], p));
  const samples = atMost(sample(xy, HOLE_M), 60_000);
  // spots nowhere near the route (the way there and home) cannot answer for any of it
  const close = atMost(
    samples.filter((p) => once.some((q) => Math.abs(p[0] - q[0]) <= NEAR_M && dist(p, q) <= NEAR_M)),
    Math.max(2000, ways[0].length * 3),
  );

  let passed: boolean[] = new Array<boolean>(ways[0].length).fill(false);
  let count = 0;
  // sample() cuts each street into steps of at most STEP_M, so the real step is a little shorter
  const lineM = once.slice(1).reduce((a, p, i) => a + dist(once[i], p), 0);
  const routeM = lineM * (plan.laps ?? 1);
  const missM = () => (longestMiss(passed) * routeM) / passed.length;
  const followed = () => count >= passed.length * MIN_COVERED && missM() <= MAX_MISS_M;
  const attempt = (way: XY[]) => {
    const p = passedInOrder(way, close);
    const c = p.filter(Boolean).length;
    if (c > count || (c === count && longestMiss(p) < longestMiss(passed))) {
      passed = p;
      count = c;
    }
  };
  if (close.length) {
    for (const way of ways) {
      if (count === way.length) break;
      attempt(way);
    }
    // a loop may be begun at any corner: the page lets people move the start (Dec 26)
    if (!plan.laps && !followed() && dist(once[0], once[once.length - 1]) <= NEAR_M) {
      let left = MAX_START_WORK;
      for (const { way, from } of loopStarts(ways, close)) {
        left -= way.length * close.length;
        if (left < 0 || followed()) break;
        attempt([...way.slice(from), ...way.slice(0, from)]);
      }
    }
  }
  const covered = count / passed.length;
  const longestMissM = missM();

  const problems: RunProblem[] = [];
  const times = run.flatMap((p) => (p.t === null ? [] : [p.t]));
  const timed = run.length > 1 && times.length === run.length;
  let best400s: number | null = null;
  if (!timed) problems.push("no-times");
  else if (times.some((t, i) => i > 0 && t < times[i - 1]) || times[times.length - 1] <= times[0] || times[times.length - 1] > now + 86_400_000)
    problems.push("bad-times");
  else {
    best400s = fastest400(xy, times);
    if (best400s !== null && best400s < MIN_400_S) problems.push("too-fast");
  }
  if (covered < 0.05) problems.push("not-near");
  else if (covered < MIN_COVERED || longestMissM > MAX_MISS_M) problems.push("missed");
  if (close.length) {
    const off = xy
      .map((p) => {
        let b = Infinity;
        for (let i = 1; i < once.length; i++) {
          const [ax, ay] = once[i - 1];
          const dx = once[i][0] - ax;
          const dy = once[i][1] - ay;
          const l = dx * dx + dy * dy;
          const k = l ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l)) : 0;
          b = Math.min(b, Math.hypot(p[0] - ax - k * dx, p[1] - ay - k * dy));
        }
        return b;
      })
      .filter((d) => d <= NEAR_M)
      .sort((a, b) => a - b);
    if (timed && off.length && off[Math.floor(off.length / 2)] < PERFECT_M) problems.push("too-perfect");
  }

  return {
    ok: problems.length === 0,
    problems,
    covered,
    longestMissM,
    routeM,
    runM: steps.reduce((a, d) => a + d, 0),
    seconds: timed ? (times[times.length - 1] - times[0]) / 1000 : null,
    startedAt: timed ? times[0] : null,
    best400s,
  };
}
