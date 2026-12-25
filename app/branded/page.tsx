import type { Metadata } from "next";
import Link from "next/link";
import CuratedRunCard from "../../components/CuratedRunCard";
import GalleryTabs from "../../components/GalleryTabs";
import MarketingNav from "../../components/MarketingNav";
import { DRAW_GALLERY_RUNS } from "../../lib/drawGallery";
import { REWARD_CAMPAIGNS } from "../../lib/rewardCampaigns";

export const metadata: Metadata = {
  title: "Branded",
  description: "Famous logos as running routes on New York streets.",
};

const SPONSORS = REWARD_CAMPAIGNS.map((c) => c.sponsor);

export default function BrandedPage() {
  const branded = DRAW_GALLERY_RUNS.filter((r) => r.brand);
  const grid = "mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3";
  return (
    <>
      <MarketingNav />
      <main className="min-h-screen bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-5xl">
          <h1 className="font-pace-heading text-3xl uppercase tracking-wide text-pace-blue sm:text-4xl">Branded</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-pace-muted">
            Logos you know, as real running routes on New York streets. Tap one to see it on the map and download the GPX.
          </p>
          <GalleryTabs here="branded" />

          {SPONSORS.map((sponsor) => (
            <section key={sponsor}>
              <h2 className="mt-8 font-pace-heading text-xl uppercase tracking-wide text-pace-blue">{sponsor}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-pace-muted">
                Run it and earn something.{" "}
                <Link href="/rewards" className="text-pace-blue underline underline-offset-2">
                  See the reward
                </Link>
              </p>
              <div className={grid}>
                {branded.filter((r) => r.brand === sponsor).map((run) => (
                  <CuratedRunCard key={run.id} run={run} />
                ))}
              </div>
            </section>
          ))}

          <h2 className="mt-12 font-pace-heading text-xl uppercase tracking-wide text-pace-blue">Famous logos</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-pace-muted">
            Fan art, made to show what Draw My Logo can do. These companies are not connected to PaceCasso and there is no
            reward for these runs. The logos belong to their owners.
          </p>
          <div className={grid}>
            {branded.filter((r) => !SPONSORS.includes(r.brand ?? "")).map((run) => (
              <CuratedRunCard key={run.id} run={run} />
            ))}
          </div>
          <p className="mt-3 text-[10px] tracking-wide text-pace-muted">Map imagery © OpenStreetMap contributors · © Esri</p>

          <div className="mt-12 flex flex-col items-center gap-4 border-t border-pace-line pt-10 text-center">
            <p className="max-w-md text-sm text-pace-muted">Want to see your own logo on the streets?</p>
            <Link href="/draw" className="pace-btn-primary px-8">
              Draw my logo
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
