import crypto from "node:crypto";
import { REWARD_CAMPAIGNS } from "./rewardCampaigns";
import type { Kv } from "./kv";
import { checkRun, type RunCheck, type RunPoint } from "./runCheck";

/**
 * Run a sponsor's logo, get a reward (Ralph, Dec 25). The run is checked here
 * on the server, one code per person and one per run.
 *
 * Kept: scrambled fingerprints of the run (its start and finish, and some of
 * its points on the route) and of the email. Neither the track nor the address
 * itself is stored.
 */

/** a long run is about 20,000 points at one a second */
export const MAX_POINTS = 40_000;
/** checks an address may ask for in an hour */
export const MAX_TRIES = 30;

const hash = (s: string) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 40);

export function cleanEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

/** me+anything@ and, at Gmail, m.e@ all reach the same person */
export function mailbox(email: string): string {
  const at = email.lastIndexOf("@");
  const host = email.slice(at + 1).replace(/^googlemail\.com$/, "gmail.com");
  const name = email.slice(0, at).replace(/(?!^)\+.*$/, "");
  return `${host === "gmail.com" ? name.replaceAll(".", "") : name}@${host}`;
}

/** [[lat, lng, ms|null], ...] as the page sends it -> points, or null when it is anything else */
export function cleanPoints(v: unknown): RunPoint[] | null {
  if (!Array.isArray(v) || v.length < 2 || v.length > MAX_POINTS) return null;
  const out: RunPoint[] = [];
  for (const p of v) {
    if (!Array.isArray(p)) return null;
    const [lat, lng, t] = p as unknown[];
    if (typeof lat !== "number" || typeof lng !== "number" || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return null;
    if (t !== null && (typeof t !== "number" || !Number.isFinite(t))) return null;
    out.push({ lat, lng, t });
  }
  return out;
}

/** the same run exported twice, or from two apps' copies of one file, gives the same fingerprint */
export function runFingerprint(run: RunPoint[]): string {
  const a = run[0];
  const b = run[run.length - 1];
  const s = (t: number | null) => Math.round((t ?? 0) / 1000);
  return hash(`run|${s(a.t)}|${s(b.t)}|${a.lat.toFixed(3)}|${a.lng.toFixed(3)}`);
}

/** marks kept of each kind, and how many two recordings must share to be one and the same */
const MARKS = 40;
export const SAME_RUN = 8;
const ON_ROUTE_M = 40;

/**
 * Marks that a changed copy of a recording still has. The start-and-finish
 * fingerprint above is new as soon as someone cuts a minute off, so one run
 * could earn several codes. These come from the recorded points themselves:
 * the 40 whose scrambled value is lowest, so a copy with an end cut off or
 * most of its points removed picks largely the same ones. Two kinds: the exact
 * spot, which still matches when the times were moved, and the rounder spot
 * with its second, which still matches when the positions were rounded. Two
 * people's GPS on the same streets, even side by side, share next to none.
 * Points off the route are left out: they could give away where someone lives.
 */
export function runMarks(run: RunPoint[], route: [number, number][]): string[] {
  const kx = 111320 * Math.cos((route[0][0] * Math.PI) / 180);
  const line = route.map(([a, b]) => [(b - route[0][1]) * kx, (a - route[0][0]) * 110540]);
  const near = (p: RunPoint) => {
    const [x, y] = [(p.lng - route[0][1]) * kx, (p.lat - route[0][0]) * 110540];
    return line.some(([ax, ay], i) => {
      if (!i) return false;
      const [dx, dy] = [line[i - 1][0] - ax, line[i - 1][1] - ay];
      const l = dx * dx + dy * dy;
      const k = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
      return Math.hypot(x - ax - k * dx, y - ay - k * dy) <= ON_ROUTE_M;
    });
  };
  const on = run.filter(near);
  const lowest = (all: string[]) => [...new Set(all.map((s) => hash(s).slice(0, 16)))].sort().slice(0, MARKS);
  return [
    ...lowest(on.map((p) => `spot|${p.lat.toFixed(6)}|${p.lng.toFixed(6)}`)),
    ...lowest(on.map((p) => `time|${Math.floor((p.t ?? 0) / 1000)}|${p.lat.toFixed(5)}|${p.lng.toFixed(5)}`)),
  ];
}

/** no 0/O or 1/I: people read these out and type them in */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode(prefix: string): string {
  return `${prefix}-${Array.from({ length: 8 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join("")}`;
}

export type ClaimResult = { /** which of the reward's routes the run was closest to */ routeId: string } & (
  | { status: "failed"; check: RunCheck }
  | { status: "too-old"; check: RunCheck }
  | { status: "run-used"; check: RunCheck }
  /** this person has their reward; the code is shown again only for the run that earned it */
  | { status: "have-one"; check: RunCheck }
  | { status: "code"; check: RunCheck; code: string; again: boolean }
);

export async function claimReward(
  store: Pick<Kv, "get" | "setNew" | "takeMarks">,
  campaignId: string,
  email: string,
  run: RunPoint[],
  now = Date.now(),
): Promise<ClaimResult | null> {
  const campaign = REWARD_CAMPAIGNS.find((c) => c.id === campaignId);
  if (!campaign) return null;
  const { routeId, check } = campaign.routes
    .map((r) => ({ routeId: r.routeId, check: checkRun(r.route, run, now) }))
    .reduce((a, b) => (b.check.ok === a.check.ok ? b.check.covered > a.check.covered : b.check.ok) ? b : a);
  if (!check.ok) return { status: "failed", routeId, check };
  if (check.startedAt === null || check.startedAt < Date.parse(campaign.since)) return { status: "too-old", routeId, check };

  const person = hash(`person|${mailbox(email)}`);
  const personKey = `rewards:${campaign.id}:person:${person}`;
  const runKey = `rewards:${campaign.id}:run:${runFingerprint(run)}`;
  const holder = await store.get(runKey);
  if (holder !== null && holder !== person) return { status: "run-used", routeId, check };
  // anyone can type someone else's email, so a different run never shows their code
  if (holder === null && (await store.get(personKey)) !== null) return { status: "have-one", routeId, check };
  // the run first: if anything stops halfway, the same person can simply try again
  const route = campaign.routes.find((r) => r.routeId === routeId)!.route.points;
  const marks = runMarks(run, route).map((m) => `rewards:${campaign.id}:mark:${m}`);
  if ((await store.takeMarks(marks, person, SAME_RUN)) !== null) return { status: "run-used", routeId, check };
  if (!(await store.setNew(runKey, person)) && (await store.get(runKey)) !== person) return { status: "run-used", routeId, check };
  const code = newCode(campaign.codePrefix);
  if (await store.setNew(personKey, code)) return { status: "code", routeId, check, code, again: false };
  return { status: "code", routeId, check, code: (await store.get(personKey)) ?? code, again: true };
}
