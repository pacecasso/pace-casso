import MarketingNav from "../../components/MarketingNav";
import RewardCard, { type RewardCardData } from "../../components/RewardCard";
import Link from "next/link";
import { getRun } from "../../lib/allRuns";
import { REWARD_CAMPAIGNS } from "../../lib/rewardCampaigns";
import { alongMeters } from "../../lib/turnCues";

export default function RewardsPage() {
  const cards: RewardCardData[] = REWARD_CAMPAIGNS.map(({ id, sponsor, reward, routes, live }) => ({
    id,
    sponsor,
    reward,
    live,
    routes: routes.map(({ routeId, place, route }) => ({
      routeId,
      title: getRun(routeId)?.title ?? place,
      place,
      points: route.points,
      routeM: alongMeters(route.points)[route.points.length - 1],
    })),
  }));
  return (
    <>
      <MarketingNav />
      <main className="min-h-screen bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-3xl">
          <h1 className="font-pace-heading text-3xl uppercase tracking-wide text-pace-blue sm:text-4xl">Rewards</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed">
            Ran a brand&apos;s logo? Upload your run here. We check it and give you the reward. Still need a route? Get one on{" "}
            <Link href="/branded" className="text-pace-blue underline underline-offset-2">
              Branded
            </Link>
            .
          </p>
          {cards.map((c) => (
            <RewardCard key={c.id} card={c} />
          ))}
          <details className="mt-6 rounded-xl border border-pace-line bg-pace-white p-4 text-sm leading-relaxed">
            <summary className="cursor-pointer font-semibold">How do I get my run as a file?</summary>
            <ul className="ml-4 mt-3 list-disc space-y-2">
              <li>
                <strong>Strava:</strong> on strava.com (the website, not the app) open the run, press the <strong>…</strong> menu and choose{" "}
                <strong>Export GPX</strong>.
              </li>
              <li>
                <strong>Garmin:</strong> on connect.garmin.com open the run, press the gear at the top right and choose <strong>Export to GPX</strong>.
              </li>
              <li>
                <strong>Other apps:</strong> look for Export or Share and choose GPX or TCX.
              </li>
            </ul>
          </details>
          <p className="mt-4 text-sm text-pace-muted">
            Ran something from the gallery, or your own drawing? Add it on{" "}
            <Link href="/profile" className="text-pace-blue underline underline-offset-2">
              your profile
            </Link>
            .
          </p>
          <p className="mt-10 border-t border-pace-line pt-6 text-sm text-pace-muted">
            Want people to run your logo? Email{" "}
            <a href="mailto:hello@pacecasso.com" className="text-pace-blue underline underline-offset-2">
              hello@pacecasso.com
            </a>
            .
          </p>
        </div>
      </main>
    </>
  );
}
