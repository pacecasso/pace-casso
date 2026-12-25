"use client";

import { useEffect, useRef, useState } from "react";
import { handOver, onTouchScreen } from "../lib/handOver";
import type { SavedRun } from "../lib/profiles";
import { parseRun } from "../lib/runCheck";
import { kmAndMiles, runClock } from "../lib/runMessages";
import { drawPcrImage } from "../lib/shareImage";

/** the planned route, never the recording: that could show where someone lives */
async function routePoints(run: SavedRun): Promise<[number, number][]> {
  if (run.line) return run.line;
  const res = await fetch(`/api/curated-gpx/${run.routeId}`);
  if (!res.ok) throw new Error("no route");
  return parseRun(await res.text()).map((p) => [p.lat, p.lng]);
}

/** makes the picture of one PCR, shows it, and hands it over */
export default function SharePcr({ run }: { run: SavedRun }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [say, setSay] = useState<string | null>(null);

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  async function open() {
    dialog.current?.showModal();
    setSay(null);
    if (blob) return;
    try {
      const stats = [kmAndMiles(run.runM), run.seconds ? runClock(run.seconds) : null].filter(Boolean).join("  ·  ");
      const made = await drawPcrImage(await routePoints(run), `I ran ${run.title}`, stats);
      if (!made) throw new Error("no picture");
      setBlob(made);
      setUrl(URL.createObjectURL(made));
    } catch {
      setSay("We could not make the picture. Check your connection, close this and try again.");
    }
  }

  async function give() {
    if (!blob) return;
    const name = `pacecasso-${run.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "run"}.png`;
    const how = await handOver(blob, name);
    if (how === "picture") setSay(`Saved as ${name}.`);
  }

  return (
    <>
      <button type="button" className="mt-2 self-start text-left text-xs text-pace-blue underline underline-offset-2" onClick={() => void open()}>
        Share picture
      </button>
      <dialog
        ref={dialog}
        aria-label={`Picture of ${run.title}`}
        className="m-auto w-[min(92vw,30rem)] rounded-xl border border-pace-line bg-pace-white p-4 text-pace-ink backdrop:bg-black/60"
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
      >
        {url ? (
          // made in this page: the image optimizer cannot reach it
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={`The route of ${run.title} on a street map, with the distance and time`} className="w-full rounded-lg border border-pace-line" />
        ) : (
          <div className={`flex aspect-square w-full items-center justify-center rounded-lg bg-pace-warm text-sm ${say ? "" : "animate-pulse"}`}>
            {say ? "" : "Making your picture..."}
          </div>
        )}
        <p role="status" className="mt-2 text-sm">
          {say}
        </p>
        <div className="mt-3 flex justify-between gap-3">
          <button type="button" className="pace-btn-ghost pace-btn-ghost--sm" onClick={() => dialog.current?.close()}>
            Close
          </button>
          <button type="button" disabled={!blob} className="pace-btn-primary px-6 py-3 text-sm disabled:opacity-60" onClick={() => void give()}>
            {onTouchScreen() ? "Share" : "Save picture"}
          </button>
        </div>
      </dialog>
    </>
  );
}
