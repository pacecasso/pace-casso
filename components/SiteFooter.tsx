import Link from "next/link";
import { SOCIAL_LINKS } from "../lib/siteConfig";

const PAGES = [
  ["/gallery", "Gallery"],
  ["/how", "How it works"],
  ["/community", "Community"],
  ["/help", "Help"],
  ["/privacy", "Privacy"],
  ["/contact", "Contact"],
] as const;
const link = "pace-tap font-bebas tracking-[0.14em] text-pace-ink transition hover:text-pace-yellow";

/** The same footer on every page. public/landing.html has its own copy. */
export default function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-pace-line bg-pace-warm px-[clamp(1.25rem,4vw,2.5rem)] py-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-center font-dm text-xs text-pace-muted">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-x-4 gap-y-2">
        {PAGES.map(([href, label]) => (
          <Link key={href} href={href} className={link}>
            {label}
          </Link>
        ))}
        {SOCIAL_LINKS.map((l) => (
          <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className={link}>
            {l.label}
          </a>
        ))}
      </div>
      <p className="mt-3">© PaceCasso · Design. Run. Repeat.</p>
    </footer>
  );
}
