import assert from "node:assert";
import { checkRun, parseRun, type RunPoint } from "./runCheck";
import galleryRoutes from "./data/draw-gallery-routes.json";
import { isLoop, moveStart, part } from "./routeEdit";
import { RUN_TEST_ROUTE as PARK } from "./runTestRoute";
import { lineLengthMeters } from "./tapRoute";
import { gpxWithCues, tcxCourse, type LatLng } from "./turnCues";

const NOW = Date.parse("2026-12-28T12:00:00Z");
const T0 = Date.parse("2026-12-27T15:00:00Z");
const KX = 111320 * Math.cos((40.727 * Math.PI) / 180);

/** a repeatable random number, so a failure can be looked at again */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

/** a phone's recording of someone moving along `line`: a point every 3 s, wandering by about `wander` metres */
function record(line: LatLng[], { speed = 2.8, wander = 6, seed = 1, stopAt = Infinity } = {}): RunPoint[] {
  const rand = rng(seed);
  const out: RunPoint[] = [];
  let ex = 0;
  let ey = 0;
  let t = T0;
  let carry = 0;
  let gone = 0;
  for (let i = 1; i < line.length; i++) {
    const dy = (line[i][0] - line[i - 1][0]) * 110540;
    const dx = (line[i][1] - line[i - 1][1]) * KX;
    const len = Math.hypot(dx, dy);
    let at = carry;
    for (; at < len && gone < stopAt; at += speed * 3, gone += speed * 3) {
      // GPS error drifts, it does not jump about
      ex = 0.9 * ex + (rand() - 0.5) * wander * 1.5;
      ey = 0.9 * ey + (rand() - 0.5) * wander * 1.5;
      const k = at / len;
      out.push({ lat: line[i - 1][0] + (dy * k + ey) / 110540, lng: line[i - 1][1] + (dx * k + ex) / KX, t });
      t += 3000;
    }
    carry = at - len;
  }
  return out;
}

const loop = PARK.points.slice(0, 4);
const laps = (n: number, from = 0, back = false): LatLng[] => {
  const ring = back ? [...loop].reverse() : loop;
  const out = Array.from({ length: n * 4 + 1 }, (_, i) => ring[(from + i) % 4]);
  return out;
};
const check = (run: RunPoint[]) => checkRun(PARK, run, NOW);

// honest runs: any corner, either way round, good and poor GPS, walking pace
for (let seed = 1; seed <= 12; seed++)
  for (const wander of [3, 6, 10]) {
    const r = check(record(laps(4, seed % 4, seed % 2 === 0), { seed, wander, speed: seed % 3 ? 2.8 : 1.3 }));
    assert.ok(r.ok, `honest run seed ${seed} wander ${wander}: ${r.problems} ${r.covered} ${r.longestMissM}`);
    assert.ok(Math.abs(r.routeM - 3409) < 15, `route length ${r.routeM}`);
  }

// starting mid-block, and running there and home again
const midBlock: LatLng = [(loop[0][0] + loop[1][0]) / 2, (loop[0][1] + loop[1][1]) / 2];
assert.ok(check(record([midBlock, loop[1], loop[2], loop[3], ...laps(3), midBlock])).ok, "from the middle of a block");
const away: LatLng = [40.7302, -73.9803];
assert.ok(check(record([away, ...laps(4), away])).ok, "with a warm-up and the way home");
assert.ok(check(record(laps(5))).ok, "an extra lap is fine");
// a minute standing at the lights
const waited = record(laps(4)).map((p, i) => (i > 100 ? { ...p, t: p.t! + 60_000 } : p));
assert.ok(check(waited).ok, "stopping is fine");

// a phone beside tall buildings: points that jump away and come back (review, Dec 25)
const jump = (from: number, n: number, m: number) => record(laps(4)).map((p, i) => (i >= from && i < from + n ? { ...p, lat: p.lat + m / 110540 } : p));
for (const [n, m] of [[1, 100], [1, 200], [3, 300], [1, 2000]]) assert.ok(check(jump(100, n, m)).ok, `${n} points off by ${m} m`);
assert.ok(check(jump(0, 1, 800)).ok, "a bad first fix");
assert.ok(check(jump(record(laps(4)).length - 1, 1, 800)).ok, "a bad last fix");
assert.ok(check(record(laps(4)).map((p, i) => (i % 90 === 50 ? { ...p, t: null } : p))).ok, "a few points without a time");
assert.deepStrictEqual(check(record(laps(4)).map((p, i) => (i % 5 === 0 ? { ...p, t: null } : p))).problems, ["no-times"]);
assert.ok(check(record(laps(4), { speed: 25 })).problems.includes("too-fast"), "a fast car is not a jump");
// a file made to be huge is still answered quickly
const zigzag = Array.from({ length: 40_000 }, (_, i) => ({ lat: 40.727 + (i % 2) * 0.0008, lng: -73.982, t: T0 + i * 1000 }));
const began = Date.now();
check(zigzag);
assert.ok(Date.now() - began < 20_000, `took ${Date.now() - began} ms`);

// not the route
const three = check(record(laps(3)));
assert.deepStrictEqual(three.problems, ["missed"], "three laps are not four");
assert.ok(Math.abs(three.covered - 0.75) < 0.03, `three laps read as ${three.covered}`);
assert.deepStrictEqual(check(record(laps(4), { stopAt: 3150 })).problems, ["missed"], "stopping a street early");
// one lap cuts back along E 9th St instead of running E 10th St
const nineA: LatLng = [40.72716, -73.98259];
const nineB: LatLng = [40.7263, -73.98043];
const cut = check(record([...laps(1), loop[1], loop[2], loop[3], nineA, nineB, loop[2], loop[3], ...laps(1)]));
assert.deepStrictEqual(cut.problems, ["missed"], "skipping one street once");
assert.deepStrictEqual(check(record([[40.7812, -73.9665], [40.7681, -73.9819], [40.7812, -73.9665]])).problems, ["not-near"], "a run in Central Park");

// the same cut lap and a fifth to make up for it: four whole laps are in there
assert.ok(check(record([...laps(1), loop[1], loop[2], loop[3], nineA, nineB, loop[2], loop[3], ...laps(2)])).ok, "a spoilt lap made up");

// not a run
assert.deepStrictEqual(check(record(laps(4), { speed: 9 })).problems, ["too-fast"], "a car");
assert.deepStrictEqual(check(record(laps(4), { wander: 0 })).problems, ["too-perfect"], "drawn, not run");
const timeless = check(record(laps(4)).map((p) => ({ ...p, t: null })));
assert.deepStrictEqual(timeless.problems, ["no-times"]);
assert.strictEqual(timeless.seconds, null);
assert.deepStrictEqual(check(record(laps(4)).reverse()).problems, ["bad-times"], "times running backwards");
assert.deepStrictEqual(checkRun(PARK, record(laps(4)), T0 - 7 * 86_400_000).problems, ["bad-times"], "a run from the future");
// a recording with a hole: the two ends of a street are not a run along it
const holed = record(laps(4)).filter((_, i) => i < 130 || i > 175);
assert.ok(check(holed).problems.includes("missed"), "the recording was off for 380 m");
assert.strictEqual(check([]).ok, false);
assert.strictEqual(check([{ lat: 40.727, lng: -73.982, t: T0 }]).ok, false);

// our own files, handed straight back
assert.ok(check(parseRun(gpxWithCues(laps(4), "x"))).problems.includes("no-times"), "the planned route as GPX");
assert.strictEqual(check(parseRun(tcxCourse(laps(4), "x", 360))).ok, false, "the planned route as TCX");

// a route that is not laps, run in either direction
const open = { points: [loop[0], loop[1], loop[2]] as LatLng[] };
assert.ok(checkRun(open, record(open.points), NOW).ok);
assert.ok(checkRun(open, record([...open.points].reverse()), NOW).ok);
assert.strictEqual(checkRun(open, record([loop[0], loop[3], loop[2]]), NOW).ok, false, "the other two sides");

// files
const strava = `<?xml version="1.0"?><gpx creator="StravaGPX"><metadata><time>2026-12-27T15:00:00Z</time></metadata><trk><name>Run</name><trkseg>
<trkpt lat="40.7277500" lon="-73.9821600"><ele>9.8</ele><time>2026-12-27T15:00:00Z</time><extensions><gpxtpx:hr>140</gpxtpx:hr></extensions></trkpt>
<trkpt lon='-73.98200' lat='40.72770'><time>2026-12-27T15:00:04.500Z</time></trkpt></trkseg></trk></gpx>`;
// Dec 26: people may move the start of a loop, and the run then begins there. A line with two ends stays as it is.
for (const id of ["draw-apple-short", "draw-chanel", "draw-gas-digital"] as const) {
  const line = galleryRoutes[id] as LatLng[];
  const looped = isLoop(line);
  const spots = id === "draw-gas-digital" ? [0.4] : [0.12, 0.37, 0.61, 0.88];
  for (const share of spots) {
    const began = Date.now();
    const other = moveStart(line, lineLengthMeters(line) * share).line;
    const good = checkRun({ points: line }, record(other, { wander: 5 }), NOW);
    assert.ok(good.ok, `${id} from ${share}: ${good.problems} ${good.covered} ${good.longestMissM}`);
    if (looped) {
      const total = lineLengthMeters(other);
      const short = checkRun({ points: line }, record(part(other, 0, total - 400), { wander: 5 }), NOW);
      assert.ok(!short.ok, `${id} from ${share}: stopping 400 m early is not the whole logo`);
    }
    assert.ok(Date.now() - began < 15_000, `${id} took ${Date.now() - began} ms`);
  }
}
assert.deepStrictEqual(parseRun(strava), [
  { lat: 40.72775, lng: -73.98216, t: T0 },
  { lat: 40.7277, lng: -73.982, t: T0 + 4500 },
]);
const garmin = `<TrainingCenterDatabase><Trackpoint><Time>2026-12-27T15:00:00Z</Time><Position><LatitudeDegrees>40.72775</LatitudeDegrees><LongitudeDegrees>-73.98216</LongitudeDegrees></Position></Trackpoint><Trackpoint><Time>2026-12-27T15:00:01Z</Time></Trackpoint></TrainingCenterDatabase>`;
assert.deepStrictEqual(parseRun(garmin), [{ lat: 40.72775, lng: -73.98216, t: T0 }], "a point with no position is dropped");
assert.deepStrictEqual(parseRun("not a run"), []);

console.log("runCheck: all passed");
