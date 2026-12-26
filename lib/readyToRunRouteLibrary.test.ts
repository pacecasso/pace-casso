import assert from "node:assert";
import { READY_TO_RUN_ROUTE_LIBRARY, readyRouteToLine } from "./readyToRunRouteLibrary";

const ids = READY_TO_RUN_ROUTE_LIBRARY.map((run) => run.id);

assert.deepEqual(ids, [
  "catalog-heart",
  "catalog-elephant",
  "catalog-runner",
  "catalog-the-big-apple",
  "apple",
]);
assert.ok(!ids.includes("catalog-smiley-face"));
assert.ok(!ids.includes("catalog-giraffe"));
assert.ok(!ids.includes("sneaker"), "failed the blind test: never list it as ready");

for (const run of READY_TO_RUN_ROUTE_LIBRARY) {
  const route = readyRouteToLine(run);
  assert.equal(route.coordinates.length, run.coords.length);
  assert.equal(route.blockWaypoints?.length, run.coords.length);
  assert.equal(route.preserveBlockWaypoints, true);
  // the art is the route itself; the likeness meter must not show a fake 100%
  assert.equal(route.readyMade, true);
  assert.ok((route.distanceMeters ?? 0) > 1000);
}

console.log("readyToRunRouteLibrary tests ok");
