import { parseRun, type RunPoint } from "./runCheck";

/** the server takes at most this many points (lib/rewards.ts MAX_POINTS) */
const MAX_POINTS = 40_000;
const MAX_BYTES = 30_000_000;

/** the run in a file someone picked, or an error in plain words */
export async function readRunFile(file: File): Promise<RunPoint[]> {
  if (file.size > MAX_BYTES) throw new Error("That file is too big to be a run.");
  const run = parseRun(await file.text());
  if (run.length < 2)
    throw new Error("No run in that file. We need a GPX or TCX. On Strava, pick Export GPX, not Export Original.");
  if (run.length > MAX_POINTS) throw new Error("That recording is too long. Export just this run.");
  return run;
}

export const packRun = (run: RunPoint[]) => run.map((p) => [+p.lat.toFixed(6), +p.lng.toFixed(6), p.t]);
