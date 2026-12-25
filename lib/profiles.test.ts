import assert from "node:assert";
import { GET, POST } from "../app/api/profile/route";
import { POST as CLAIM } from "../app/api/rewards/claim/route";
import { kv, memoryKv } from "./kv";
import { siteOf } from "./passkeys";
import { addRun, cleanName, createUser, linkUser, listRuns, makeLink, sessionUser, startSession } from "./profiles";
import { REWARD_CAMPAIGNS } from "./rewardCampaigns";
import type { RunPoint } from "./runCheck";
import type { LatLng } from "./turnCues";

const [A, B] = REWARD_CAMPAIGNS[0].routes;

/** someone running the line at 2.8 m/s, their GPS wandering a few metres */
function run(line: LatLng[], t0: number): RunPoint[] {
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
    me: async () => (await read(await GET(new Request("http://local.test/api/profile", { headers: headers() })))).body as unknown as { user: { name: string } | null; runs: { reward?: { code: string }; title: string }[] },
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

  // links and sessions
  const t = await startSession(store, sam.id);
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
