import crypto from "node:crypto";
import { claimReward, cleanEmail, cleanPoints, MAX_TRIES, rewardStore } from "../../../../lib/rewards";

const no = (error: string, status: number) => Response.json({ error }, { status });

/** { campaign, email, points: [[lat, lng, ms|null], ...] } -> a ClaimResult */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { campaign?: unknown; email?: unknown; points?: unknown } | null;
  if (!body || typeof body.campaign !== "string") return no("That did not reach us in one piece. Try again.", 400);
  const email = cleanEmail(body.email);
  if (!email) return no("That email address does not look right.", 400);
  const points = cleanPoints(body.points);
  if (!points) return no("We could not read a run in that file.", 400);

  const store = rewardStore();
  if (!store) return no("Rewards are switched off right now. Please try again later.", 503);
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "none";
    const tries = await store.hit(`rewards:tries:${crypto.createHash("sha256").update(ip).digest("hex").slice(0, 24)}`);
    if (tries > MAX_TRIES) return no("That is a lot of tries. Please wait an hour and try again.", 429);
    const result = await claimReward(store, body.campaign, email, points);
    return result ? Response.json(result) : no("There is no such reward.", 404);
  } catch (e) {
    console.error("reward claim failed", e);
    return no("Something went wrong on our side. Your run was not lost: please try again in a minute.", 500);
  }
}
