"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef, useState } from "react";
import type { ClaimResult } from "../lib/rewards";
import { packRun, readRunFile } from "../lib/runFile";
import { kmAndMiles, runClock, runProblemText } from "../lib/runMessages";
import type { LatLng } from "../lib/turnCues";

const Step5PreviewMap = dynamic(() => import("./Step5PreviewMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-xl bg-pace-line" />,
});

export type RewardCardData = {
  id: string;
  sponsor: string;
  title: string;
  reward: string;
  live: boolean;
  routes: { routeId: string; place: string; points: LatLng[]; routeM: number }[];
};

const NONE: LatLng[] = [];
/** onProfile: the run was also saved to the signed-in person's profile */
type Answer = ClaimResult & { onProfile?: boolean };

export default function RewardCard({ card }: { card: RewardCardData }) {
  const [routeId, setRouteId] = useState(card.routes[0].routeId);
  const [email, setEmail] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Answer | null>(null);
  const [line, setLine] = useState<LatLng[] | null>(null);
  const answer = useRef<HTMLDivElement>(null);

  async function send() {
    setError(null);
    setResult(null);
    setLine(null);
    if (!file) return setError("Choose your run file first.");
    setBusy(true);
    try {
      const run = await readRunFile(file);
      const res = await fetch("/api/rewards/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaign: card.id, email, points: packRun(run) }),
      }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as (Answer & { error?: string }) | null;
      if (!res?.ok || !body) throw new Error(body?.error ?? "We could not reach the site. Check your connection and try again.");
      setLine(run.map((p) => [p.lat, p.lng]));
      setResult(body);
      setRouteId(body.routeId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "We could not read that file.");
    } finally {
      setBusy(false);
      requestAnimationFrame(() => answer.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    }
  }

  const route = card.routes.find((r) => r.routeId === routeId) ?? card.routes[0];
  const won = result?.status === "code";
  return (
    <section className="mt-8 rounded-xl border border-pace-line bg-pace-white p-4 shadow-sm sm:p-6" aria-labelledby={`${card.id}-title`}>
      <p className="font-bebas text-sm tracking-[0.14em] text-pace-muted">{card.sponsor}</p>
      <h2 id={`${card.id}-title`} className="font-pace-heading text-2xl uppercase tracking-wide">
        {card.title}
      </h2>
      <p className="mt-1 text-sm">
        {card.routes.length > 1 ? `${card.routes.length} places to run it. Pick one.` : `${route.place} · ${kmAndMiles(route.routeM)}`}
      </p>
      <p className="mt-3 text-lg font-semibold text-pace-blue">{card.reward}</p>
      {card.live ? null : (
        <p className="mt-2 rounded border-l-2 border-pace-yellow bg-pace-warm px-3 py-2 text-sm">
          <strong>We are testing this.</strong> You will get a practice code. It cannot be used for anything yet.
        </p>
      )}

      {card.routes.length > 1 ? (
        <fieldset className="mt-4 grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">Where to run it</legend>
          {card.routes.map((r) => (
            <label
              key={r.routeId}
              className={`flex cursor-pointer items-start gap-3 rounded border-2 px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-pace-yellow ${r === route ? "border-pace-blue" : "border-pace-line"}`}
            >
              <input
                type="radio"
                name={`${card.id}-place`}
                checked={r === route}
                onChange={() => {
                  setRouteId(r.routeId);
                  setLine(null);
                  setResult(null);
                }}
                className="mt-1 accent-pace-blue"
              />
              <span>
                <strong className="block">{r.place}</strong>
                {kmAndMiles(r.routeM)}
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}

      <div className="mt-4 h-[380px]">
        <Step5PreviewMap
          key={`${route.routeId}-${line ? "run" : "route"}`}
          routeLine={line ?? route.points}
          originalArt={line ? route.points : NONE}
          showOriginalArt={Boolean(line)}
          showEndpoints={!line}
          pageScroll
          slim
        />
      </div>
      <p className="mt-2 text-xs text-pace-muted">
        {line ? "Green dashes: the route. Red: your run." : "Green dot: start. Black dot: finish. You can run it in either direction."}
      </p>

      <ol className="mt-6 ml-4 list-decimal space-y-4 text-sm leading-relaxed">
        <li>
          <strong>Get the route</strong> and load it into your running app or watch.
          <br />
          <a href={`/api/curated-gpx/${route.routeId}`} download className="pace-btn-ghost pace-btn-ghost--sm mt-2 inline-block">
            Download the route
          </a>
        </li>
        <li>
          <strong>Run it</strong> with your app recording. Every street counts. Getting there and home does not matter.
        </li>
        <li>
          <strong>Save your run as a file.</strong> On strava.com (the website, not the app) open the run, press the{" "}
          <strong>…</strong> menu and choose <strong>Export GPX</strong>.
        </li>
        <li>
          <strong>Send it in.</strong>
          <form
            className="mt-2 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <div>
              <label htmlFor={`${card.id}-email`} className="block text-xs font-semibold">
                Your email
              </label>
              <input
                id={`${card.id}-email`}
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full max-w-sm rounded border border-pace-line bg-pace-white px-3 py-2 text-base"
              />
            </div>
            <div>
              <label htmlFor={`${card.id}-file`} className="pace-btn-ghost pace-btn-ghost--sm inline-block cursor-pointer">
                {file ? "Choose another file" : "Choose your run"}
              </label>
              {/* no accept list: phones grey out .gpx files they do not know */}
              <input id={`${card.id}-file`} type="file" className="sr-only" onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  // so picking the same file again after a new export counts
                  e.target.value = "";
                }} />
              {file ? <span className="ml-3 break-all text-xs text-pace-muted">{file.name}</span> : null}
            </div>
            <button type="submit" disabled={busy} className="pace-btn-primary px-6 py-3 text-sm disabled:opacity-60">
              {busy ? "Checking..." : "Check my run"}
            </button>
            <p className="text-xs text-pace-muted">
              One reward per person. We check your run and do not keep the recording. We keep only a scrambled fingerprint of the run
              and of your email, so nobody can claim twice.{" "}
              <Link href="/privacy" className="text-pace-blue underline underline-offset-2">
                Privacy
              </Link>
            </p>
          </form>
        </li>
      </ol>

      <div ref={answer} role="status" aria-live="polite">
        {error ? <p className="mt-4 rounded-xl border-2 border-red-600 p-4 text-sm">{error}</p> : null}
        {result ? (
          <div className={`mt-4 rounded-xl border-2 p-4 ${won ? "border-green-600" : "border-red-600"}`}>
            <h3 className="font-pace-heading text-xl uppercase tracking-wide">{won ? "You ran it" : "Not this time"}</h3>
            {result.status === "code" ? (
              <>
                <p className="mt-2 text-sm">
                  {result.again ? "You already have a code. Here it is again:" : card.live ? "Here is your code:" : "Here is your practice code:"}
                </p>
                <p className="mt-2 select-all font-mono text-2xl font-bold tracking-wider">{result.code}</p>
                <p className="mt-2 text-sm">
                  {result.onProfile ? "It is saved on " : "Want to keep it? Make a profile, then send this run in again: "}
                  <Link href="/profile" className="text-pace-blue underline underline-offset-2">
                    {result.onProfile ? "your profile" : "my profile"}
                  </Link>
                  .
                </p>
              </>
            ) : result.status === "run-used" ? (
              <p className="mt-2 text-sm">Someone has already used this run. Send in one you ran yourself.</p>
            ) : result.status === "too-old" ? (
              <p className="mt-2 text-sm">This run is from before the reward started. Run it again to earn it.</p>
            ) : (
              result.check.problems.map((p) => (
                <p key={p} className="mt-2 text-sm">
                  {runProblemText(p, result.check)}
                </p>
              ))
            )}
            <p className="mt-3 text-xs text-pace-muted">
              Your recording: {kmAndMiles(result.check.runM)}
              {result.check.seconds ? ` in ${runClock(result.check.seconds)}` : ""}, {Math.floor(result.check.covered * 100)}% of the route.
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
