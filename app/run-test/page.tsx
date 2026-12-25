"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import MarketingNav from "../../components/MarketingNav";
import { checkRun, parseRun, type RunCheck, type RunProblem } from "../../lib/runCheck";
import { RUN_TEST_ROUTE } from "../../lib/runTestRoute";
import type { LatLng } from "../../lib/turnCues";

const Step5PreviewMap = dynamic(() => import("../../components/Step5PreviewMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-xl bg-pace-line" />,
});

const NO_RUN: LatLng[] = [];
/** a day-long recording is a few MB */
const MAX_BYTES = 30_000_000;

type Result = { file: string; line: LatLng[]; check: RunCheck };

const km = (m: number) => `${(m / 1000).toFixed(1)} km (${(m / 1609.34).toFixed(1)} mi)`;
function clock(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m ${Math.round(s % 60)}s`;
}

function why(p: RunProblem, c: RunCheck): string {
  switch (p) {
    case "no-times":
      return "This file has no times in it, so it is a planned route, not a recorded run. Export the run itself from your running app.";
    case "bad-times":
      return "The times in this file do not make sense (they run backwards, stand still or are in the future).";
    case "too-fast":
      return `The fastest 400 m took ${Math.round(c.best400s ?? 0)} seconds. That is a bike or a car, not a run.`;
    case "too-perfect":
      return "The line sits exactly on our route. A real recording always wanders by a few metres.";
    case "not-near":
      return "This run did not go near the park.";
    case "missed": {
      const laps = c.covered * (RUN_TEST_ROUTE.laps ?? 1);
      return `We matched ${laps.toFixed(1)} of ${RUN_TEST_ROUTE.laps} laps. The longest stretch missing is ${Math.round(c.longestMissM / 10) * 10} m.`;
    }
  }
}

export default function RunTestPage() {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function read(file: File) {
    setResult(null);
    setError(null);
    setBusy(true);
    try {
      if (file.size > MAX_BYTES) throw new Error("That file is too big to be a run.");
      const run = parseRun(await file.text());
      if (run.length < 2)
        throw new Error("We could not find a run in that file. It should be a GPX or TCX file; in Strava use Export GPX, not Export Original.");
      // let "Checking" show before the work starts
      await new Promise((r) => setTimeout(r, 30));
      setResult({ file: file.name, line: run.map((p) => [p.lat, p.lng]), check: checkRun(RUN_TEST_ROUTE, run) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "We could not read that file.");
    } finally {
      setBusy(false);
    }
  }

  const c = result?.check;
  return (
    <>
      <MarketingNav />
      <main className="min-h-screen bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-2xl">
          <h1 className="font-pace-heading text-2xl uppercase tracking-wide text-pace-blue sm:text-3xl">Run check test</h1>
          <p className="mt-2 text-sm leading-relaxed">
            Run <strong>4 laps around Tompkins Square Park</strong>, on the sidewalk around the outside: Avenue A, East
            10th, Avenue B, East 7th. That is 3.4 km (2.1 miles). Start at any corner and go either way round.
          </p>
          <ol className="ml-4 mt-4 list-decimal space-y-1 text-sm leading-relaxed">
            <li>Record the run in Strava, or any app that can export a GPX file.</li>
            <li>
              On strava.com (the website, not the app) open the run, press the <strong>…</strong> menu and choose{" "}
              <strong>Export GPX</strong>.
            </li>
            <li>Choose that file here.</li>
          </ol>

          <div className="mt-6">
            <label htmlFor="run-file" className="pace-btn-primary inline-block cursor-pointer px-6 py-3 text-sm">
              {busy ? "Checking..." : result ? "Check another run" : "Choose your run"}
            </label>
            {/* no accept list: phones grey out .gpx files they do not know */}
            <input
              id="run-file"
              type="file"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void read(f);
              }}
            />
            <p className="mt-2 text-xs text-pace-muted">The file is checked on your own device. It is not sent to us or saved.</p>
          </div>

          <div role="status" aria-live="polite">
            {error ? <p className="mt-6 rounded-xl border border-pace-line bg-pace-white p-4 text-sm">{error}</p> : null}
            {c && result ? (
              <section className={`mt-6 rounded-xl border-2 bg-pace-white p-4 ${c.ok ? "border-green-600" : "border-red-600"}`}>
                <h2 className="font-pace-heading text-xl uppercase tracking-wide">{c.ok ? "Yes, you ran it" : "No, not this time"}</h2>
                {c.problems.map((p) => (
                  <p key={p} className="mt-2 text-sm leading-relaxed">
                    {why(p, c)}
                  </p>
                ))}
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-pace-muted">Route matched</dt>
                  <dd>{Math.floor(c.covered * 100)}%</dd>
                  <dt className="text-pace-muted">Whole recording</dt>
                  <dd>
                    {km(c.runM)}
                    {c.seconds !== null && c.seconds > 0 ? ` in ${clock(c.seconds)}` : ""}
                  </dd>
                  {c.startedAt !== null ? (
                    <>
                      <dt className="text-pace-muted">Started</dt>
                      <dd>{new Date(c.startedAt).toLocaleString()}</dd>
                    </>
                  ) : null}
                  <dt className="text-pace-muted">File</dt>
                  <dd className="break-all">{result.file}</dd>
                </dl>
              </section>
            ) : null}
          </div>

          <div className="mt-6 h-[420px]">
            <Step5PreviewMap
              key={result ? `${result.file}-${result.line.length}` : "route"}
              routeLine={result ? result.line : NO_RUN}
              originalArt={RUN_TEST_ROUTE.points}
              showOriginalArt
              pageScroll
              slim
            />
          </div>
          <p className="mt-2 text-xs text-pace-muted">Green dashes: the route. Red: your run.</p>
        </div>
      </main>
    </>
  );
}
