import assert from "node:assert";
import { getStepDisplay } from "./workflowStepDisplay";

const say = (...a: Parameters<typeof getStepDisplay>) => {
  const d = getStepDisplay(...a);
  return `${d.stepNum}/${d.total} ${d.label}`;
};
assert.equal(say(0, "tap"), "1/3 Pick city");
assert.equal(say(2, "tap"), "2/3 Draw on map");
assert.equal(say(6, "tap"), "3/3 Export & share");
assert.equal(say(4, "tap"), "3/5 Snap to streets");
assert.equal(say(4, "sketch"), "3/5 Snap to streets");
assert.equal(say(1, "ready"), "2/5 Pick a shape");
assert.equal(say(6, "ready"), "5/5 Export & share");
assert.equal(say(3, "shape"), "3/6 Place on map");
console.log("workflowStepDisplay tests ok");
