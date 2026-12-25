import { kv } from "../../../../lib/kv";
import { sessionToken, tooMany } from "../../../../lib/profileRequest";
import { addRun, sessionUser } from "../../../../lib/profiles";
import { REWARD_CAMPAIGNS } from "../../../../lib/rewardCampaigns";
import { claimReward, cleanEmail, cleanPoints, MAX_TRIES } from "../../../../lib/rewards";

const no = (error: string, status: number) => Response.json({ error }, { status });

/** { campaign, email, points: [[lat, lng, ms|null], ...] } -> a ClaimResult */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { campaign?: unknown; email?: unknown; points?: unknown } | null;
  if (!body || typeof body.campaign !== "string") return no("That did not reach us in one piece. Try again.", 400);
  const email = cleanEmail(body.email);
  if (!email) return no("That email address does not look right.", 400);
  const points = cleanPoints(body.points);
  if (!points) return no("We could not read a run in that file.", 400);

  const store = kv();
  if (!store) return no("Rewards are switched off right now. Please try again later.", 503);
  try {
    if (await tooMany(store, req, "rewards", MAX_TRIES)) return no("That is a lot of tries. Please wait an hour and try again.", 429);
    const result = await claimReward(store, body.campaign, email, points);
    if (!result) return no("There is no such reward.", 404);
    // signed in: the run and its code go on the profile too. Never at the cost of the code itself
    let onProfile = false;
    if (result.status === "code") {
      try {
        const user = await sessionUser(store, sessionToken(req));
        const c = REWARD_CAMPAIGNS.find((x) => x.id === body.campaign);
        if (user && c) {
          const saved = await addRun(store, user, result.routeId, points, { sponsor: c.sponsor, code: result.code, practice: !c.live });
          onProfile = saved?.status === "saved" || saved?.status === "already";
        }
      } catch (e) {
        console.error("reward run not saved to the profile", e);
      }
    }
    return Response.json({ ...result, onProfile });
  } catch (e) {
    console.error("reward claim failed", e);
    return no("Something went wrong on our side. Your run was not lost: please try again in a minute.", 500);
  }
}
