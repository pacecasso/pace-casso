"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CuratedRun } from "../lib/curatedManhattanRuns";
import type { CardReward } from "../lib/rewardCampaigns";
import { formatDistance } from "../lib/distance";
import { useEditedRoutes } from "../lib/editedRoutes";
import { canShareGpx, saveFile, shareRouteFile } from "../lib/handOver";
import { routeFile } from "../lib/routeFile";

const Step5PreviewMap = dynamic(() => import("./Step5PreviewMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[280px] w-full items-center justify-center rounded-xl border border-pace-line bg-pace-warm text-xs text-pace-muted">
      Loading map…
    </div>
  ),
});

const RouteEditor = dynamic(() => import("./RouteEditor"), { ssr: false });

const REWARD_LABEL: Record<CardReward["status"], string> = {
  live: "Run it and earn",
  practice: "Run it and earn (test, practice code)",
  example: "Example reward, not a real offer",
};

/**
 * Gallery card for a curated run. Clicking opens an interactive map preview
 * of the actual route — the GPX download lives inside the preview, so nobody
 * gets a surprise download from a single click.
 */
export default function CuratedRunCard({ run, reward }: { run: CuratedRun; reward?: CardReward }) {
  const [open, setOpen] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  /** this person's own version of the route, when they changed it */
  const [edited, keepEdit] = useEditedRoutes();
  const [editing, setEditing] = useState(false);
  const [gpxShares, setGpxShares] = useState(false);
  useEffect(() => setGpxShares(canShareGpx()), []);
  const mine = edited(run.id);
  const file = (kind: "gpx" | "tcx") => routeFile(mine?.points ?? run.coords, run.title, mine?.km ?? run.distanceKm, kind);
  // the older routes carry their distance inside `area`: "Midtown · 16.4 km, one continuous line"
  const facts = `${run.area.replace(/ · [\d.]+ km, one continuous line$/, "")} · ${formatDistance(run.distanceKm, "km")}`;

  const gpxButton = `pace-btn-primary px-5 py-2 text-xs ${gpxShares ? "" : "max-sm:col-span-2"}`;

  const close = useCallback(() => setOpen(false), []);

  // the landing page's gallery tiles link to /gallery#<id> (Ralph, Oct 30:
  // "the route gallery does nothing on the main site"), so open that preview
  useEffect(() => {
    if (window.location.hash === `#${run.id}`) setOpen(true);
  }, [run.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    // the keyboard goes into the preview, and back to the card afterwards
    const before = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [open, close]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="pace-card-editorial group flex flex-col overflow-hidden text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pace-yellow focus-visible:ring-offset-2"
        title={`Preview ${run.title} on the map`}
      >
        <div className="relative aspect-square w-full overflow-hidden bg-white">
          <Image
            src={`/curated/${run.id}.png`}
            alt={`${run.title} — the actual route drawn on the New York street map`}
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition group-hover:scale-[1.03]"
          />
        </div>
        <div className="border-t border-pace-line p-4">
          <h3 className="font-bebas text-lg tracking-[0.08em] text-pace-ink">
            {run.title}
          </h3>
          <p className="mt-0.5 font-bebas text-[11px] tracking-[0.14em] text-pace-yellow">
            {facts}
          </p>
          {reward ? (
            <p className="mt-3 rounded border-l-2 border-pace-yellow bg-pace-warm px-3 py-2 text-sm">
              <span className="block text-[11px] font-semibold text-pace-muted">{REWARD_LABEL[reward.status]}</span>
              <strong>{reward.text}</strong>
            </p>
          ) : null}
          <p className="mt-2 text-xs leading-relaxed text-pace-muted">
            {run.blurb}
          </p>
          <p className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-pace-blue">
            Preview on map →
          </p>
        </div>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-pace-ink/60 p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`${run.title} route preview`}
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-pace-line bg-pace-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-pace-line px-4 py-3">
              <div className="min-w-0">
                <h3 className="font-bebas text-xl tracking-[0.08em] text-pace-ink">
                  {run.title}
                </h3>
                <p className="mt-0.5 truncate font-bebas text-[11px] tracking-[0.14em] text-pace-yellow">
                  {mine ? `With your changes · ${formatDistance(mine.km, "km")}` : facts}
                  {run.fromDraw || mine ? "" : " · verified walkable"}
                </p>
              </div>
              <button
                ref={closeButton}
                type="button"
                onClick={close}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl leading-none text-pace-muted transition hover:bg-pace-ink/10 hover:text-pace-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pace-yellow"
                aria-label="Close preview"
              >
                ×
              </button>
            </div>
            <div className="h-[min(55dvh,460px)] min-h-[320px] p-3">
              <Step5PreviewMap
                routeLine={mine?.points ?? run.coords}
                originalArt={[]}
                showOriginalArt={false}
                slim={run.fromDraw}
                showEndpoints={run.fromDraw || Boolean(mine)}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 overflow-y-auto border-t border-pace-line px-4 py-3">
              <p className="text-xs text-pace-muted">
                {!reward ? (
                  "Ran it? Send in your run and it goes on your profile."
                ) : reward.status === "example" ? (
                  <>Example reward: {reward.text}. This company has not agreed to it, so it cannot be claimed.</>
                ) : (
                  <>Run it and earn: {reward.text}.</>
                )}{" "}
                <Link href={reward && reward.status !== "example" ? "/rewards" : "/profile"} className="text-pace-blue underline underline-offset-2">
                  {reward && reward.status !== "example" ? "Ran it? Upload your run" : "Add a run"}
                </Link>
                {mine ? (
                  <>
                    {" "}
                    <button type="button" onClick={() => keepEdit(run.id, null)} className="text-pace-blue underline underline-offset-2">
                      Take my changes off
                    </button>
                  </>
                ) : null}
              </p>
              {/* two by two on a phone, one row beside the text on anything wider */}
              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
                <button type="button" onClick={() => setEditing(true)} className="pace-btn-ghost pace-btn-ghost--sm">
                  Edit route
                </button>
                {mine ? (
                  <button type="button" onClick={() => saveFile(file("tcx"))} className="pace-btn-ghost pace-btn-ghost--sm">
                    Garmin file
                  </button>
                ) : (
                  <a href={`/api/curated-gpx/${run.id}?for=garmin`} download className="pace-btn-ghost pace-btn-ghost--sm">
                    Garmin file
                  </a>
                )}
                {mine ? (
                  <button type="button" onClick={() => saveFile(file("gpx"))} className={gpxButton}>
                    Download GPX
                  </button>
                ) : (
                  <a href={`/api/curated-gpx/${run.id}`} download className={gpxButton}>
                    Download GPX
                  </a>
                )}
                {gpxShares ? (
                  <button type="button" onClick={() => void shareRouteFile(file("gpx"))} className="pace-btn-primary px-5 py-2 text-xs">
                    Share GPX
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
      {editing ? (
        <RouteEditor
          points={mine?.points ?? run.coords}
          title={run.title}
          earns={Boolean(reward && reward.status !== "example")}
          onDone={(points) => {
            keepEdit(run.id, points);
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </>
  );
}
