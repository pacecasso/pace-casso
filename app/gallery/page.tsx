import Link from "next/link";
import MarketingNav from "../../components/MarketingNav";
import CuratedRunCard from "../../components/CuratedRunCard";
import GalleryTabs from "../../components/GalleryTabs";
import { CURATED_MANHATTAN_RUNS } from "../../lib/curatedManhattanRuns";
import { DRAW_GALLERY_RUNS } from "../../lib/drawGallery";
import {
  REVERIFIED_CATALOG_IDS,
  VERIFIED_ROUTE_BANK_GALLERY_RUNS,
} from "../../lib/verifiedRouteBankGallery";

export default function GalleryPage() {
  return (
    <>
      <MarketingNav />
      <main className="min-h-screen bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-5xl">
          <h1 className="font-pace-heading text-3xl uppercase tracking-wide text-pace-blue sm:text-4xl">
            Gallery
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-pace-muted">
            Real running routes on New York streets. Tap one to see it on the
            map and download the GPX.
          </p>
          <GalleryTabs here="gallery" />

          <h2 className="mt-8 font-pace-heading text-xl uppercase tracking-wide text-pace-blue">
            Made with Draw My Logo
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-pace-muted">
            Each of these started as a picture. Upload yours and get routes the
            same way.
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {DRAW_GALLERY_RUNS.filter((run) => !run.brand).map((run) => (
              <CuratedRunCard key={run.id} run={run} />
            ))}
          </div>

          <h2 className="mt-12 font-pace-heading text-xl uppercase tracking-wide text-pace-blue">
            Classics
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-pace-muted">
            AI judges who were told nothing named each of these correctly, and
            every block was checked against walking directions.
          </p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ...CURATED_MANHATTAN_RUNS.filter((run) =>
                (REVERIFIED_CATALOG_IDS as readonly string[]).includes(run.id),
              ),
              ...VERIFIED_ROUTE_BANK_GALLERY_RUNS,
            ].map((run) => (
              <CuratedRunCard key={run.id} run={run} />
            ))}
          </div>

          <p className="mt-3 text-[10px] tracking-wide text-pace-muted">
            Map imagery © OpenStreetMap contributors · © CARTO · © Esri
          </p>

          <div className="mt-12 flex flex-col items-center gap-4 border-t border-pace-line pt-10 text-center">
            <p className="max-w-md text-sm text-pace-muted">
              Ready to draw your design on real streets?
            </p>
            <Link href="/draw" className="pace-btn-primary px-8">
              Draw my logo
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
