import MarketingNav from "../../components/MarketingNav";
import SiteFooter from "../../components/SiteFooter";
import { SOCIAL_LINKS } from "../../lib/siteConfig";

export default function ContactPage() {
  return (
    <>
      <MarketingNav />
      <main className="min-h-[70dvh] bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-2xl">
          <h1 className="font-pace-heading text-2xl uppercase tracking-wide text-pace-blue sm:text-3xl">
            Contact
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            Questions, ideas, want your logo on here? Say hi:{" "}
            <a
              href="mailto:hello@pacecasso.com"
              className="font-semibold text-pace-blue underline-offset-2 hover:underline"
            >
              hello@pacecasso.com
            </a>
          </p>
          <p className="mt-3 text-sm leading-relaxed text-pace-muted">
            Follow along:{" "}
            {SOCIAL_LINKS.map((l, i) => (
              <span key={l.href}>
                {i > 0 ? " · " : null}
                <a href={l.href} target="_blank" rel="noopener noreferrer" className="pace-tap font-semibold text-pace-blue underline-offset-2 hover:underline">
                  {l.label}
                </a>
              </span>
            ))}
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
