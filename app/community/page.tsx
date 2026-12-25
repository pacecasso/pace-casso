import type { Metadata } from "next";
import Link from "next/link";
import MarketingNav from "../../components/MarketingNav";
import { Avatar } from "../../components/PcrCard";
import { kv } from "../../lib/kv";
import { communityProfiles, type PublicProfile } from "../../lib/profiles";
import { kmAndMiles } from "../../lib/runMessages";

export const metadata: Metadata = {
  title: "Community",
  description: "Runners and the logos and pictures they ran through real streets.",
};

/** always read fresh: someone who makes their page private must be gone at once */
export const dynamic = "force-dynamic";

/**
 * Community: the PCR galleries people chose to make public (Ralph, Dec 25:
 * "people can run and save their own PCR galleries and then decide if they
 * want them public"). Nothing is sent in by email any more.
 */
export default async function CommunityPage() {
  const store = kv();
  const people: PublicProfile[] = store
    ? await communityProfiles(store).catch((e) => {
        console.error("community not read", e);
        return [];
      })
    : [];
  return (
    <>
      <MarketingNav />
      <main className="min-h-screen bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-3xl">
          <h1 className="font-pace-heading text-3xl uppercase tracking-wide text-pace-blue sm:text-4xl">Community</h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-pace-muted">
            Runners and their PCRs. A PCR is a PaceCasso route somebody really ran: we checked their recording against the streets.
          </p>

          <h2 className="mt-8 font-pace-heading text-xl uppercase tracking-wide">PCR galleries</h2>
          {people.length ? (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {people.map((p) => (
                <li key={p.slug}>
                  <Link
                    href={`/pcr/${p.slug}`}
                    className="flex items-center gap-4 rounded-xl border border-pace-line bg-pace-white p-4 transition hover:border-pace-blue"
                  >
                    <Avatar photo={p.photo} name={p.name} className="h-14 w-14 text-2xl" />
                    <span className="min-w-0 text-sm">
                      <strong className="block break-words">{p.name}</strong>
                      {p.city ? <span className="block text-pace-muted">{p.city}</span> : null}
                      <span className="block text-pace-muted">
                        {p.runs.length} {p.runs.length === 1 ? "PCR" : "PCRs"} · {kmAndMiles(p.runs.reduce((s, r) => s + r.runM, 0))}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 rounded-xl border border-pace-line bg-pace-white p-4 text-sm">Nobody has made their PCRs public yet. Yours could be the first.</p>
          )}

          <section className="mt-8 rounded-xl border border-pace-line bg-pace-white p-5">
            <h2 className="font-pace-heading text-xl uppercase tracking-wide">Start your own</h2>
            <p className="mt-2 text-sm leading-relaxed">
              Run any route from here: a brand&apos;s logo, one from the gallery, or your own drawing. Send in your recording and it goes on your
              profile. Only you see it, until you choose to make your PCRs public.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link href="/profile" className="pace-btn-primary px-6">
                My profile
              </Link>
              <Link href="/branded" className="pace-btn-ghost px-6">
                Pick a route
              </Link>
            </div>
          </section>

          <p className="mt-8 text-sm text-pace-muted">
            Something missing, or something here that should not be? Email{" "}
            <a href="mailto:hello@pacecasso.com" className="text-pace-blue underline underline-offset-2">
              hello@pacecasso.com
            </a>
            .
          </p>
        </div>
      </main>
    </>
  );
}
