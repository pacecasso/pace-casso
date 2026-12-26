import MarketingNav from "../../components/MarketingNav";
import { mailOn } from "../../lib/mail";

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
            PaceCasso is still small and in testing. This page says in plain words what we keep today; a full privacy policy will follow.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            <strong className="text-pace-ink">Draw My Logo.</strong> The picture you upload is sent to us, because our computer draws the routes. We keep a copy of it on that computer to improve the drawings, for now without an end date. We do not publish it. The results page can be opened by anyone who has its link, for 60 days. To have a picture removed, email <a href="mailto:hello@pacecasso.com" className="text-pace-blue underline underline-offset-2">hello@pacecasso.com</a>.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            <strong className="text-pace-ink">Sketching on the map.</strong> Your sketch is saved in your browser. To place it on streets, its shape is sent to our server and to Mapbox, which does the street directions. If you use a photo there, or ask for placement ideas, the picture may also be sent to an AI service to look at it.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            <strong className="text-pace-ink">Rewards.</strong> The run you send in is checked on our server and then forgotten. We keep scrambled fingerprints of the run (made from its start and finish, and from some of its points on the brand&apos;s route) and of your email address, so that nobody can claim twice. We do not keep the address itself or the recording.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            <strong className="text-pace-ink">Profiles.</strong> We keep what you type in: your name and, if you add them, your picture, email address and home city. For each run you add we keep which route it was, the date, distance and time, and any reward code. We also keep the routes you save from your own drawings. We do not keep the recording. One cookie keeps you signed in. Your face, fingerprint and PIN never leave your device; we only get a key that proves it is you.
          </p>
          {mailOn() ? (
            <p className="mt-4 text-sm leading-relaxed text-pace-muted">
              <strong className="text-pace-ink">Email.</strong> If you ask for a message when a drawing is ready, we use your address for that one message and then remove it from the drawing. The address in your profile is only used to send you a link back in when you ask for one. We do not send advertising. Our email, both ways, goes through a company called Resend, which keeps its own record of messages for a while.
            </p>
          ) : null}
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            <strong className="text-pace-ink">What others can see.</strong> Nothing on your profile, unless you make your PCRs public. Then anyone can see your name, picture, home city, and the routes you ran with their dates and distances. Your email, your codes and your times are never shown. You can hide single runs or make everything private again at any time.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-pace-muted">
            Delete my profile, on your profile page, removes all of this except the scrambled fingerprints that stop a run from being used twice for a reward.
          </p>
        </div>
      </main>
    </>
  );
}
