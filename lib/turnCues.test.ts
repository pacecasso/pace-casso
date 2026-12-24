import assert from "node:assert";
import { alongMeters, gpxWithCues, tcxCourse, turnCues, type LatLng } from "./turnCues";

// a path in metres (east, north) from a corner in Brooklyn, as lat/lng
const LAT0 = 40.68;
const LNG0 = -73.95;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const at = (x: number, y: number): LatLng => [LAT0 + y / 110540, LNG0 + x / KX];
/** points every 10 m along the legs between the given corners, as a street graph would give */
function path(corners: [number, number][]): LatLng[] {
  const out: LatLng[] = [at(...corners[0])];
  for (let i = 1; i < corners.length; i++) {
    const [ax, ay] = corners[i - 1];
    const [bx, by] = corners[i];
    const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 10));
    for (let s = 1; s <= steps; s++) out.push(at(ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps));
  }
  return out;
}
const kinds = (p: LatLng[]) => turnCues(p).map((c) => c.kind);

// a straight street: no cues
assert.deepStrictEqual(kinds(path([[0, 0], [400, 0]])), []);

// east then north is a left; east then south is a right
assert.deepStrictEqual(kinds(path([[0, 0], [200, 0], [200, 200]])), ["left"]);
assert.deepStrictEqual(kinds(path([[0, 0], [200, 0], [200, -200]])), ["right"]);

// one corner gives one cue, at the corner, with the distances right
{
  const cues = turnCues(path([[0, 0], [200, 0], [200, 300]]));
  assert.strictEqual(cues.length, 1);
  assert.ok(Math.abs(cues[0].atM - 200) <= 2, `corner at ${cues[0].atM} m`);
  assert.ok(Math.abs(cues[0].nextM - 300) <= 2, `finish in ${cues[0].nextM} m`);
  assert.strictEqual(cues[0].text, "Turn left");
}

// a staircase: left, right, left, right - even with 30 m steps
assert.deepStrictEqual(
  kinds(path([[0, 0], [100, 0], [100, 30], [130, 30], [130, 60], [230, 60]])),
  ["left", "right", "left", "right"],
);

// a spur out and back (how a GPS-art line is drawn) is a turn around
assert.deepStrictEqual(kinds(path([[0, 0], [200, 0], [0, 0]])), ["u-turn"]);

// a street that bends gently is not a turn; a 45 degree fork is a bear
assert.deepStrictEqual(kinds(path([[0, 0], [200, 0], [400, 40]])), []);
assert.deepStrictEqual(kinds(path([[0, 0], [200, 0], [400, 200]])), ["bear-left"]);
assert.deepStrictEqual(kinds(path([[0, 0], [200, 0], [400, -200]])), ["bear-right"]);

// repeated and broken points do not make cues or throw
{
  const p = path([[0, 0], [200, 0], [200, 200]]);
  const noisy: LatLng[] = [p[0], p[0], ...p, [NaN, 1] as LatLng, p[p.length - 1]];
  assert.deepStrictEqual(kinds(noisy), ["left"]);
  assert.deepStrictEqual(turnCues([]), []);
  assert.deepStrictEqual(turnCues([p[0], p[1]]), []);
}

assert.ok(Math.abs(alongMeters(path([[0, 0], [300, 0]]))[30] - 300) < 1);

// the GPX: one waypoint per turn, before the track, and the name escaped
{
  const p = path([[0, 0], [200, 0], [200, 200], [0, 200]]);
  const gpx = gpxWithCues(p, "A & B <logo>");
  assert.strictEqual((gpx.match(/<wpt /g) ?? []).length, 2);
  assert.strictEqual((gpx.match(/<trkpt /g) ?? []).length, p.length);
  assert.ok(gpx.indexOf("<wpt ") < gpx.indexOf("<trk>"));
  assert.ok(gpx.includes("<name>Turn left</name>"));
  assert.ok(gpx.includes("to the next turn") && gpx.includes("to the finish"));
  assert.ok(gpx.includes("<name>A &amp; B &lt;logo&gt;</name>"));
  assert.ok(!/<wpt[^>]*NaN/.test(gpx));
}

// the Garmin course: a course point per turn, each at the time of a track point
{
  const p = path([[0, 0], [200, 0], [200, 200], [200, 0]]);
  const tcx = tcxCourse(p, "PaceCasso match #2 long name", 360);
  const points = tcx.match(/<CoursePoint>.*?<\/CoursePoint>/g) ?? [];
  assert.strictEqual(points.length, 2);
  assert.ok(points[0].includes("<PointType>Left</PointType>"));
  assert.ok(points[1].includes("<PointType>Generic</PointType>") && points[1].includes("<Name>Turn back</Name>"));
  const trackTimes = new Set((tcx.match(/<Trackpoint><Time>([^<]+)/g) ?? []).map((s) => s.split("<Time>")[1]));
  for (const cp of points) assert.ok(trackTimes.has(/<Time>([^<]+)/.exec(cp)![1]), "course point time is a track point time");
  for (const nm of tcx.match(/<CoursePoint><Name>([^<]+)/g) ?? []) assert.ok(nm.split("<Name>")[1].length <= 10);
  assert.ok(/<Course><Name>PaceCasso match<\/Name>/.test(tcx));
  // 600 m at 6:00 per km is 216 s
  assert.ok(tcx.includes("<TotalTimeSeconds>216</TotalTimeSeconds>"));
  // a bad pace falls back, no NaN
  assert.ok(!tcxCourse(p, "x", NaN).includes("NaN"));
}

console.log("turnCues tests passed");
