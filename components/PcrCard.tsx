import Image from "next/image";
import type { ReactNode } from "react";
import type { PublicRun } from "../lib/profiles";
import { kmAndMiles } from "../lib/runMessages";

/** the person's picture, or the first letter of their name */
export function Avatar({ photo, name, className }: { photo: string | null | undefined; name: string; className: string }) {
  return photo ? (
    // a small data URL: the image optimizer has nothing to add
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photo} alt="" className={`shrink-0 rounded-full border-2 border-pace-yellow object-cover ${className}`} />
  ) : (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full border-2 border-pace-yellow bg-pace-warm font-pace-heading uppercase text-pace-blue ${className}`}
    >
      {[...name][0]}
    </span>
  );
}

function RouteShape({ line }: { line: [number, number][] }) {
  const k = Math.cos((line[0][0] * Math.PI) / 180);
  const xy = line.map(([lat, lng]) => [lng * k, -lat]);
  const xs = xy.map((p) => p[0]);
  const ys = xy.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const size = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1;
  const s = 84 / size;
  const [px, py] = [(100 - (Math.max(...xs) - x0) * s) / 2, (100 - (Math.max(...ys) - y0) * s) / 2];
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden>
      <polyline
        points={xy.map(([x, y]) => `${((x - x0) * s + px).toFixed(1)},${((y - y0) * s + py).toFixed(1)}`).join(" ")}
        fill="none"
        stroke="#e4002b"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** the routes are all in New York, so the day is New York's */
const day = (at: number) => new Date(at).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "America/New_York" });

/** one PCR (PaceCasso route someone ran); used on the profile and on public pages */
export default function PcrCard({ run, extra, dim, children }: { run: PublicRun; extra?: string; dim?: boolean; children?: ReactNode }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-xl border border-pace-line bg-pace-white">
      <div className={`relative aspect-square w-full ${dim ? "opacity-40" : ""}`}>
        {run.line ? (
          <RouteShape line={run.line} />
        ) : (
          <Image src={`/curated/${run.routeId}.png`} alt="" fill sizes="(min-width: 640px) 240px, 50vw" className="object-cover" />
        )}
      </div>
      <div className="flex flex-1 flex-col border-t border-pace-line p-3 text-sm">
        <strong className="break-words">{run.title}</strong>
        <span className="text-xs text-pace-muted">{kmAndMiles(run.runM)}</span>
        <span className="text-xs text-pace-muted">
          {day(run.at)}
          {extra ? ` · ${extra}` : ""}
        </span>
        {run.sponsor ? <span className="mt-1 text-xs font-semibold text-pace-blue">{run.sponsor} reward earned</span> : null}
        {children}
      </div>
    </li>
  );
}
