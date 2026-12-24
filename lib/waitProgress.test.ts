import assert from "node:assert";
import { WAIT_CAP_PCT, waitClock, waitProgress } from "./waitProgress";

// starts empty, on the first step
assert.deepStrictEqual(waitProgress(0, 45, 4), { pct: 0, step: 0, slow: false });

// about 80% full at the usual time
assert.strictEqual(waitProgress(45, 45, 4).pct, 80);

// only ever moves forward, and never reaches 100 on its own
let last = -1;
for (let t = 0; t <= 600; t += 1) {
  const p = waitProgress(t, 45, 4);
  assert.ok(p.pct >= last, `pct went backwards at ${t} s`);
  assert.ok(p.pct <= WAIT_CAP_PCT);
  assert.ok(p.step >= 0 && p.step <= 3);
  last = p.pct;
}
assert.strictEqual(last, WAIT_CAP_PCT);

// the last step label is reached, and "slow" only well past the usual time
assert.strictEqual(waitProgress(600, 45, 4).step, 3);
assert.strictEqual(waitProgress(89, 45, 4).slow, false);
assert.strictEqual(waitProgress(91, 45, 4).slow, true);

// bad input does not throw or return NaN
assert.deepStrictEqual(waitProgress(NaN, 45, 4), { pct: 0, step: 0, slow: false });
assert.strictEqual(waitProgress(-5, 0, 0).pct, 0);
assert.strictEqual(waitProgress(30, NaN, 0).step, 0);

assert.strictEqual(waitClock(0), "0 s");
assert.strictEqual(waitClock(8.9), "8 s");
assert.strictEqual(waitClock(65), "1 min 5 s");
assert.strictEqual(waitClock(NaN), "0 s");

console.log("waitProgress tests passed");
