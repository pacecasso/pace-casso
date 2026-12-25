import { getDrawGalleryRun } from "./drawGallery";
import type { PlannedRoute } from "./runCheck";

/** one place the logo can be run */
export type RewardRoute = {
  /** gallery route the runner follows; its GPX is at /api/curated-gpx/<routeId> */
  routeId: string;
  place: string;
  route: PlannedRoute;
};

export type RewardCampaign = {
  id: string;
  sponsor: string;
  title: string;
  reward: string;
  /** any one of them earns the reward, once per person */
  routes: RewardRoute[];
  /** runs from before this do not count */
  since: string;
  codePrefix: string;
  /** false = the codes are made up and buy nothing yet; the page says so */
  live: boolean;
};

function fromGallery(routeId: string): RewardRoute {
  const run = getDrawGalleryRun(routeId);
  if (!run) throw new Error(`${routeId} is missing from the gallery`);
  return { routeId, place: run.area, route: { points: run.coords } };
}

export const REWARD_CAMPAIGNS: RewardCampaign[] = [
  {
    id: "gas-digital",
    sponsor: "Gas Digital",
    title: "Run GAS",
    reward: "One free month of the Gas Digital network",
    routes: [fromGallery("draw-gas-manhattan"), fromGallery("draw-gas"), fromGallery("draw-gas-digital")],
    since: "2026-12-25T00:00:00-05:00",
    codePrefix: "TEST",
    live: false,
  },
];

/**
 * Made-up rewards for the other logos on /branded (Ralph, Dec 25: "we can make
 * it up for now on all of them - just to see how it looks"). These companies
 * have agreed to nothing, so every place that shows one calls it an example.
 * When a company signs up, give it a campaign above and drop its line here.
 */
const EXAMPLE_REWARDS: Record<string, string> = {
  Apple: "$10 off in the store",
  Nike: "10% off your next pair",
  "McDonald's": "Free fries",
  Strava: "One free month",
  Chanel: "A free fragrance sample",
  Mitsubishi: "A free oil change",
};

export type CardReward = { text: string; status: "live" | "practice" | "example" };

/** what running this logo earns, for its card */
export function cardReward(run: { id: string; brand?: string }): CardReward | undefined {
  const c = REWARD_CAMPAIGNS.find((x) => x.routes.some((r) => r.routeId === run.id));
  if (c) return { text: c.reward, status: c.live ? "live" : "practice" };
  const text = run.brand && EXAMPLE_REWARDS[run.brand];
  return text ? { text, status: "example" } : undefined;
}
