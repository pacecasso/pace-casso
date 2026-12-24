"use client";

import { useEffect, useState } from "react";
import { waitClock, waitProgress } from "../lib/waitProgress";

/**
 * A moving progress bar for a wait on the helper (Ralph, Dec 24: a still
 * line of text gave "no idea that anything is happening"). The helper
 * cannot say how far along it is, so the bar is filled from the time spent
 * (lib/waitProgress); while the job is only in line the bar sweeps instead.
 */
export default function WaitBar({
  since,
  expectSec,
  steps,
  waiting = false,
}: {
  /** when the job started, ms */
  since: number;
  /** how long it usually takes */
  expectSec: number;
  /** what is happening, in order; one is shown at a time */
  steps: string[];
  /** in line, not started: no fill, a sweeping bar */
  waiting?: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);
  const elapsed = Math.max(0, (now - since) / 1000);
  const p = waitProgress(elapsed, expectSec, steps.length);
  const label = waiting
    ? "Waiting for the next free slot"
    : p.slow
      ? "Taking longer than usual - still working"
      : steps[p.step];
  return (
    <div className="mt-3">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={waiting ? undefined : p.pct}
        className="relative h-3 w-full overflow-hidden rounded-full bg-pace-line"
      >
        {waiting ? (
          <div className="pace-progress-indeterminate absolute inset-y-0 left-0 w-1/3 rounded-full bg-pace-blue" />
        ) : (
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-pace-blue transition-[width] duration-500 ease-linear"
            style={{ width: `${Math.max(3, p.pct)}%` }}
          />
        )}
      </div>
      <p className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-pace-muted">
        <span>{label}…</span>
        <span className="tabular-nums">
          {waiting ? "" : `${p.pct}% · `}
          {waitClock(elapsed)}
        </span>
      </p>
    </div>
  );
}
