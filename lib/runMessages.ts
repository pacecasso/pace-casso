import type { RunCheck, RunProblem } from "./runCheck";
import { formatDistance } from "./distance";

/** why a run did not pass, in plain words */
export function runProblemText(p: RunProblem, c: RunCheck, laps?: number): string {
  switch (p) {
    case "no-times":
      return "There are no times in this file, so it looks like a planned route. Export the run itself.";
    case "bad-times":
      return "The times in this file don't add up.";
    case "too-fast":
      return `One stretch of 400 m took ${Math.round(c.best400s ?? 0)} seconds. Car? Bike? Train? Trim that part off in your running app and try again.`;
    case "too-perfect":
      return "This matches our route a bit too perfectly. Send the real recording.";
    case "not-near":
      return "This run didn't go near the route.";
    case "missed": {
      const got = laps ? `${(c.covered * laps).toFixed(1)} of ${laps} laps` : `${Math.floor(c.covered * 100)}% of the route`;
      return `We matched ${got}. Longest bit you missed: ${Math.round(c.longestMissM / 10) * 10} m.`;
    }
  }
}

export const kmAndMiles = (m: number) => formatDistance(m / 1000, "km");

export function runClock(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m ${Math.round(s % 60)}s`;
}
