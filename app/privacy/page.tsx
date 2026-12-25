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
            A full privacy policy will be published before we collect personal data
            or run accounts at scale. For now, the app stores your create-flow
            draft in your browser only.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            Draw My Logo: the picture you upload is sent to us, because our computer draws the routes. If you give an
            email address there, it is used to tell you when they are ready.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            Rewards: the run you send in is checked on our server and then forgotten. We keep a scrambled fingerprint of
            the run (made from its start and finish) and of your email address, so that nobody can claim twice. We do not
            keep the address itself or where you ran.
          </p>
        </div>
      </main>
    </>
  );
}
