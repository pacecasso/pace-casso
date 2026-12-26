import assert from "node:assert/strict";
import routes from "./data/draw-gallery-routes.json";
import { haversineMeters } from "./haversine";
import { cumulativeMeters, lineLengthMeters, type LatLng } from "./tapRoute";
import { facing, gapToJoin, isLoop, moveStart, part, pointAt, pull, pullStretch, pullVia, removeStretch, sameDrawing, startNear, strayAt, withoutTip } from "./routeEdit";

const K = 111195; // metres in a degree of latitude, as haversineMeters has it
const at = (x: number, y: number): LatLng => [40 + y / K, -74 + x / (K * Math.cos((40 * Math.PI) / 180))];
const len = lineLengthMeters;
const near = (a: number, b: number, tol: number, what: string) => assert(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b}`);
/** where on the line the nth point is */
const spot = (l: LatLng[], i: number) => cumulativeMeters(l)[i];

// a 500 x 500 m loop
const loop = [at(0, 0), at(500, 0), at(500, 500), at(0, 500), at(0, 0)];
assert(isLoop(loop));
const moved = moveStart(loop, 750);
assert.equal(moved.how, "moved");
near(haversineMeters(moved.line[0], at(500, 250)), 0, 1, "the loop starts at the new spot");
near(haversineMeters(moved.line.at(-1)!, at(500, 250)), 0, 1, "and ends there");
near(len(moved.line), len(loop), 2, "and is as long as before");
assert.equal(moveStart(loop, 0).how, "same");

// a line with two ends starts at the nearer one
const open = [at(0, 0), at(800, 0), at(800, 400)];
assert(!isLoop(open));
assert.equal(moveStart(open, 100).how, "same");
assert.equal(moveStart(open, 1100).how, "other-end");
assert.deepEqual(moveStart(open, 1100).line, [...open].reverse());

// a dead end half way along the bottom of the loop, back on the other pavement
const spur = [at(0, 0), at(250, 0), at(250, -120), at(258, -120), at(258, 0), at(500, 0), at(500, 500), at(0, 500), at(0, 0)];
for (const tap of [270, 340, 372, 440]) {
  const s = strayAt(spur, tap);
  near(s.from, 250, 25, `tap at ${tap}: the dead end starts`);
  near(s.to, 498, 25, `tap at ${tap}: the dead end stops`);
  assert.equal(gapToJoin(spur, s), null, "both ends are at one corner");
  near(len(removeStretch(spur, s)), 2000, 45, "the loop is left");
}
// the plain street beside it is offered corner to corner
near(strayAt(spur, 620).to - strayAt(spur, 620).from, 243, 30, "one street, corner to corner");

// a loose end before the loop begins: the route starts 150 m outside it
const tail = [at(-150, 0), at(0, 0), at(500, 0), at(500, 500), at(0, 500), at(0, 0)];
const t = strayAt(tail, 60);
assert.equal(t.from, 0);
near(t.to, 150, 25, "the loose start ends where the loop closes");
near(len(removeStretch(tail, t)), 2000, 25, "without it the loop is left");
const back = strayAt([...tail].reverse(), 2100);
near(back.from, 2000, 25, "the same at the finish");
near(len(removeStretch([...tail].reverse(), back)), 2000, 25, "the loop is left");

// a detour round a block needs the straight street put in
const detour = [at(0, 0), at(200, 0), at(200, 90), at(300, 90), at(300, 0), at(500, 0), at(500, 500), at(0, 500), at(0, 0)];
const block = { from: 200, to: 480 };
const gap = gapToJoin(detour, block)!;
near(haversineMeters(...gap), 100, 2, "the gap to join");
near(len(removeStretch(detour, block, gap)), 2000, 5, "the short way round");

// pulling the bottom street of the loop 100 m down
const p = pullStretch(loop, 250);
assert.deepEqual([Math.round(p.from), Math.round(p.to)], [0, 500]);
assert.equal(pullVia(loop, 250, p, at(250, -100)).length, 3);
const pulled = pull(loop, 250, p, [at(0, 0), at(0, -100), at(500, -100), at(500, 0)]);
near(len(pulled), 2200, 5, "two streets of 100 m more");
// dropped 60 m past the corner of the new street: the way there and back goes, the streets stay
const over = [at(0, 0), at(0, -100), at(250, -100), at(250, -160), at(250, -100), at(500, -100), at(500, 0)];
near(len(withoutTip(over, at(252, -165))), 700, 15, "the tip is cut off");
near(len(withoutTip([at(0, 0), at(250, 0), at(250, -160), at(250, 0), at(500, 0)], at(250, -160))), 500, 25, "a side street only");
const there = [at(0, 0), at(20, 0), at(20, -200), at(20, 0), at(40, 0)];
assert.deepEqual(withoutTip(there, at(20, -200)), there, "when that is the whole pull it stays");
assert.deepEqual(withoutTip(over.slice(0, 3), at(250, -100)), over.slice(0, 3), "an end of the route is no tip");
// the end of an open line can be pulled further
assert.equal(pullVia(open, 5, pullStretch(open, 5), at(-200, 0)).length, 2);
const longer = pull(open, 5, pullStretch(open, 5), [at(-200, 0), at(800, 0)]);
near(len(longer), 1400, 5, "200 m added at the start");

// an edit beside the start of a loop: worked on from the far side, then the start goes back
const side = facing(loop, 5);
near(side.m, len(loop) / 2, 65, "the spot is in the middle");
near(haversineMeters(pointAt(side.line, side.m), pointAt(loop, 5)), 0, 6, "and is the same spot");
near(haversineMeters(startNear(side.line, loop[0])[0], loop[0]), 0, 2, "the start is where it was");

// every gallery route survives every edit all along it
for (const [id, raw] of Object.entries(routes)) {
  const line = raw as LatLng[];
  const total = len(line);
  for (let k = 0; k < 12; k++) {
    const m = (total * (k + 0.5)) / 12;
    const f = facing(line, m);
    near(haversineMeters(pointAt(f.line, f.m), pointAt(line, m)), 0, 8, `${id}: same spot from the far side`);
    const s = strayAt(f.line, f.m);
    assert(s.from <= f.m + 1 && s.to >= f.m - 1 && s.to > s.from, `${id}: the stretch is around the tap`);
    assert(s.to - s.from < Math.max(1900, total * 0.4), `${id}: ${Math.round(s.to - s.from)} m is not a stray line`);
    const cut = startNear(removeStretch(f.line, s, gapToJoin(f.line, s) ?? []), line[0]);
    assert(len(cut) < total + 30 && cut.every((q) => Number.isFinite(q[0] + q[1])), `${id}: shorter after a removal`);
    assert(sameDrawing(line, cut), `${id}: still the same drawing`);
    near(len(moveStart(line, m).line), total, 35, `${id}: moving the start keeps the length`);
  }
}

// what may be saved in place of a drawing
assert(!sameDrawing(loop, [at(0, 0)]));
assert(!sameDrawing(loop, [at(90000, 0), at(90500, 0), at(90500, 900)]), "another town");
assert(!sameDrawing(loop, part(loop, 0, 100)), "next to nothing left");

console.log("routeEdit tests ok", spot(loop, 1) > 0);
