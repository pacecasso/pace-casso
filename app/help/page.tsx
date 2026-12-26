import Link from "next/link";
import MarketingNav from "../../components/MarketingNav";
import SiteFooter from "../../components/SiteFooter";
import { CITY_PRESETS } from "../../lib/cityPresets";

export default function HelpPage() {
  const cityLabels = Object.values(CITY_PRESETS).map((p) => p.label);

  return (
    <>
      <MarketingNav />
      <main className="min-h-[70dvh] bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-2xl">
          <h1 className="font-pace-heading text-2xl uppercase tracking-wide text-pace-blue sm:text-3xl">
            Help
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-pace-muted">
            Quick answers. New here? Start with <Link href="/how" className="font-semibold text-pace-blue underline-offset-2 hover:underline">How It Works</Link>.
          </p>

          <h2 className="mt-10 font-pace-heading text-xl uppercase tracking-wide text-pace-blue">Upload a picture</h2>

          <Section title="What pictures work best?">
            <p>
              Bold and simple. One clear shape or a short name. Tiny details get lost on the streets.
            </p>
          </Section>

          <Section title="Why is my name so long to run?">
            <p>
              Every letter has to be a few blocks tall, so a full name can hit 40 km (25 mi). Want it shorter? Use initials, or fewer lines.
            </p>
          </Section>

          <Section title="Where did my words go?">
            <p>
              Only 12 big letters fit, so small print gets dropped. Want a different word? Type it in the name box and hit{" "}
              <strong className="text-pace-ink">Redraw with this name</strong>.
            </p>
          </Section>

          <Section title="Why am I in Brooklyn or Queens?">
            <p>
              That&apos;s where your picture looked best. Tap <strong className="text-pace-ink">See where it starts</strong>{" "}before you head out.
            </p>
          </Section>

          <Section title="Can I change the route?">
            <p>
              Yep. Hit <strong className="text-pace-ink">Edit route</strong>{" "}to move the start, drop a line or drag one to another street.
            </p>
          </Section>

          <Section title="How do I get it on my phone or watch?">
            <p>
              Strava: get the <strong className="text-pace-ink">GPX</strong>, then on strava.com go to My Routes, Create New Route, upload.
            </p>
            <p className="mt-2">
              Garmin: get the <strong className="text-pace-ink">Garmin file</strong>, then in Garmin Connect go to Training, Courses, Import.
            </p>
            <p className="mt-2">
              On a phone, <strong className="text-pace-ink">Share GPX</strong>{" "}sends it straight to your app. App not listed? Save to Files and open it from there.
            </p>
          </Section>

          <Section title="Nothing downloaded?">
            <p>
              Look for a little prompt by the address bar and tap allow.
            </p>
          </Section>

          <Section title="Who sees my picture?">
            <p>
              Just us. We keep a copy to get better at drawing. Your results page has its own link, and anyone you give it to can open it. More on{" "}
              <Link href="/privacy" className="font-semibold text-pace-blue underline-offset-2 hover:underline">Privacy</Link>.
            </p>
          </Section>

          <h2 className="mt-12 font-pace-heading text-xl uppercase tracking-wide text-pace-blue">Draw it yourself</h2>

          <Section title="Where do I start?">
            <p>
              Hit <Link href="/create" className="font-semibold text-pace-blue underline-offset-2 hover:underline">Create</Link>, then{" "}
              <strong className="text-pace-ink">Draw</strong>. Tap the map and the route follows the streets. Want to draw anywhere? Switch to{" "}
              <strong className="text-pace-ink">Freehand</strong>.
            </p>
          </Section>

          <Section title="Which cities?">
            <p>
              {cityLabels.join(", ")}. More coming.
            </p>
          </Section>

          <Section title="My shape lost a piece">
            <p>
              A route is one line, so everything has to connect. Draw a thin line between the pieces and you keep both.
            </p>
          </Section>

          <Section title="Can you find a spot for me?">
            <p>
              Yep, if you upload a picture. We try spots all over the city and keep the best ones. Draw it yourself and it stays where you put it.
            </p>
          </Section>

          <Section title="Why does it look jagged?">
            <p>
              Streets are a grid, so curves turn into stairs. Go bigger, or tilt your shape to match the streets.
            </p>
          </Section>

          <Section title="No route showing up?">
            <p>
              Hit <strong className="text-pace-ink">Retry</strong>, or give it a minute.
            </p>
          </Section>

          <Section title="Is my sketch saved?">
            <p>
              Yes, in this browser. Private windows forget it. <strong className="text-pace-ink">Start over</strong>{" "}wipes it.
            </p>
          </Section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10 border-t border-pace-line pt-8">
      <h2 className="font-bebas text-lg tracking-[0.12em] text-pace-ink">
        {title}
      </h2>
      <div className="mt-2 text-sm leading-relaxed text-pace-muted">
        {children}
      </div>
    </section>
  );
}
