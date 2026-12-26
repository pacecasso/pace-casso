import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import MarketingNav from "../../../components/MarketingNav";
import SiteFooter from "../../../components/SiteFooter";
import PcrCard, { Avatar } from "../../../components/PcrCard";
import { kv } from "../../../lib/kv";
import { publicProfile } from "../../../lib/profiles";
import { kmAndMiles } from "../../../lib/runMessages";

/** always read fresh: a page made private must be gone at once */
export const dynamic = "force-dynamic";

const load = cache(async (slug: string) => {
  const store = kv();
  return store ? publicProfile(store, slug) : null;
});

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).slug);
  return {
    title: p ? `${p.name}'s PCRs` : "Not found",
    description: "PaceCasso routes: logos and pictures run through real streets.",
    // shared by the person, not for search engines
    robots: { index: false, follow: true },
  };
}

export default async function PcrGalleryPage({ params }: Props) {
  const p = await load((await params).slug);
  if (!p) notFound();
  const meters = p.runs.reduce((sum, r) => sum + r.runM, 0);
  return (
    <>
      <MarketingNav />
      <main className="min-h-[70dvh] bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center gap-4">
            <Avatar photo={p.photo} name={p.name} className="h-20 w-20 text-4xl sm:h-24 sm:w-24" />
            <div className="min-w-0">
              <h1 className="break-words font-pace-heading text-3xl uppercase tracking-wide text-pace-blue sm:text-4xl">{p.name}</h1>
              {p.city ? <p className="text-sm text-pace-muted">{p.city}</p> : null}
              <p className="mt-1 text-sm font-semibold">
                {p.runs.length} {p.runs.length === 1 ? "PCR" : "PCRs"}
                {meters ? ` · ${kmAndMiles(meters)}` : ""}
              </p>
            </div>
          </div>
          <p className="mt-4 text-xs text-pace-muted">PCR = a PaceCasso route they actually ran.</p>
          {p.runs.length ? (
            <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {p.runs.map((r, i) => (
                <PcrCard key={i} run={r} />
              ))}
            </ul>
          ) : (
            <p className="mt-6 text-sm">No PCRs here yet.</p>
          )}
          <div className="mt-12 flex flex-col items-center gap-4 border-t border-pace-line pt-8 text-center">
            <p className="text-sm text-pace-muted">Your turn?</p>
            <Link href="/branded" className="pace-btn-primary px-8">
              Pick a route
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
