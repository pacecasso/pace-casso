import MarketingNav from "../../components/MarketingNav";
import SiteFooter from "../../components/SiteFooter";
import { mailOn } from "../../lib/mail";

export default function PrivacyPage() {
  return (
    <>
      <MarketingNav />
      <main className="min-h-[70dvh] bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-2xl">
          <h1 className="font-pace-heading text-2xl uppercase tracking-wide text-pace-blue sm:text-3xl">
            Privacy
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            We&apos;re small and still testing. Here&apos;s what we keep, in plain words. A full policy will follow.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            <strong className="text-pace-ink">Pictures you upload.</strong>{" "}Your picture goes to our computer, which draws the route. We keep a copy to get better at it, with no end date for now, and never publish it. Anyone with the link can open your results page, for 60 days. Want a picture gone? Email <a href="mailto:hello@pacecasso.com" className="text-pace-blue underline underline-offset-2">hello@pacecasso.com</a>.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            <strong className="text-pace-ink">Sketching on the map.</strong>{" "}Your sketch stays in your browser. Its shape goes to our server and to Mapbox, for street directions. Photos and placement ideas may also go to an AI service.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            <strong className="text-pace-ink">Rewards.</strong>{" "}We check your run, then forget it. We keep scrambled fingerprints of the run (its start, finish and some points on the route) and of your email, so nobody claims twice. Not the recording, not the address.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            <strong className="text-pace-ink">Profiles.</strong>{" "}We keep your name and, if you add them, your picture, email and city. For each run: the route, date, distance, time and any reward code, but not the recording. Also the drawings you save. One cookie keeps you signed in. Your face, fingerprint and PIN never leave your device. We only get a key that proves it&apos;s you.
          </p>
          {mailOn() ? (
            <p className="mt-4 text-sm leading-relaxed text-pace-muted">
              <strong className="text-pace-ink">Email.</strong>{" "}Ask us to email you when a drawing is ready and we send that one message, then remove your address from the drawing. Your profile address is only for sending you a link back in when you ask. No ads. Our email, both ways, goes through a company called Resend, which keeps its own record for a while.
            </p>
          ) : null}
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            <strong className="text-pace-ink">What others can see.</strong>{" "}Nothing, unless you go public. Then: your name, picture, city, and the routes you ran with dates and distances. Never your email, codes or times. Hide a run or go private again any time.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            Hit Delete my profile and your profile, runs and codes are gone. Only the scrambled fingerprints stay, so a run can&apos;t be used twice. Pictures you uploaded to draw are separate: email us and we&apos;ll remove them.
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
