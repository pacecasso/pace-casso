/**
 * Progress for a wait the worker cannot measure (the line drawing, the
 * street fit): the helper reports only queued / running / done, so the bar
 * is filled from the time spent against how long the job usually takes.
 * It moves fast at first, slows as it nears the end and never reaches 100
 * until the job itself says done, so it cannot claim to be finished early.
 */

/** the fullest the bar gets while the job is still running */
export const WAIT_CAP_PCT = 96;

export type WaitProgress = {
  /** 0..WAIT_CAP_PCT, whole number */
  pct: number;
  /** which of `steps` labels to show, 0-based */
  step: number;
  /** well past the usual time: say so instead of pretending */
  slow: boolean;
};

/**
 * @param elapsedSec time since the job started
 * @param expectSec the usual time for this job; the bar is about 80% full then
 * @param steps how many step labels the caller has
 */
export function waitProgress(elapsedSec: number, expectSec: number, steps: number): WaitProgress {
  const t = Number.isFinite(elapsedSec) && elapsedSec > 0 ? elapsedSec : 0;
  const expect = Number.isFinite(expectSec) && expectSec > 0 ? expectSec : 60;
  const n = Math.max(1, Math.floor(steps));
  const pct = Math.min(WAIT_CAP_PCT, Math.round(100 * (1 - Math.exp((-1.6 * t) / expect))));
  return {
    pct,
    step: Math.min(n - 1, Math.floor((pct / 100) * n)),
    slow: t > 2 * expect,
  };
}

/** "8 s", "1 min 5 s" */
export function waitClock(elapsedSec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(elapsedSec) ? elapsedSec : 0));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}
