import assert from "node:assert";
import { POST } from "../app/api/rewards/claim/route";
import { REWARD_CAMPAIGNS } from "./rewardCampaigns";
import { memoryKv, type Kv } from "./kv";
import { claimReward, cleanEmail, cleanPoints, mailbox, newCode } from "./rewards";
import type { RunPoint } from "./runCheck";
import type { LatLng } from "./turnCues";

const GAS = REWARD_CAMPAIGNS[0];
const NOW = Date.parse("2027-01-10T12:00:00Z");
const T0 = Date.parse("2027-01-09T15:00:00Z");

/** someone running the line at 2.8 m/s, their GPS wandering a few metres, differently on every run */
function run(line: LatLng[], t0 = T0): RunPoint[] {
  const out: RunPoint[] = [];
  let t = t0;
  let k = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const d = Math.hypot((b[0] - a[0]) * 110540, (b[1] - a[1]) * 84400);
    const n = Math.max(1, Math.round(d / 9));
    for (let s = 0; s < n; s++, k++) {
      out.push({ lat: a[0] + ((b[0] - a[0]) * s) / n + (Math.sin(k / 7 + t0 / 1.7e6) * 5) / 110540, lng: a[1] + ((b[1] - a[1]) * s) / n + (Math.cos(k / 9 + t0 / 2.3e6) * 5) / 84400, t });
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
  assert.strictEqual(later?.status, "have-one", "a second run is not a second reward, and typing an email does not show its code");
  assert.ok(!JSON.stringify(later).includes(first.code));
  const other = await claim("b@x.com", run(line, T0 + 3_600_000));
  assert.ok(other?.status === "code" && !other.again && other.code !== first.code, "another person's own run");
  assert.strictEqual((await claim("c@x.com", run([...line].reverse(), T0 + 10_000_000)))?.status, "code", "run the other way round");

  // the other place counts just as much, and is not a second reward
  const uptown = GAS.routes[1].route.points;
  const far = await claim("f@x.com", run(uptown, T0 + 20_000_000));
  assert.ok(far?.status === "code" && far.routeId === GAS.routes[1].routeId && first.routeId === GAS.routes[0].routeId);
  const both = await claim("a@x.com", run(uptown, T0 + 30_000_000));
  assert.strictEqual(both?.status, "have-one", "both places are still one reward");
  assert.strictEqual((await claim("A+two@x.com".toLowerCase(), run(line, T0 + 40_000_000)))?.status, "have-one", "me+two@ is still me");

  assert.strictEqual((await claim("d@x.com", run(line.slice(0, Math.floor(line.length * 0.7)), T0 + 1)))?.status, "failed", "two letters are not GAS");
  assert.strictEqual((await claim("d@x.com", run(line, Date.parse("2026-11-01T15:00:00Z"))))?.status, "too-old");
  assert.strictEqual(await claimReward(store, "nike", "d@x.com", run(line), NOW), null);

  // one recording, changed and sent in by someone else
  const mine = memoryKv();
  const real = run(line);
  assert.strictEqual((await claim("a@x.com", real, mine))?.status, "code");
  const copies: Record<string, RunPoint[]> = {
    "100 m cut off each end": real.slice(11, -11),
    "every second point": real.filter((_, i) => i % 2 === 0),
    "every fourth point": real.filter((_, i) => i % 4 === 0),
    "a day later": real.map((p) => ({ ...p, t: p.t! - 86_400_000 })),
    "rounded positions": real.map((p) => ({ ...p, lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5) })),
    "cut, thinned and moved": real.slice(10, -10).filter((_, i) => i % 3 !== 0).map((p) => ({ ...p, t: p.t! + 60_000 })),
  };
  for (const [how, copy] of Object.entries(copies)) assert.strictEqual((await claim(`${how.length}@y.com`, copy, mine))?.status, "run-used", how);
  // thirty other people, one of them running beside the first
  const wander = (r: RunPoint[], k: number) => r.map((p, i) => ({ ...p, lat: p.lat + (Math.sin(i / 11 + k) * 3 + ((i * 7919 * k) % 13) / 13) / 110540, lng: p.lng + (Math.cos(i / 8 + k) * 3) / 84400 }));
  for (let k = 1; k <= 30; k++) assert.strictEqual((await claim(`p${k}@y.com`, wander(run(line, T0 + 3_000 + (k - 1) * 600_000), k), mine))?.status, "code", `runner ${k}`);
  // two different cuts of one file at the same moment: one code
  const race = memoryKv();
  const two = await Promise.all([claim("r1@y.com", real.slice(10), race), claim("r2@y.com", real.slice(0, -10), race)]);
  assert.strictEqual(two.filter((r) => r?.status === "code").length, 1, "one code for one run");

  // stopped halfway (the run was noted, the code was not): the same person can finish
  const half = memoryKv();
  let broken = true;
  const flaky: Kv = { ...half, setNew: async (k, v) => { if (broken && k.includes(":person:")) throw new Error("down"); return half.setNew(k, v); } };
  await assert.rejects(claim("e@x.com", run(line), flaky));
  broken = false;
  assert.strictEqual((await claim("e@x.com", run(line), flaky))?.status, "code");

  // nothing personal is kept
  const seen: string[] = [];
  await claim("someone@example.com", run(line), { ...memoryKv(), setNew: async (k, v) => (seen.push(k, v), true), takeMarks: async (k, w) => (seen.push(...k, w), null) });
  assert.ok(!seen.join().includes("someone") && !/4\d\.\d{3}/.test(seen.join()), "no address or place in the store");

  assert.strictEqual(cleanEmail(" Me@Site.COM "), "me@site.com");
  for (const bad of ["", "me", "me@site", "a b@c.de", 5, null]) assert.strictEqual(cleanEmail(bad), null);
  assert.strictEqual(mailbox("r.a.l+gas@googlemail.com"), "ral@gmail.com");
  assert.strictEqual(mailbox("a.b+c@x.com"), "a.b@x.com");
  assert.strictEqual(mailbox("+x@x.com"), "+x@x.com");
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
