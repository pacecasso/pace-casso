import MarketingNav from "../../components/MarketingNav";
import SiteFooter from "../../components/SiteFooter";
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
      <main className="min-h-[70dvh] bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-3xl">
          <h1 className="font-pace-heading text-3xl uppercase tracking-wide text-pace-blue sm:text-4xl">Rewards</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed">
            Ran a logo? Drop your run here. Need one to run? See{" "}
            <Link href="/branded" className="text-pace-blue underline underline-offset-2">
              Branded
            </Link>
            .
          </p>
          {cards.map((c) => (
            <RewardCard key={c.id} card={c} />
          ))}
          <details className="mt-6 rounded-xl border border-pace-line bg-pace-white p-4 text-sm leading-relaxed">
            <summary className="cursor-pointer font-semibold">Where&apos;s my run file?</summary>
            <ul className="ml-4 mt-3 list-disc space-y-2">
              <li>
                <strong>Strava:</strong>{" "}open the run on strava.com (not the app), hit <strong>…</strong>{" "}and pick{" "}
                <strong>Export GPX</strong>.
              </li>
              <li>
                <strong>Garmin:</strong>{" "}open the run on connect.garmin.com, hit the gear and pick <strong>Export to GPX</strong>.
              </li>
              <li>
                <strong>Other apps:</strong>{" "}look for Export, then GPX or TCX.
              </li>
            </ul>
          </details>
          <p className="mt-4 text-sm text-pace-muted">
            Ran something else? Add it to{" "}
            <Link href="/profile" className="text-pace-blue underline underline-offset-2">
              your profile
            </Link>
            .
          </p>
          <p className="mt-10 border-t border-pace-line pt-6 text-sm text-pace-muted">
            Want people running your logo? Email{" "}
            <a href="mailto:hello@pacecasso.com" className="text-pace-blue underline underline-offset-2">
              hello@pacecasso.com
            </a>
            .
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
