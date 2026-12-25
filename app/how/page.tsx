import Link from "next/link";
import MarketingNav from "../../components/MarketingNav";

export default function HowPage() {
  return (
    <>
      <MarketingNav />
      <main className="min-h-screen bg-pace-white px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center gap-3">
            <span className="h-0.5 w-9 bg-pace-yellow" aria-hidden />
            <p className="font-bebas text-sm tracking-[0.22em] text-pace-yellow">
              Process
            </p>
          </div>
          <h1 className="font-pace-heading mt-2 text-3xl uppercase leading-[1.05] tracking-tight text-pace-ink sm:text-4xl md:text-5xl">
            Design. <span className="text-pace-yellow">Run.</span>{" "}
            <span
              className="text-transparent"
              style={{ WebkitTextStroke: "2px var(--pace-ink)" }}
            >
              Repeat.
            </span>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-pace-muted">
            You bring a logo or a picture. We turn it into a route on real
            streets that you can run and download. Four steps.
          </p>

          <ol className="mt-10 flex flex-col gap-5">
            <StepCard
              num="01"
              title="Upload your picture"
              body="A logo, a drawing or a photo. New York City only for now. Bold, simple shapes work best."
            />
            <StepCard
              num="02"
              title="Check the line drawing"
              body="We turn your picture into a few simple lines, because that is what goes on the streets. Erase what you do not want, or add a line with the pen."
            />
            <StepCard
              num="03"
              title="Pick your route"
              body="We search Manhattan, Brooklyn and Queens for streets that fit and show you up to five versions at different lengths. The star marks the one that looks most like your picture."
            />
            <StepCard
              num="04"
              title="Download and run it"
              body="Get the GPX file for your running app or watch, with every turn marked. Run it, share the picture."
            />
          </ol>

          <div className="mt-12 flex flex-col items-center gap-4 border-t border-pace-line pt-10 sm:flex-row sm:justify-center">
            <Link href="/draw" className="pace-btn-primary px-8">
              Draw my logo
            </Link>
            <Link
              href="/create?new=1"
              className="font-bebas text-sm tracking-[0.14em] text-pace-blue underline-offset-4 hover:underline"
            >
              Or sketch it yourself on the map, in 5 cities
            </Link>
            <Link
              href="/help"
              className="font-bebas text-sm tracking-[0.14em] text-pace-blue underline-offset-4 hover:underline"
            >
              Help &amp; troubleshooting
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}

function StepCard({
  num,
  title,
  body,
  tip,
}: {
  num: string;
  title: string;
  body: React.ReactNode;
  tip?: string;
}) {
  return (
    <li className="relative overflow-hidden border border-pace-line border-t-[3px] border-t-pace-yellow bg-pace-warm p-5 sm:p-6">
      <span
        className="pointer-events-none absolute right-4 top-2 font-pace-heading text-5xl leading-none text-pace-yellow/15"
        aria-hidden
      >
        {num}
      </span>
      <div className="relative flex items-start gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-pace-yellow bg-pace-yellow/15 font-bebas text-xs text-pace-ink">
          {num}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-bebas text-base tracking-[0.1em] text-pace-ink">
            {title}
          </h2>
          <div className="mt-1 text-sm leading-relaxed text-pace-muted">
            {body}
          </div>
          {tip && (
            <p className="mt-3 rounded border-l-2 border-pace-blue bg-pace-blue/5 px-3 py-2 text-xs leading-relaxed text-pace-ink">
              {tip}
            </p>
          )}
        </div>
      </div>
    </li>
  );
}
