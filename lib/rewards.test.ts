import assert from "node:assert";
import { POST } from "../app/api/rewards/claim/route";
import { REWARD_CAMPAIGNS } from "./rewardCampaigns";
import { memoryKv, type Kv } from "./kv";
import { claimReward, cleanEmail, cleanPoints, newCode } from "./rewards";
import type { RunPoint } from "./runCheck";
import type { LatLng } from "./turnCues";

const GAS = REWARD_CAMPAIGNS[0];
const NOW = Date.parse("2027-01-10T12:00:00Z");
const T0 = Date.parse("2027-01-09T15:00:00Z");

/** someone running the line at 2.8 m/s, their GPS wandering a few metres */
function run(line: LatLng[], t0 = T0): RunPoint[] {
  const out: RunPoint[] = [];
  let t = t0;
  let k = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const d = Math.hypot((b[0] - a[0]) * 110540, (b[1] - a[1]) * 84400);
    const n = Math.max(1, Math.round(d / 9));
    for (let s = 0; s < n; s++, k++) {
      out.push({ lat: a[0] + ((b[0] - a[0]) * s) / n + (Math.sin(k / 7) * 5) / 110540, lng: a[1] + ((b[1] - a[1]) * s) / n + (Math.cos(k / 9) * 5) / 84400, t });
      t += (d / n / 2.8) * 1000;
    }
  }
  return out;
}

async function main() {
  const line = GAS.routes[0].route.points;
  const store = memoryKv();
  const claim = (email: string, r: RunPoint[], s: Kv = store) => claimReward(s, GAS.id, email, r, NOW);

  const first = await claim("a@x.com", run(line));
  assert.ok(first?.status === "code" && !first.again && /^TEST-[A-Z2-9]{8}$/.test(first.code), JSON.stringify(first));
  const same = await claim("a@x.com", run(line));
  assert.ok(same?.status === "code" && same.again && same.code === first.code, "the same person gets the same code back");
  assert.strictEqual((await claim("b@x.com", run(line)))?.status, "run-used", "a friend's file");
  const later = await claim("a@x.com", run(line, T0 + 7_200_000));
  assert.ok(later?.status === "code" && later.code === first.code, "a second run is not a second reward");
  const other = await claim("b@x.com", run(line, T0 + 3_600_000));
  assert.ok(other?.status === "code" && !other.again && other.code !== first.code, "another person's own run");
  assert.strictEqual((await claim("c@x.com", run([...line].reverse(), T0 + 10_000_000)))?.status, "code", "run the other way round");

  // the other place counts just as much, and is not a second reward
  const uptown = GAS.routes[1].route.points;
  const far = await claim("f@x.com", run(uptown, T0 + 20_000_000));
  assert.ok(far?.status === "code" && far.routeId === GAS.routes[1].routeId && first.routeId === GAS.routes[0].routeId);
  const both = await claim("a@x.com", run(uptown, T0 + 30_000_000));
  assert.ok(both?.status === "code" && both.again && both.code === first.code, "both places are still one reward");

  assert.strictEqual((await claim("d@x.com", run(line.slice(0, Math.floor(line.length * 0.7)), T0 + 1)))?.status, "failed", "two letters are not GAS");
  assert.strictEqual((await claim("d@x.com", run(line, Date.parse("2026-11-01T15:00:00Z"))))?.status, "too-old");
  assert.strictEqual(await claimReward(store, "nike", "d@x.com", run(line), NOW), null);

  // stopped halfway (the run was noted, the code was not): the same person can finish
  const half = memoryKv();
  let broken = true;
  const flaky: Kv = { ...half, setNew: async (k, v) => { if (broken && k.includes(":person:")) throw new Error("down"); return half.setNew(k, v); } };
  await assert.rejects(claim("e@x.com", run(line), flaky));
  broken = false;
  assert.strictEqual((await claim("e@x.com", run(line), flaky))?.status, "code");

  // nothing personal is kept
  const seen: string[] = [];
  await claim("someone@example.com", run(line), { ...memoryKv(), setNew: async (k, v) => (seen.push(k, v), true) });
  assert.ok(!seen.join().includes("someone") && !/4\d\.\d{3}/.test(seen.join()), "no address or place in the store");

  assert.strictEqual(cleanEmail(" Me@Site.COM "), "me@site.com");
  for (const bad of ["", "me", "me@site", "a b@c.de", 5, null]) assert.strictEqual(cleanEmail(bad), null);
  assert.strictEqual(cleanPoints([[1, 2, null], [1, 2, 3]])?.length, 2);
  for (const bad of [null, [], [[1, 2, 3]], [[1, 2, "3"], [1, 2, 3]], [[1, 200, 3], [1, 2, 3]], [[NaN, 2, 3], [1, 2, 3]], ["x", "y"]]) assert.strictEqual(cleanPoints(bad), null);
  assert.notStrictEqual(newCode("T"), newCode("T"));

  // the endpoint
  const post = async (body: unknown) => {
    const r = await POST(new Request("http://local.test/api/rewards/claim", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
    return { status: r.status, body: (await r.json()) as { status?: string; error?: string } };
  };
  const points = run(line, Date.now() - 7_200_000).map((p) => [p.lat, p.lng, p.t]);
  assert.strictEqual((await post("not json")).status, 400);
  assert.strictEqual((await post({ campaign: GAS.id, email: "nope", points })).status, 400);
  assert.strictEqual((await post({ campaign: GAS.id, email: "a@x.com", points: [] })).status, 400);
  assert.strictEqual((await post({ campaign: "nike", email: "a@x.com", points })).status, 404);
  assert.strictEqual((await post({ campaign: GAS.id, email: "a@x.com", points })).body.status, "code");
  for (let i = 0; i < 40; i++) await post({ campaign: "nike", email: "a@x.com", points: points.slice(0, 2) });
  assert.strictEqual((await post({ campaign: GAS.id, email: "a@x.com", points })).status, 429, "too many tries");
  console.log("rewards: all passed");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
