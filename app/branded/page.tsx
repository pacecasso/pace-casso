import type { Metadata } from "next";
import Link from "next/link";
import CuratedRunCard from "../../components/CuratedRunCard";
import GalleryTabs from "../../components/GalleryTabs";
import MarketingNav from "../../components/MarketingNav";
import { DRAW_GALLERY_RUNS } from "../../lib/drawGallery";
import { cardReward } from "../../lib/rewardCampaigns";

export const metadata: Metadata = {
  title: "Branded",
  description: "Famous logos as running routes on New York streets.",
};

export default function BrandedPage() {
  const branded = DRAW_GALLERY_RUNS.filter((r) => r.brand);
  return (
    <>
      <MarketingNav />
      <main className="min-h-screen bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-5xl">
          <h1 className="font-pace-heading text-3xl uppercase tracking-wide text-pace-blue sm:text-4xl">Branded</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-pace-muted">
            Run a brand&apos;s logo through New York, send in your run, and get a reward from the brand. Tap a logo to see its streets.
          </p>
          <GalleryTabs here="branded" />

          <p className="mt-6 max-w-2xl rounded border-l-2 border-pace-yellow bg-pace-white px-3 py-2 text-sm leading-relaxed">
            <strong>We are trying this out.</strong> The Gas Digital reward gives you a practice code. The other rewards are
            examples we made up to show how it will look: those companies are not connected to PaceCasso and have not agreed to
            anything. Their logos belong to them.
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {branded.map((run) => (
              <CuratedRunCard key={run.id} run={run} reward={cardReward(run)} />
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
