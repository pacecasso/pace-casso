import Link from "next/link";
import BrandLogo from "./BrandLogo";
import InstallAppButton from "./InstallAppButton";

const CTA_CLASS =
  "pace-btn-primary order-2 shrink-0 rounded px-4 py-2 text-sm font-bold uppercase tracking-wide sm:px-6 sm:text-base lg:order-3";

/**
 * Same structure as `public/landing.html` nav: logo, centered links, yellow CTA.
 *
 * `cta` replaces the yellow button. /draw uses it: there "Start Creating" led
 * away to the /create city picker, which the Nov 11 reviewer took for a broken
 * link in the middle of uploading a logo.
 */
export default function MarketingNav({ cta }: { cta?: { href: string; label: string } }) {
  // fixed to the top on wide screens only: on a phone the two-row header is
  // 170 px, a quarter of the screen, and it covered the page while scrolling.
  // Not on /draw (the page that passes `cta`): there the 170 px bar hid the
  // top of the result maps on a laptop screen (Nov 24 blind review).
  return (
    <header className={`z-50 bg-pace-white shadow-sm ${cta ? "" : "lg:sticky lg:top-0"}`}>
      <div className="pace-app-nav flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <Link
          href="/landing.html"

          prefetch={false}
          className="inline-block shrink-0 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-pace-yellow focus-visible:ring-offset-2"
          aria-label="PaceCasso home"
        >
          <BrandLogo />
        </Link>
        {/* on a phone a seventh link would wrap the menu to a third row, so it sits beside the logo there */}
        <InstallAppButton className="order-1 ml-auto font-bebas text-[0.92rem] tracking-[0.08em] text-pace-blue sm:hidden" />
        <nav
          className="order-3 flex w-full flex-wrap items-center justify-center gap-x-[clamp(0.6rem,2.2vw,2rem)] gap-y-2 border-t border-pace-line pt-3 lg:order-1 lg:flex-1 lg:w-auto lg:border-t-0 lg:pt-0"
          aria-label="Main"
        >
          <Link
            href="/landing.html"

            prefetch={false}
            // not on a phone: six links wrapped to a third row, and the logo is the home link there
            className="max-sm:hidden! pace-nav-link font-bebas text-[0.92rem] tracking-[0.08em] text-pace-ink transition hover:text-pace-yellow sm:text-[1.05rem] sm:tracking-[0.12em]"
          >
            Home
          </Link>
          {/* Nov 24 review 6: the logo upload was reachable only from a button below the fold */}
          <Link
            href="/draw"
            className="pace-nav-link font-bebas text-[0.92rem] tracking-[0.08em] text-pace-ink transition hover:text-pace-yellow sm:text-[1.05rem] sm:tracking-[0.12em]"
          >
            Draw My Logo
          </Link>
          <Link
            href="/gallery"
            className="pace-nav-link font-bebas text-[0.92rem] tracking-[0.08em] text-pace-ink transition hover:text-pace-yellow sm:text-[1.05rem] sm:tracking-[0.12em]"
          >
            Gallery
          </Link>
          <Link
            href="/how"
            className="pace-nav-link font-bebas text-[0.92rem] tracking-[0.08em] text-pace-ink transition hover:text-pace-yellow sm:text-[1.05rem] sm:tracking-[0.12em]"
          >
            How It Works
          </Link>
          <Link
            href="/community"
            className="pace-nav-link font-bebas text-[0.92rem] tracking-[0.08em] text-pace-ink transition hover:text-pace-yellow sm:text-[1.05rem] sm:tracking-[0.12em]"
          >
            Community
          </Link>
          <Link
            href="/help"
            className="pace-nav-link font-bebas text-[0.92rem] tracking-[0.08em] text-pace-ink transition hover:text-pace-yellow sm:text-[1.05rem] sm:tracking-[0.12em]"
          >
            Help
          </Link>
          <InstallAppButton className="max-sm:hidden! pace-nav-link font-bebas text-[0.92rem] tracking-[0.08em] text-pace-blue transition hover:text-pace-yellow sm:text-[1.05rem] sm:tracking-[0.12em]" />
        </nav>
        {cta ? (
          // a plain link: the full page load also clears a half-made upload on the same page
          <a href={cta.href} className={CTA_CLASS}>
            {cta.label}
          </a>
        ) : (
          /* ?new=1 — "Start Creating" always begins a clean design, never
             drops the user back into a half-finished draft. */
          <Link href="/create?new=1" className={CTA_CLASS}>
            Start Creating
          </Link>
        )}
      </div>
    </header>
  );
}
