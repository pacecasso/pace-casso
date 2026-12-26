"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import MarketingNav from "../../components/MarketingNav";
import SiteFooter from "../../components/SiteFooter";
import { checkRun, parseRun, type RunCheck } from "../../lib/runCheck";
import { kmAndMiles, runClock, runProblemText } from "../../lib/runMessages";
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
        throw new Error("No run in that file. We need a GPX or TCX. On Strava, pick Export GPX, not Export Original.");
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
      <main className="min-h-[70dvh] bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-2xl">
          <h1 className="font-pace-heading text-2xl uppercase tracking-wide text-pace-blue sm:text-3xl">Run check test</h1>
          <p className="mt-2 text-sm leading-relaxed">
            Run <strong>4 laps around Tompkins Square Park</strong>, on the sidewalk around the outside: Avenue A, East
            10th, Avenue B, East 7th. 3.4 km (2.1 miles). Any corner, either way.
          </p>
          <ol className="ml-4 mt-4 list-decimal space-y-1 text-sm leading-relaxed">
            <li>Record it in Strava, or anything that exports GPX.</li>
            <li>
              Open it on strava.com (not the app), hit <strong>…</strong>{" "}and pick{" "}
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
            <p className="mt-2 text-xs text-pace-muted">Checked on your device. We never see it.</p>
          </div>

          <div role="status" aria-live="polite">
            {error ? <p className="mt-6 rounded-xl border border-pace-line bg-pace-white p-4 text-sm">{error}</p> : null}
            {c && result ? (
              <section className={`mt-6 rounded-xl border-2 bg-pace-white p-4 ${c.ok ? "border-green-600" : "border-red-600"}`}>
                <h2 className="font-pace-heading text-xl uppercase tracking-wide">{c.ok ? "Yes, you ran it" : "No, not this time"}</h2>
                {c.problems.map((p) => (
                  <p key={p} className="mt-2 text-sm leading-relaxed">
                    {runProblemText(p, c, RUN_TEST_ROUTE.laps)}
                  </p>
                ))}
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-pace-muted">Route matched</dt>
                  <dd>{Math.floor(c.covered * 100)}%</dd>
                  <dt className="text-pace-muted">Whole recording</dt>
                  <dd>
                    {kmAndMiles(c.runM)}
                    {c.seconds !== null && c.seconds > 0 ? ` in ${runClock(c.seconds)}` : ""}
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
      <SiteFooter />
    </>
  );
}
