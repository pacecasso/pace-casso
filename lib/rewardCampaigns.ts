import { getDrawGalleryRun } from "./drawGallery";
import type { PlannedRoute } from "./runCheck";

export type RewardCampaign = {
  id: string;
  sponsor: string;
  title: string;
  place: string;
  reward: string;
  /** gallery route the runner follows; its GPX is at /api/curated-gpx/<routeId> */
  routeId: string;
  route: PlannedRoute;
  /** runs from before this do not count */
  since: string;
  codePrefix: string;
  /** false = the codes are made up and buy nothing yet; the page says so */
  live: boolean;
};

const GAS = getDrawGalleryRun("draw-gas");
if (!GAS) throw new Error("the GAS route is missing from the gallery");

export const REWARD_CAMPAIGNS: RewardCampaign[] = [
  {
    id: "gas-digital",
    sponsor: "Gas Digital",
    title: "Run GAS",
    place: GAS.area,
    reward: "One free month of the Gas Digital network",
    routeId: GAS.id,
    route: { points: GAS.coords },
    since: "2026-12-25T00:00:00-05:00",
    codePrefix: "TEST",
    live: false,
  },
];
