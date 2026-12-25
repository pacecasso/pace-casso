import crypto from "node:crypto";
import { REWARD_CAMPAIGNS } from "./rewardCampaigns";
import type { Kv } from "./kv";
import { checkRun, type RunCheck, type RunPoint } from "./runCheck";

/**
 * Run a sponsor's logo, get a reward (Ralph, Dec 25). The run is checked here
 * on the server, one code per person and one per run.
 *
 * Kept: a fingerprint of the run (its start and finish) and of the email.
 * Neither the track nor the address itself is stored.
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

/** no 0/O or 1/I: people read these out and type them in */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode(prefix: string): string {
  return `${prefix}-${Array.from({ length: 8 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join("")}`;
}

export type ClaimResult = { /** which of the reward's routes the run was closest to */ routeId: string } & (
  | { status: "failed"; check: RunCheck }
  | { status: "too-old"; check: RunCheck }
  | { status: "run-used"; check: RunCheck }
  | { status: "code"; check: RunCheck; code: string; again: boolean }
);

export async function claimReward(
  store: Pick<Kv, "get" | "setNew">,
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

  const person = hash(`person|${email}`);
  const personKey = `rewards:${campaign.id}:person:${person}`;
  const runKey = `rewards:${campaign.id}:run:${runFingerprint(run)}`;
  // the run first: if anything stops halfway, the same person can simply try again
  if (!(await store.setNew(runKey, person)) && (await store.get(runKey)) !== person) return { status: "run-used", routeId, check };
  const code = newCode(campaign.codePrefix);
  if (await store.setNew(personKey, code)) return { status: "code", routeId, check, code, again: false };
  return { status: "code", routeId, check, code: (await store.get(personKey)) ?? code, again: true };
}
