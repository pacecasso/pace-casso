import { CURATED_MANHATTAN_RUNS, type CuratedRun } from "./curatedManhattanRuns";
import { DRAW_GALLERY_RUNS } from "./drawGallery";
import { REVERIFIED_CATALOG_IDS, VERIFIED_ROUTE_BANK_GALLERY_RUNS } from "./verifiedRouteBankGallery";

/** every route shown on Gallery and Branded: any of them can go on a profile */
export const CLASSIC_RUNS: CuratedRun[] = [
  ...CURATED_MANHATTAN_RUNS.filter((r) => (REVERIFIED_CATALOG_IDS as readonly string[]).includes(r.id)),
  ...VERIFIED_ROUTE_BANK_GALLERY_RUNS,
];
export const ALL_RUNS: CuratedRun[] = [...DRAW_GALLERY_RUNS, ...CLASSIC_RUNS];

export const getRun = (id: string): CuratedRun | undefined => ALL_RUNS.find((r) => r.id === id);
