import MarketingNav from "../../components/MarketingNav";
import RewardCard, { type RewardCardData } from "../../components/RewardCard";
import { REWARD_CAMPAIGNS } from "../../lib/rewardCampaigns";
import { alongMeters } from "../../lib/turnCues";

export default function RewardsPage() {
  const cards: RewardCardData[] = REWARD_CAMPAIGNS.map(({ id, sponsor, title, reward, routes, live }) => ({
    id,
    sponsor,
    title,
    reward,
    live,
    routes: routes.map(({ routeId, place, route }) => ({
      routeId,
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
            Run a brand&apos;s logo through the streets, send in your recorded run, and get a reward.
          </p>
          {cards.map((c) => (
            <RewardCard key={c.id} card={c} />
          ))}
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
