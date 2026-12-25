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
  reward: string;
  live: boolean;
  routes: { routeId: string; title: string; place: string; points: LatLng[]; routeM: number }[];
};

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
        Upload your run
      </h2>
      <p className="mt-3 text-lg font-semibold text-pace-blue">{card.reward}</p>
      {card.live ? null : (
        <p className="mt-2 rounded border-l-2 border-pace-yellow bg-pace-warm px-3 py-2 text-sm">
          <strong>We are testing this.</strong> You will get a practice code. It cannot be used for anything yet.
        </p>
      )}

      <form
        className="mt-5 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div className="rounded-lg border-2 border-dashed border-pace-line p-5 text-center">
          <label htmlFor={`${card.id}-file`} className="pace-btn-primary inline-block cursor-pointer px-6 py-3 text-sm">
            {file ? "Choose another run" : "Choose your run"}
          </label>
          {/* no accept list: phones grey out .gpx files they do not know */}
          <input
            id={`${card.id}-file`}
            type="file"
            className="sr-only"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              // so picking the same file again after a new export counts
              e.target.value = "";
            }}
          />
          <p className="mt-2 break-all text-xs text-pace-muted">{file ? file.name : "The GPX or TCX file of your recorded run"}</p>
        </div>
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
        <button type="submit" disabled={busy} className="pace-btn-primary px-6 py-3 text-sm disabled:opacity-60">
          {busy ? "Checking..." : "Get my reward"}
        </button>
        <p className="text-xs text-pace-muted">
          One reward per person. We check your run and do not keep the recording. We keep only a scrambled fingerprint of the run
          and of your email, so nobody can claim twice.{" "}
          <Link href="/privacy" className="text-pace-blue underline underline-offset-2">
            Privacy
          </Link>
        </p>
      </form>

      <div ref={answer} role="status" aria-live="polite">
        {error ? <p className="mt-4 rounded-xl border-2 border-red-600 p-4 text-sm">{error}</p> : null}
        {result ? (
          <div className={`mt-4 rounded-xl border-2 p-4 ${won ? "border-green-600" : "border-red-600"}`}>
            <h3 className="font-pace-heading text-xl uppercase tracking-wide">{won ? "You ran it" : result.status === "have-one" ? "You have this one" : "Not this time"}</h3>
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
            ) : result.status === "have-one" ? (
              <p className="mt-2 text-sm">
                You ran it, but this email already has its reward: one per person. To see the code again, send in the run that earned it
                or look on{" "}
                <Link href="/profile" className="text-pace-blue underline underline-offset-2">
                  your profile
                </Link>
                .
              </p>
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
              Closest route: {route.place}. Your recording: {kmAndMiles(result.check.runM)}
              {result.check.seconds ? ` in ${runClock(result.check.seconds)}` : ""}, {Math.floor(result.check.covered * 100)}% of the route.
            </p>
            {line ? (
              <>
                <div className="mt-4 h-[320px]">
                  <Step5PreviewMap routeLine={line} originalArt={route.points} showOriginalArt showEndpoints={false} pageScroll slim />
                </div>
                <p className="mt-2 text-xs text-pace-muted">Green dashes: the route. Red: your run.</p>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="mt-6 border-t border-pace-line pt-4 text-sm">
        <p className="font-semibold">Runs that earn this</p>
        <ul className="mt-2 space-y-1">
          {card.routes.map((r) => (
            <li key={r.routeId}>
              <Link href={`/branded#${r.routeId}`} className="text-pace-blue underline underline-offset-2">
                {r.title}
              </Link>
              , {r.place}: {kmAndMiles(r.routeM)}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-pace-muted">Any one of them, in either direction. We work out which one you ran.</p>
      </div>
    </section>
  );
}
