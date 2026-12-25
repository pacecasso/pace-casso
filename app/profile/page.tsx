import MarketingNav from "../../components/MarketingNav";
import ProfilePanel from "../../components/ProfilePanel";
import { DRAW_GALLERY_RUNS } from "../../lib/drawGallery";

export default function ProfilePage() {
  return (
    <>
      <MarketingNav />
      <main className="min-h-screen bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-2xl">
          <ProfilePanel routes={DRAW_GALLERY_RUNS.map((r) => ({ id: r.id, title: r.title, km: r.distanceKm }))} />
        </div>
      </main>
    </>
  );
}
