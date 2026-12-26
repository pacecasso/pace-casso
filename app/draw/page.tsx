import { Suspense } from "react";
import MarketingNav from "../../components/MarketingNav";
import DrawFlow from "../../components/DrawFlow";
import { mailOn } from "../../lib/mail";

export default function DrawPage() {
  return (
    <>
      <MarketingNav cta={{ href: "/draw", label: "New drawing" }} />
      <main className="min-h-screen bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-5xl">
          <Suspense fallback={null}>
            <DrawFlow mail={mailOn()} />
          </Suspense>
        </div>
      </main>
    </>
  );
}
