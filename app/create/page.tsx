import CreateChoice from "../../components/CreateChoice";
import MarketingNav from "../../components/MarketingNav";
import SiteFooter from "../../components/SiteFooter";

/** CREATE leads here: UPLOAD a picture (/draw) or DRAW on the map (/create/draw) */
export default function CreatePage() {
  return (
    <>
      <MarketingNav />
      <main className="min-h-[70dvh] bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <CreateChoice />
      </main>
      <SiteFooter />
    </>
  );
}
