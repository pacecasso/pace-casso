import crypto from "node:crypto";
import type { Kv } from "./kv";
import { getRun } from "./allRuns";
import { mailbox, runFingerprint } from "./rewards";
import { checkRun, type RunCheck, type RunPoint } from "./runCheck";
import { alongMeters, type LatLng } from "./turnCues";

/**
 * Profiles (Ralph, Dec 25: "if we want it to be sticky we should have
 * profiles"). A name, a picture, a home city and the PCRs (PaceCasso routes:
 * runs that passed the check), which the person can put on a public page. No
 * password; the email is optional. A browser stays signed in, and there are
 * three ways back in: a passkey (Face ID, fingerprint or the computer's PIN;
 * lib/passkeys.ts), a link sent to that email, and a private link, which is
 * also how someone sets up a profile for a friend.
 *
 * Tokens are stored as fingerprints only, so the database cannot sign anyone in.
 */
export type Passkey = { id: string; publicKey: string; counter: number; transports?: string[]; added: number };
export type User = {
  id: string;
  name: string;
  created: number;
  passkeys: Passkey[];
  /** fingerprint of the live private link */
  link?: string;
  /** only ever shown to the person */
  email?: string;
  city?: string;
  hasPhoto?: boolean;
  /** goes up when they sign out everywhere: sessions from before stop working */
  epoch?: number;
  /** the public page /pcr/<slug>; the address stays the same when it is switched off and on again */
  slug?: string;
  shown?: boolean;
};
/** a route from someone's own drawing, kept so they can run it and send the run in */
export type OwnRoute = { id: string; title: string; km: number; points: LatLng[]; added: number };
export type SavedRun = {
  /** where it is kept; names the run when the page asks to hide it */
  key: string;
  routeId: string;
  title: string;
  /** when it was run, ms */
  at: number;
  runM: number;
  seconds: number | null;
  /** set when this run earned a reward */
  reward?: { sponsor: string; code: string; practice: boolean };
  /** the route's shape, for own drawings only (gallery routes have a picture) */
  line?: LatLng[];
  /** left out of the public page */
  hidden?: boolean;
};

export const SESSION_DAYS = 180;
export const LINK_DAYS = 7;
const DAY = 86_400;
const MAX_RUNS = 1000;
const MAX_OWN = 50;
/** enough points to draw the shape of a route on a card */
const CARD_POINTS = 300;

const hash = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const token = () => crypto.randomBytes(32).toString("base64url");
const userKey = (id: string) => `profile:user:${id}`;
const runsKey = (id: string) => `profile:runs:${id}`;
const ownKey = (id: string) => `profile:routes:${id}`;
const photoKey = (id: string) => `profile:photo:${id}`;
const friendsKey = (id: string) => `profile:friends:${id}`;
const slugKey = (slug: string) => `profile:public:${slug}`;
/** slug -> when it went public */
const COMMUNITY = "profile:community";
const sessionKey = (t: string) => `profile:session:${hash(t)}`;
const linkKey = (h: string) => `profile:link:${h}`;
/** user id -> when: whose profiles give this email address */
const mailKey = (email: string) => `profile:mail:${hash(mailbox(email))}`;

export function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const n = v.replace(/[\p{C}\s]+/gu, " ").trim();
  return n && [...n].length <= 40 ? n : null;
}

/** a small square picture made in the page (components/ProfileDetails.tsx); nothing else is accepted */
const MAX_PHOTO = 60_000;
export function cleanPhoto(v: unknown): string | null {
  if (typeof v !== "string" || v.length > MAX_PHOTO) return null;
  const m = v.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) return null;
  const b = Buffer.from(m[1], "base64");
  return b.length > 100 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? v : null;
}
export const getPhoto = (kv: Kv, id: string) => kv.get(photoKey(id));
export const setPhoto = (kv: Kv, id: string, photo: string | null) => (photo ? kv.set(photoKey(id), photo) : kv.del(photoKey(id)));

export async function getUser(kv: Kv, id: string): Promise<User | null> {
  const raw = await kv.get(userKey(id));
  return raw ? (JSON.parse(raw) as User) : null;
}
export const saveUser = (kv: Kv, u: User) => kv.set(userKey(u.id), JSON.stringify(u));

export async function createUser(kv: Kv, name: string): Promise<User> {
  const user: User = { id: crypto.randomUUID(), name, created: Date.now(), passkeys: [] };
  await saveUser(kv, user);
  return user;
}

export async function startSession(kv: Kv, user: User): Promise<string> {
  const t = token();
  await renewSession(kv, user, t);
  return t;
}
/** each visit starts the 180 days again, so nobody who uses the site is signed out by the calendar */
export const renewSession = (kv: Kv, user: User, t: string) => kv.set(sessionKey(t), `${user.id}|${user.epoch ?? 0}`, SESSION_DAYS * DAY);
export async function sessionUser(kv: Kv, t: string | null): Promise<User | null> {
  const [id, epoch] = ((t && (await kv.get(sessionKey(t)))) || "").split("|");
  const user = id ? await getUser(kv, id) : null;
  return user && Number(epoch ?? 0) === (user.epoch ?? 0) ? user : null;
}
/** every device is signed out and the private link stops working */
export async function signOutEverywhere(kv: Kv, user: User): Promise<User> {
  if (user.link) await kv.del(linkKey(user.link));
  const next = { ...user, link: undefined, epoch: (user.epoch ?? 0) + 1 };
  await saveUser(kv, next);
  return next;
}
export const endSession = (kv: Kv, t: string) => kv.del(sessionKey(t));

/** a new private link; the one before it stops working */
export async function makeLink(kv: Kv, user: User): Promise<string> {
  if (user.link) await kv.del(linkKey(user.link));
  const t = token();
  const link = hash(t);
  await kv.set(linkKey(link), user.id, LINK_DAYS * DAY);
  await saveUser(kv, { ...user, link });
  return t;
}
export async function linkUser(kv: Kv, t: unknown): Promise<User | null> {
  if (typeof t !== "string" || t.length > 100) return null;
  const [id, epoch] = ((await kv.get(linkKey(hash(t)))) ?? "").split("|");
  const user = id ? await getUser(kv, id) : null;
  return user && (epoch === undefined || Number(epoch) === (user.epoch ?? 0)) ? user : null;
}

/** which address belongs to which profile, for the way back in by email */
export async function noteEmail(kv: Kv, userId: string, before: string | undefined, now: string | undefined): Promise<void> {
  if (before && before !== now) await kv.hdel(mailKey(before), userId);
  if (now) await kv.hset(mailKey(now), userId, String(Date.now()));
}
/**
 * Links back in for someone who lost their profile, to be sent to that address
 * and shown nowhere else. They work for an hour and leave the person's own
 * private link alone, so asking for someone else's changes nothing for them.
 * At most three mails an hour to one address, however many people ask.
 */
export async function linksForEmail(kv: Kv, email: string): Promise<{ to: string; name: string; link: string }[]> {
  const ids = Object.entries(await kv.hall(mailKey(email)))
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .map(([id]) => id);
  if (!ids.length || (await kv.hit(`${mailKey(email)}:sent`)) > 3) return [];
  const out: { to: string; name: string; link: string }[] = [];
  for (const id of ids.slice(0, 5)) {
    const user = await getUser(kv, id);
    // to the address as they saved it, not as the asker typed it
    if (!user?.email || mailbox(user.email) !== mailbox(email)) continue;
    const t = token();
    await kv.set(linkKey(hash(t)), `${user.id}|${user.epoch ?? 0}`, 3600);
    out.push({ to: user.email, name: user.name, link: t });
  }
  return out;
}

/**
 * Friends someone set up who have not opened their link yet. Links run out
 * after 7 days, so until the first visit the person who made the profile can
 * make another; after that it belongs to the friend alone.
 */
export async function addFriend(kv: Kv, owner: User, name: string): Promise<{ friend: User; link: string }> {
  const friend = await createUser(kv, name);
  await kv.set(`profile:made-by:${friend.id}`, owner.id);
  await kv.hset(friendsKey(owner.id), friend.id, name);
  return { friend, link: await makeLink(kv, friend) };
}
export async function waitingFriends(kv: Kv, owner: User): Promise<{ id: string; name: string }[]> {
  return Object.entries(await kv.hall(friendsKey(owner.id))).map(([id, name]) => ({ id, name }));
}
export async function newFriendLink(kv: Kv, owner: User, friendId: unknown): Promise<{ name: string; link: string } | null> {
  if (typeof friendId !== "string" || (await kv.get(`profile:made-by:${friendId}`)) !== owner.id) return null;
  const friend = await getUser(kv, friendId);
  return friend ? { name: friend.name, link: await makeLink(kv, friend) } : null;
}
/** the friend is in: nobody else can make links for this profile any more */
export async function friendArrived(kv: Kv, user: User): Promise<void> {
  const owner = await kv.take(`profile:made-by:${user.id}`);
  if (owner) await kv.hdel(friendsKey(owner), user.id);
}

export const passkeyKey = (credentialId: string) => `profile:passkey:${hash(credentialId)}`;

/** everything about the person goes; a bare "this run was used" mark stays */
export async function deleteUser(kv: Kv, user: User): Promise<void> {
  for (const p of user.passkeys) await kv.del(passkeyKey(p.id));
  if (user.link) await kv.del(linkKey(user.link));
  if (user.email) await noteEmail(kv, user.id, user.email, undefined);
  if (user.slug) {
    await kv.del(slugKey(user.slug));
    await kv.hdel(COMMUNITY, user.slug);
  }
  for (const f of await waitingFriends(kv, user)) await kv.del(`profile:made-by:${f.id}`);
  for (const k of [runsKey, ownKey, photoKey, friendsKey]) await kv.del(k(user.id));
  await kv.del(userKey(user.id));
}

export async function listRuns(kv: Kv, userId: string): Promise<SavedRun[]> {
  return Object.entries(await kv.hall(runsKey(userId)))
    .map(([key, r]) => ({ ...(JSON.parse(r) as SavedRun), key }))
    .sort((a, b) => b.at - a.at);
}

/** every so many points, always with both ends */
function thin(points: LatLng[], max: number): LatLng[] {
  const every = Math.max(1, (points.length - 1) / (max - 1));
  const out: LatLng[] = [];
  for (let i = 0; i < points.length - 1; i += every) out.push(points[Math.floor(i)]);
  return [...out, points[points.length - 1]].map(([a, b]) => [+a.toFixed(5), +b.toFixed(5)]);
}

export async function listOwnRoutes(kv: Kv, userId: string): Promise<OwnRoute[]> {
  return Object.values(await kv.hall(ownKey(userId)))
    .map((r) => JSON.parse(r) as OwnRoute)
    .sort((a, b) => b.added - a.added);
}
/** `source` names the drawing it came from, so saving it twice keeps one */
export async function saveOwnRoute(kv: Kv, user: User, source: string, title: string, points: LatLng[]): Promise<"saved" | "full"> {
  const id = `own-${hash(source).slice(0, 16)}`;
  const mine = await kv.hall(ownKey(user.id));
  if (!mine[id] && Object.keys(mine).length >= MAX_OWN) return "full";
  const km = Math.round(alongMeters(points)[points.length - 1] / 100) / 10;
  const route: OwnRoute = { id, title, km, points: points.map(([a, b]) => [+a.toFixed(6), +b.toFixed(6)]), added: Date.now() };
  await kv.hset(ownKey(user.id), id, JSON.stringify(route));
  return "saved";
}
export const removeOwnRoute = (kv: Kv, user: User, id: string) => kv.hdel(ownKey(user.id), id);

/** puts the PCRs on a public page, or takes the page down */
export async function setShown(kv: Kv, user: User, shown: boolean): Promise<User> {
  const slug = user.slug ?? crypto.randomBytes(8).toString("hex");
  const next = { ...user, slug, shown };
  await saveUser(kv, next);
  if (shown) {
    await kv.set(slugKey(slug), user.id);
    await kv.hset(COMMUNITY, slug, String(Date.now()));
  } else {
    await kv.del(slugKey(slug));
    await kv.hdel(COMMUNITY, slug);
  }
  return next;
}
export async function setRunHidden(kv: Kv, user: User, key: string, hidden: boolean): Promise<boolean> {
  const raw = (await kv.hall(runsKey(user.id)))[key];
  if (!raw) return false;
  await kv.hset(runsKey(user.id), key, JSON.stringify({ ...(JSON.parse(raw) as SavedRun), hidden }));
  return true;
}

/** what a stranger may see: never the email, a reward code or the recording */
export type PublicRun = Pick<SavedRun, "routeId" | "title" | "at" | "runM" | "line"> & { sponsor?: string };
export type PublicProfile = { slug: string; name: string; city?: string; photo: string | null; runs: PublicRun[] };

export async function publicProfile(kv: Kv, slug: string): Promise<PublicProfile | null> {
  if (!/^[0-9a-f]{16}$/.test(slug)) return null;
  const id = await kv.get(slugKey(slug));
  const user = id ? await getUser(kv, id) : null;
  if (!user?.shown || user.slug !== slug) return null;
  const runs = (await listRuns(kv, user.id))
    .filter((r) => !r.hidden)
    .map(({ routeId, title, at, runM, line, reward }) => ({ routeId, title, at, runM, line, sponsor: reward?.sponsor }));
  return { slug, name: user.name, city: user.city, photo: user.hasPhoto ? await getPhoto(kv, user.id) : null, runs };
}
/** the newest public pages that have at least one run on them */
export async function communityProfiles(kv: Kv, max = 24): Promise<PublicProfile[]> {
  const newest = Object.entries(await kv.hall(COMMUNITY))
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, max * 2);
  const all = await Promise.all(newest.map(([slug]) => publicProfile(kv, slug)));
  return all.filter((p) => p !== null).filter((p) => p.runs.length > 0).slice(0, max);
}

export type AddRunResult = { status: "failed" | "run-used" | "full" | "saved" | "already"; check: RunCheck };

/**
 * Checks a run against a gallery route, or one of the person's own drawings,
 * and keeps it. One person per run: a
 * friend's file does not count, and neither does the same file twice.
 */
export async function addRun(kv: Kv, user: User, routeId: string, run: RunPoint[], reward?: SavedRun["reward"], now = Date.now()): Promise<AddRunResult | null> {
  const own = routeId.startsWith("own-") ? (await listOwnRoutes(kv, user.id)).find((r) => r.id === routeId) : undefined;
  const route = own ?? getRun(routeId);
  if (!route) return null;
  const points = "points" in route ? route.points : route.coords;
  const check = checkRun({ points }, run, now);
  if (!check.ok || check.startedAt === null) return { status: "failed", check };
  const mark = runFingerprint(run);
  const field = `${routeId}:${mark}`;
  const mine = await kv.hall(runsKey(user.id));
  const before = mine[field] ? (JSON.parse(mine[field]) as SavedRun) : null;
  if (!before && Object.keys(mine).length >= MAX_RUNS) return { status: "full", check };
  if (!(await kv.setNew(`profile:run:${mark}`, user.id))) {
    const holder = await kv.get(`profile:run:${mark}`);
    // a mark left by a deleted profile holds nobody: people who start over can add their own runs again
    if (holder && holder !== user.id && (await getUser(kv, holder))) return { status: "run-used", check };
    await kv.set(`profile:run:${mark}`, user.id);
  }
  const saved: SavedRun = {
    key: field,
    routeId,
    title: route.title,
    at: check.startedAt,
    runM: Math.round(check.runM),
    seconds: check.seconds,
    reward: reward ?? before?.reward,
    line: own ? thin(points, CARD_POINTS) : undefined,
    hidden: before?.hidden,
  };
  await kv.hset(runsKey(user.id), field, JSON.stringify(saved));
  return { status: before ? "already" : "saved", check };
}
