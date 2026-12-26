import Link from "next/link";
import MarketingNav from "../../components/MarketingNav";
import SiteFooter from "../../components/SiteFooter";
import ProfilePanel from "../../components/ProfilePanel";
import { ALL_RUNS } from "../../lib/allRuns";

export default function ProfilePage() {
  return (
    <>
      <MarketingNav />
      <main className="min-h-[70dvh] bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-2xl">
          <ProfilePanel routes={ALL_RUNS.map((r) => ({ id: r.id, title: r.title, km: r.distanceKm }))} />
          <p className="mt-10 border-t border-pace-line pt-4 text-xs text-pace-muted">
            What we keep:{" "}
            <Link href="/privacy" className="text-pace-blue underline underline-offset-2">
              Privacy
            </Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
