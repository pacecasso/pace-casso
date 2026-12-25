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
    routes: [fromGallery("draw-gas-manhattan"), fromGallery("draw-gas")],
    since: "2026-12-25T00:00:00-05:00",
    codePrefix: "TEST",
    live: false,
  },
];
