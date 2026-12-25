import MarketingNav from "../../components/MarketingNav";

export default function PrivacyPage() {
  return (
    <>
      <MarketingNav />
      <main className="min-h-screen bg-pace-warm px-[clamp(1rem,4vw,2.5rem)] py-10 font-dm text-pace-ink">
        <div className="mx-auto max-w-2xl">
          <h1 className="font-pace-heading text-2xl uppercase tracking-wide text-pace-blue sm:text-3xl">
            Privacy
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            A full privacy policy will be published before we run accounts at
            scale. The routes you sketch stay in your browser.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            Draw My Logo: the picture you upload is sent to us, because our computer draws the routes.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            Rewards: the run you send in is checked on our server and then forgotten. We keep a scrambled fingerprint of
            the run (made from its start and finish) and of your email address, so that nobody can claim twice. We do not
            keep the address itself or where you ran.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            Profiles: we keep the name you type, and for each run you add which route it was, the date, distance and time,
            and any reward code. We do not keep the recording. One cookie keeps you signed in. Your face, fingerprint and
            PIN never leave your device; we only get a key that proves it is you. Delete my profile, on your profile page,
            removes all of this except the scrambled fingerprints that stop a run from being used twice.
          </p>
        </div>
      </main>
    </>
  );
}
