import type { Metadata } from "next";
import Link from "next/link";
import CuratedRunCard from "../../components/CuratedRunCard";
import GalleryTabs from "../../components/GalleryTabs";
import MarketingNav from "../../components/MarketingNav";
import SiteFooter from "../../components/SiteFooter";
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
      <main className="min-h-[70dvh] bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-5xl">
          <h1 className="font-pace-heading text-3xl uppercase tracking-wide text-pace-blue sm:text-4xl">Branded</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-pace-muted">
            Run the logo. Send it in. Get the reward.
          </p>
          <GalleryTabs here="branded" />

          <p className="mt-6 max-w-2xl rounded border-l-2 border-pace-yellow bg-pace-white px-3 py-2 text-sm leading-relaxed">
            <strong>Still testing!</strong>{" "}Gas Digital gives a practice code for now. The other rewards are made up. Those brands aren&apos;t
            involved with PaceCasso, and their logos are theirs.
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {branded.map((run) => (
              <CuratedRunCard key={run.id} run={run} reward={cardReward(run)} />
            ))}
          </div>
          <p className="mt-3 text-[10px] tracking-wide text-pace-muted">Map imagery © OpenStreetMap contributors · © Esri</p>

          <div className="mt-12 flex flex-col items-center gap-4 border-t border-pace-line pt-10 text-center">
            <p className="max-w-md text-sm text-pace-muted">Want to run your own logo?</p>
            <Link href="/create" className="pace-btn-primary px-8">
              Create
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
