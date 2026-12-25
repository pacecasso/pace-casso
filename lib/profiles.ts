import crypto from "node:crypto";
import type { Kv } from "./kv";
import { getDrawGalleryRun } from "./drawGallery";
import { runFingerprint } from "./rewards";
import { checkRun, type RunCheck, type RunPoint } from "./runCheck";

/**
 * Profiles (Ralph, Dec 25: "if we want it to be sticky we should have
 * profiles"). A name and the runs that passed the check. No password and no
 * email: a browser stays signed in, and there are two ways back in, a passkey
 * (Face ID, fingerprint or the computer's PIN; lib/passkeys.ts) and a private
 * link, which is also how someone sets up a profile for a friend.
 *
 * Tokens are stored as fingerprints only, so the database cannot sign anyone in.
 */
export type Passkey = { id: string; publicKey: string; counter: number; transports?: string[]; added: number };
export type User = { id: string; name: string; created: number; passkeys: Passkey[]; /** fingerprint of the live private link */ link?: string };
export type SavedRun = {
  routeId: string;
  title: string;
  /** when it was run, ms */
  at: number;
  runM: number;
  seconds: number | null;
  /** set when this run earned a reward */
  reward?: { sponsor: string; code: string; practice: boolean };
};

export const SESSION_DAYS = 180;
export const LINK_DAYS = 7;
const DAY = 86_400;
const MAX_RUNS = 1000;

const hash = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const token = () => crypto.randomBytes(32).toString("base64url");
const userKey = (id: string) => `profile:user:${id}`;
const runsKey = (id: string) => `profile:runs:${id}`;
const sessionKey = (t: string) => `profile:session:${hash(t)}`;
const linkKey = (h: string) => `profile:link:${h}`;

export function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const n = v.replace(/[\p{C}\s]+/gu, " ").trim();
  return n && [...n].length <= 40 ? n : null;
}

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

export async function startSession(kv: Kv, userId: string): Promise<string> {
  const t = token();
  await kv.set(sessionKey(t), userId, SESSION_DAYS * DAY);
  return t;
}
export async function sessionUser(kv: Kv, t: string | null): Promise<User | null> {
  const id = t ? await kv.get(sessionKey(t)) : null;
  return id ? getUser(kv, id) : null;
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
  const id = await kv.get(linkKey(hash(t)));
  return id ? getUser(kv, id) : null;
}

export const passkeyKey = (credentialId: string) => `profile:passkey:${hash(credentialId)}`;

/** everything about the person goes; a bare "this run was used" mark stays */
export async function deleteUser(kv: Kv, user: User): Promise<void> {
  for (const p of user.passkeys) await kv.del(passkeyKey(p.id));
  if (user.link) await kv.del(linkKey(user.link));
  await kv.del(runsKey(user.id));
  await kv.del(userKey(user.id));
}

export async function listRuns(kv: Kv, userId: string): Promise<SavedRun[]> {
  return Object.values(await kv.hall(runsKey(userId)))
    .map((r) => JSON.parse(r) as SavedRun)
    .sort((a, b) => b.at - a.at);
}

export type AddRunResult = { status: "failed" | "run-used" | "full" | "saved" | "already"; check: RunCheck };

/**
 * Checks a run against a gallery route and keeps it. One person per run: a
 * friend's file does not count, and neither does the same file twice.
 */
export async function addRun(kv: Kv, user: User, routeId: string, run: RunPoint[], reward?: SavedRun["reward"], now = Date.now()): Promise<AddRunResult | null> {
  const route = getDrawGalleryRun(routeId);
  if (!route) return null;
  const check = checkRun({ points: route.coords }, run, now);
  if (!check.ok || check.startedAt === null) return { status: "failed", check };
  const mark = runFingerprint(run);
  const field = `${routeId}:${mark}`;
  const mine = await kv.hall(runsKey(user.id));
  const before = mine[field] ? (JSON.parse(mine[field]) as SavedRun) : null;
  if (!before && Object.keys(mine).length >= MAX_RUNS) return { status: "full", check };
  if (!(await kv.setNew(`profile:run:${mark}`, user.id)) && (await kv.get(`profile:run:${mark}`)) !== user.id) return { status: "run-used", check };
  const saved: SavedRun = { routeId, title: route.title, at: check.startedAt, runM: Math.round(check.runM), seconds: check.seconds, reward: reward ?? before?.reward };
  await kv.hset(runsKey(user.id), field, JSON.stringify(saved));
  return { status: before ? "already" : "saved", check };
}
