import assert from "node:assert";
import { rmSync } from "node:fs";
import { GET, POST } from "../app/api/profile/route";
import { POST as CLAIM } from "../app/api/rewards/claim/route";
import { kv, memoryKv } from "./kv";
import { newDrawJobId, saveDrawJob, type DrawJob } from "./drawJob";
import { siteOf } from "./passkeys";
import { ALL_RUNS } from "./allRuns";
import { checkRun } from "./runCheck";
import { addRun, cleanName, cleanPhoto, communityProfiles, createUser, deleteUser, linkUser, listRuns, makeLink, publicProfile, saveOwnRoute, sessionUser, startSession } from "./profiles";
import { REWARD_CAMPAIGNS } from "./rewardCampaigns";
import type { RunPoint } from "./runCheck";
import type { LatLng } from "./turnCues";

const [A, B] = REWARD_CAMPAIGNS[0].routes;

/** someone running the line at 2.8 m/s, their GPS wandering a few metres, differently on every run */
function run(line: LatLng[], t0: number): RunPoint[] {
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

/** a browser: keeps its cookie */
function browser(origin: string | null = "http://localhost:3000") {
  let cookie = "";
  const headers = () => ({ ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}), "x-forwarded-for": "9.9.9.9" });
  const read = async (r: Response) => {
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: r.status, body: (await r.json()) as Record<string, never> & { error?: string } };
  };
  return {
    post: async (body: unknown) => read(await POST(new Request("http://local.test/api/profile", { method: "POST", headers: headers(), body: JSON.stringify(body) }))),
    me: async () => (await read(await GET(new Request("http://local.test/api/profile", { headers: headers() })))).body as unknown as { user: { name: string } | null; runs: { reward?: { code: string }; title: string }[]; routes: { title: string; points: LatLng[] }[] },
    claim: async (body: unknown) => (await CLAIM(new Request("http://local.test/api/rewards/claim", { method: "POST", headers: headers(), body: JSON.stringify(body) }))).json(),
    cookie: () => cookie,
  };
}

async function main() {
  assert.strictEqual(cleanName("  Sam \n  Lee "), "Sam Lee");
  for (const bad of ["", "  ", "x".repeat(41), 5, null, "\u200b\u0000"]) assert.strictEqual(cleanName(bad), null);

  // runs
  const now = Date.now();
  const store = memoryKv();
  const sam = await createUser(store, "Sam");
  const kim = await createUser(store, "Kim");
  const r1 = run(A.route.points, now - 9e6);
  assert.strictEqual((await addRun(store, sam, A.routeId, r1))?.status, "saved");
  assert.strictEqual((await addRun(store, sam, A.routeId, r1))?.status, "already");
  assert.strictEqual((await addRun(store, kim, A.routeId, r1))?.status, "run-used", "a friend's file");
  assert.strictEqual((await addRun(store, kim, B.routeId, run(A.route.points, now - 8e6)))?.status, "failed", "the wrong route");
  assert.strictEqual(await addRun(store, kim, "nope", r1), null);
  assert.strictEqual((await listRuns(store, sam.id)).length, 1);
  assert.strictEqual((await listRuns(store, kim.id)).length, 0);

  // someone who deleted their profile and starts over can add their own run again
  await deleteUser(store, sam);
  const sam2 = await createUser(store, "Sam");
  assert.strictEqual((await addRun(store, sam2, A.routeId, r1))?.status, "saved");
  assert.strictEqual((await addRun(store, kim, A.routeId, r1))?.status, "run-used", "still not for others");

  // a run of someone's own drawing
  const drawing: LatLng[] = [[40.72, -73.99], [40.73, -73.99], [40.73, -73.98], [40.72, -73.98], [40.72, -73.99]];
  await saveOwnRoute(store, kim, "job-0", "My star", drawing);
  await saveOwnRoute(store, kim, "job-0", "My star", drawing);
  const own = (await store.hall(`profile:routes:${kim.id}`));
  const ownId = Object.keys(own)[0];
  assert.strictEqual(Object.keys(own).length, 1, "saving it twice keeps one");
  assert.strictEqual((await addRun(store, kim, ownId, run(drawing, now - 5e6)))?.status, "saved");
  assert.ok((await listRuns(store, kim.id))[0].line!.length === 5);
  assert.strictEqual(await addRun(store, sam2, ownId, run(drawing, now - 5e6)), null, "other people's drawings stay theirs");

  // every route we show can be run and passes
  for (const r of ALL_RUNS) assert.ok(checkRun({ points: r.coords }, run(r.coords, now - 5e7)).ok, r.id);

  // links and sessions
  await store.set(`profile:user:${sam.id}`, JSON.stringify(sam));
  const t = await startSession(store, sam);
  assert.strictEqual((await sessionUser(store, t))?.name, "Sam");
  assert.strictEqual(await sessionUser(store, "made-up-token-made-up-token"), null);
  const link = await makeLink(store, sam);
  assert.strictEqual((await linkUser(store, link))?.id, sam.id);
  const fresh = (await sessionUser(store, t))!;
  const link2 = await makeLink(store, fresh);
  assert.strictEqual(await linkUser(store, link), null, "the older link stops working");
  assert.strictEqual((await linkUser(store, link2))?.id, sam.id);

  // which sites may ask
  assert.strictEqual(siteOf("https://www.pacecasso.com")?.rpID, "pacecasso.com");
  for (const bad of ["https://evil.com", "https://www.pacecasso.com.evil.com", "http://www.pacecasso.com", null]) assert.strictEqual(siteOf(bad), null);

  // the endpoint: Ralph makes a profile for a friend and sends the link
  const ralph = browser();
  assert.strictEqual((await ralph.me()).user, null);
  assert.strictEqual((await ralph.post({ do: "add-run" })).status, 401);
  assert.strictEqual((await ralph.post({ do: "create", name: " " })).status, 400);
  assert.strictEqual((await ralph.post({ do: "create", name: "Friend" })).status, 200);
  const made = (await ralph.post({ do: "make-link" })).body as unknown as { link: string };
  const secret = made.link.split("#open=")[1];
  assert.ok(secret && !made.link.split("#")[0].includes(secret));
  await ralph.post({ do: "sign-out" });
  assert.strictEqual((await ralph.me()).user, null);
  const friend = browser();
  assert.strictEqual((await friend.post({ do: "link-look", link: secret })).body.name, "Friend");
  assert.strictEqual((await friend.me()).user, null, "looking is not opening");
  await friend.post({ do: "link-open", link: secret });
  assert.strictEqual((await friend.me()).user?.name, "Friend");
  assert.strictEqual((await friend.post({ do: "link-open", link: "x" })).status, 400);

  // the short way: from his own profile, without leaving it
  const owner = browser();
  assert.strictEqual((await owner.post({ do: "create-friend", name: "Pal" })).status, 401);
  await owner.post({ do: "create", name: "Owner" });
  const pal = (await owner.post({ do: "create-friend", name: "Pal" })).body as unknown as { name: string; link: string };
  assert.strictEqual((await owner.me()).user?.name, "Owner");
  const palPhone = browser();
  await palPhone.post({ do: "link-open", link: pal.link.split("#open=")[1] });
  assert.strictEqual((await palPhone.me()).user?.name, "Pal");

  // friends' links can be made again until they have been in
  const kit = (await owner.post({ do: "create-friend", name: "Kit" })).body as unknown as { link: string };
  const waiting = () => owner.me().then((m) => (m as unknown as { friends: { id: string; name: string }[] }).friends);
  assert.deepStrictEqual((await waiting()).map((f) => f.name), ["Kit"], "Pal is in already");
  const kitId = (await waiting())[0].id;
  assert.strictEqual((await palPhone.post({ do: "friend-link", id: kitId })).status, 400, "only by who made it");
  const kit2 = (await owner.post({ do: "friend-link", id: kitId })).body as unknown as { link: string };
  const kitPhone = browser();
  assert.strictEqual((await kitPhone.post({ do: "link-open", link: kit.link.split("#open=")[1] })).status, 400);
  assert.strictEqual((await kitPhone.post({ do: "link-open", link: kit2.link.split("#open=")[1] })).status, 200);
  assert.deepStrictEqual(await waiting(), []);
  assert.strictEqual((await owner.post({ do: "friend-link", id: kitId })).status, 400, "Kit's own now");

  // a page that lost track must not replace the profile
  assert.strictEqual((await owner.post({ do: "create", name: "Second" })).status, 409);
  assert.strictEqual((await owner.me()).user?.name, "Owner");

  // details
  type Mine = { user: { name: string; email?: string; city?: string; photo: string | null; slug?: string; shown: boolean } };
  const about = async (b: ReturnType<typeof browser>) => ((await b.me()) as unknown as Mine).user;
  const jpg = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]).toString("base64")}`;
  assert.strictEqual(cleanPhoto(jpg), jpg);
  for (const bad of ["data:image/svg+xml;base64,AAAA", jpg.replace("jpeg", "png"), "data:image/jpeg;base64,PHN2Zz4=", jpg + '"onload="x', "x".repeat(70_000), 5]) assert.strictEqual(cleanPhoto(bad), null);
  assert.strictEqual((await owner.post({ do: "update", name: "Owner One", email: "nope" })).status, 400);
  assert.strictEqual((await owner.post({ do: "update", name: "Owner One", email: "O@x.com", city: "New York", photo: jpg })).status, 200);
  assert.deepStrictEqual([(await about(owner)).email, (await about(owner)).city, (await about(owner)).photo], ["o@x.com", "New York", jpg]);
  await owner.post({ do: "update", name: "Owner One", city: "Boston" });
  assert.deepStrictEqual([(await about(owner)).email, (await about(owner)).city, (await about(owner)).photo], [undefined, "Boston", jpg], "the picture stays unless it is changed");

  // the public page
  const live = kv()!;
  assert.deepStrictEqual(await communityProfiles(live), []);
  await owner.post({ do: "update", name: "Owner One", email: "o@x.com", city: "Boston" });
  await owner.post({ do: "show", shown: true });
  const slug = (await about(owner)).slug!;
  assert.deepStrictEqual(await communityProfiles(live), [], "nothing run yet");
  const ownPts = run(A.route.points, now - 3e6).map((p) => [p.lat, p.lng, p.t]);
  const prize = await owner.claim({ campaign: "gas-digital", email: "o@x.com", points: ownPts });
  const seen = (await publicProfile(live, slug))!;
  assert.ok(seen.name === "Owner One" && seen.runs.length === 1 && seen.runs[0].sponsor === "Gas Digital");
  assert.ok(!JSON.stringify(seen).includes("o@x.com") && !JSON.stringify(seen).includes(prize.code), "no email, no code");
  assert.strictEqual((await communityProfiles(live)).length, 1);
  const key = ((await owner.me()).runs[0] as unknown as { key: string }).key;
  assert.strictEqual((await palPhone.post({ do: "hide-run", key, hidden: true })).status, 404, "not someone else's run");
  await owner.post({ do: "hide-run", key, hidden: true });
  assert.strictEqual((await publicProfile(live, slug))!.runs.length, 0);
  await owner.post({ do: "hide-run", key, hidden: false });
  await owner.post({ do: "show", shown: false });
  assert.strictEqual(await publicProfile(live, slug), null);
  assert.deepStrictEqual(await communityProfiles(live), []);
  await owner.post({ do: "show", shown: true });
  assert.strictEqual((await about(owner)).slug, slug, "the same address again");
  assert.strictEqual((await owner.post({ do: "save-route", job: "0".repeat(32), index: 0, title: "x" })).status, 404);
  // a drawing with this person's own changes (Edit route, Dec 26)
  process.env.ROUTE_JOB_SECRET ??= "only for this test";
  const job = newDrawJobId();
  const drawn = [[40.72, -73.99], [40.73, -73.99], [40.73, -73.98], [40.72, -73.98], [40.72, -73.99]] as LatLng[];
  await saveDrawJob({ kind: "draw", id: job, status: "done", routes: [{ km: 3.9, points: drawn }] } as unknown as DrawJob);
  const altered = [...drawn.slice(1), drawn[1]];
  const ask = { do: "save-route", job, index: 0, title: "My square" };
  assert.strictEqual((await owner.post({ ...ask, points: altered })).status, 200);
  assert.deepStrictEqual((await owner.me()).routes.find((r) => r.title === "My square")?.points, altered, "saved as changed");
  for (const bad of ["x", [[1, 2]], drawn.map(([a, b]) => [a + 1, b]), [["a", 1], [2, 3]], null])
    assert.strictEqual((await owner.post({ ...ask, points: bad })).status, 400, "not this drawing");
  assert.strictEqual((await owner.post(ask)).status, 200);
  assert.deepStrictEqual((await owner.me()).routes.filter((r) => r.title === "My square").map((r) => r.points), [drawn], "one copy, the original again");
  rmSync(`.route-jobs/${job}.bin`, { force: true });

  // signed out everywhere but here
  const back = (await owner.post({ do: "make-link" })).body as unknown as { link: string };
  const second = browser();
  await second.post({ do: "link-open", link: back.link.split("#open=")[1] });
  assert.strictEqual((await second.me()).user?.name, "Owner One");
  await owner.post({ do: "sign-out-everywhere" });
  assert.strictEqual((await second.me()).user, null);
  assert.strictEqual((await owner.me()).user?.name, "Owner One");
  assert.strictEqual((await browser().post({ do: "link-look", link: back.link.split("#open=")[1] })).status, 400);
  await owner.post({ do: "delete" });
  assert.strictEqual(await publicProfile(live, slug), null, "deleted means gone");

  // a reward claimed while signed in lands on the profile with its code
  const pts = (r: RunPoint[]) => r.map((p) => [p.lat, p.lng, p.t]);
  const won = await friend.claim({ campaign: "gas-digital", email: "f@example.com", points: pts(run(A.route.points, now - 7e6)) });
  assert.ok(won.status === "code" && won.onProfile === true, JSON.stringify(won.status));
  const mine = (await friend.me()).runs;
  assert.ok(mine.length === 1 && mine[0].reward?.code === won.code);
  assert.strictEqual((await friend.post({ do: "add-run", routeId: A.routeId, points: pts(run(A.route.points, now - 7e6)) })).body.status, "already");
  assert.strictEqual((await friend.me()).runs[0].reward?.code, won.code, "adding it again keeps the code");
  const guest = await browser().claim({ campaign: "gas-digital", email: "g@example.com", points: pts(run(B.route.points, now - 6e6)) });
  assert.ok(guest.status === "code" && guest.onProfile === false, "no profile needed");

  // other sites, bad passkeys, wiped profiles
  assert.strictEqual((await browser("https://evil.com").post({ do: "create", name: "x" })).status, 403);
  assert.strictEqual((await browser(null).post({ do: "create", name: "x" })).status, 403);
  assert.strictEqual((await friend.post({ do: "add-passkey", reply: { id: "x" } })).status, 400);
  for (const reply of [null, {}, { id: "x" }, "y"]) assert.strictEqual((await friend.post({ do: "sign-in", reply })).status, 400);
  assert.strictEqual((await friend.post({ do: "make-coffee" })).status, 400);
  const other = browser();
  await other.post({ do: "link-open", link: secret });
  await friend.post({ do: "delete" });
  assert.strictEqual((await friend.me()).user, null);
  assert.strictEqual((await other.me()).user, null, "gone on every device");
  assert.strictEqual((await browser().post({ do: "link-look", link: secret })).status, 400);
  let last = 0;
  for (let i = 0; i < 130; i++) last = (await friend.post({ do: "sign-in-options" })).status;
  assert.strictEqual(last, 429, "too many tries");

  // cookie flags, and no storage means off, not "forget everything"
  const env = process.env as Record<string, string | undefined>;
  const was = env.NODE_ENV;
  env.NODE_ENV = "production";
  assert.strictEqual(kv(), null);
  assert.strictEqual(siteOf("http://localhost:3000"), null);
  env.NODE_ENV = was;
  console.log("profiles: all passed");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
