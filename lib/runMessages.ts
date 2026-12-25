import type { RunCheck, RunProblem } from "./runCheck";
import { formatDistance } from "./distance";

/** why a run did not pass, in plain words */
export function runProblemText(p: RunProblem, c: RunCheck, laps?: number): string {
  switch (p) {
    case "no-times":
      return "This file has no times in it (or many are missing), so it looks like a planned route. Export the run itself from your running app.";
    case "bad-times":
      return "The times in this file do not make sense (they run backwards, stand still or are in the future).";
    case "too-fast":
      return `One stretch of 400 m took ${Math.round(c.best400s ?? 0)} seconds, which is faster than anyone runs a logo. If part of the recording was by car, bike or train, cut that part off in your running app and send it in again.`;
    case "too-perfect":
      return "The line sits exactly on our route. A real recording always wanders by a few metres.";
    case "not-near":
      return "This run did not go near the route.";
    case "missed": {
      const got = laps ? `${(c.covered * laps).toFixed(1)} of ${laps} laps` : `${Math.floor(c.covered * 100)}% of the route`;
      return `We matched ${got}. The longest stretch missing is ${Math.round(c.longestMissM / 10) * 10} m.`;
    }
  }
}

export const kmAndMiles = (m: number) => formatDistance(m / 1000, "km");

export function runClock(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m ${Math.round(s % 60)}s`;
}
