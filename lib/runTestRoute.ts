import type { PlannedRoute } from "./runCheck";

/**
 * The first run-check test: four laps of the sidewalk around Tompkins Square
 * Park (Avenue A, E 10th St, Avenue B, E 7th St), 3.4 km. The corners are
 * from the walk graph; the first is repeated to close the loop.
 */
export const RUN_TEST_ROUTE: PlannedRoute = {
  laps: 4,
  points: [
    [40.72775, -73.98216],
    [40.72687, -73.98001],
    [40.72513, -73.98127],
    [40.72601, -73.98343],
    [40.72775, -73.98216],
  ],
};
