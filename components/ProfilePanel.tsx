"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { AddRunResult, OwnRoute, SavedRun } from "../lib/profiles";
import { packRun, readRunFile } from "../lib/runFile";
import { kmAndMiles, runClock, runProblemText } from "../lib/runMessages";
import { formatDistance } from "../lib/runnerProfile";
import { editedPoints } from "../lib/editedRoutes";
import { canShareGpx, saveFile, shareRouteFile } from "../lib/handOver";
import { routeFile } from "../lib/routeFile";
import PcrCard, { Avatar } from "./PcrCard";
import SharePcr from "./SharePcr";
import ProfileForm, { type Details } from "./ProfileForm";

type Me = {
  mail?: boolean;
  user: { name: string; email?: string; city?: string; photo: string | null; slug?: string; shown: boolean; passkeys: number } | null;
  runs: SavedRun[];
  /** routes from their own drawings */
  routes: OwnRoute[];
  /** friends they set up who have not opened their link yet */
  friends: { id: string; name: string }[];
};
type Say = { ok: boolean; text: string } | null;

const LOST = "We could not reach the site. Check your connection and try again.";

async function ask<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const reply = (await res?.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res?.ok || !reply) throw new Error(reply?.error ?? LOST);
  return reply;
}

/** what a passkey prompt that was closed or failed means to the person */
function passkeyError(e: unknown): string {
  const name = e instanceof Error ? e.name : "";
  if (name === "NotAllowedError" || name === "AbortError") return "Nothing happened: the prompt was closed or timed out. You can try again.";
  if (name === "InvalidStateError") return "This device is already set up.";
  return e instanceof Error ? e.message : LOST;
}

const input = "mt-1 w-full max-w-sm rounded border border-pace-line bg-pace-white px-3 py-2 text-base";
const ghost = "pace-btn-ghost pace-btn-ghost--sm disabled:opacity-60";

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6 rounded-xl border border-pace-line bg-pace-white p-4 shadow-sm sm:p-6">
      <h2 className="font-pace-heading text-xl uppercase tracking-wide">{title}</h2>
      {children}
    </section>
  );
}

function PrivateLink({ link, forWhom }: { link: string; forWhom: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3 rounded border-l-2 border-pace-yellow bg-pace-warm px-3 py-3 text-sm">
      <p>
        <strong>{forWhom}</strong> To try it yourself, use a private (incognito) window. It works for 7 days. Anyone who has it can open the profile, so send it to one person only.
      </p>
      <p className="mt-2 select-all break-all font-mono text-xs">{link}</p>
      <button
        type="button"
        className={`${ghost} mt-3`}
        onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true), () => setCopied(false))}
      >
        {copied ? "Copied" : "Copy the link"}
      </button>
    </div>
  );
}

const fileOf = (r: OwnRoute, kind: "gpx" | "tcx") => routeFile(r.points, r.title, r.km, kind);

export default function ProfilePanel({ routes }: { routes: { id: string; title: string; km: number }[] }) {
  const [me, setMe] = useState<Me | null>(null);
  const [say, setSay] = useState<Say>(null);
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState<{ job: string; index: number } | null>(null);
  const [saveTitle, setSaveTitle] = useState("");
  const [gpxShares, setGpxShares] = useState(false);
  useEffect(() => setGpxShares(canShareGpx()), []);
  const [copied, setCopied] = useState(false);
  const [opening, setOpening] = useState<{ token: string; name: string; mine: boolean } | null>(null);
  const [myLink, setMyLink] = useState<string | null>(null);
  const [mailTo, setMailTo] = useState("");
  const [friend, setFriend] = useState("");
  const [friendLink, setFriendLink] = useState<{ name: string; link: string } | null>(null);
  const [routeId, setRouteId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [leaving, setLeaving] = useState<"sign-out" | "sign-out-everywhere" | "delete" | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/profile", { cache: "no-store" }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as (Me & { error?: string }) | null;
    if (res?.ok && body) {
      setMe(body);
      setLost(false);
      return;
    }
    // never pretend nobody is signed in: making a profile then would shut them out of the one they have
    setLost(true);
    setSay({ ok: false, text: body?.error ?? LOST });
  }, []);

  useEffect(() => {
    void load();
    const read = () => {
      const drawn = window.location.hash.match(/^#save=([0-9a-f]{32})-(\d)$/);
      if (drawn) setSaving({ job: drawn[1], index: Number(drawn[2]) });
      const token = window.location.hash.match(/^#open=([\w-]+)$/)?.[1];
      if (!token) return;
      // out of the address bar, so it is not in a screenshot or the history
      window.history.replaceState(null, "", window.location.pathname);
      ask<{ name: string; mine: boolean }>({ do: "link-look", link: token }).then(
        (r) => setOpening({ token, ...r }),
        (e: Error) => setSay({ ok: false, text: e.message }),
      );
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [load]);

  async function act(work: () => Promise<string | null>, words: (e: unknown) => string = (e) => (e instanceof Error ? e.message : LOST)) {
    setBusy(true);
    setSay(null);
    try {
      const text = await work();
      await load();
      if (text) setSay({ ok: true, text });
    } catch (e) {
      setSay({ ok: false, text: words(e) });
    } finally {
      setBusy(false);
    }
  }
  const submit = (work: () => Promise<string | null>) => (e: FormEvent) => {
    e.preventDefault();
    void act(work);
  };

  const addPasskey = () =>
    act(async () => {
      const { startRegistration } = await import("@simplewebauthn/browser");
      const optionsJSON = await ask<Parameters<typeof startRegistration>[0]["optionsJSON"]>({ do: "add-passkey-options" });
      await ask({ do: "add-passkey", reply: await startRegistration({ optionsJSON }) });
      return "Done. Next time you can sign in with your face, finger or PIN.";
    }, passkeyError);

  const signIn = () =>
    act(async () => {
      const { startAuthentication } = await import("@simplewebauthn/browser");
      const optionsJSON = await ask<Parameters<typeof startAuthentication>[0]["optionsJSON"]>({ do: "sign-in-options" });
      await ask({ do: "sign-in", reply: await startAuthentication({ optionsJSON }) });
      return null;
    }, passkeyError);

  const leave = (how: "sign-out" | "sign-out-everywhere" | "delete") =>
    act(async () => {
      await ask({ do: how });
      setMyLink(null);
      setFriendLink(null);
      setLeaving(null);
      return how === "delete"
        ? "Your profile and its runs are gone."
        : how === "sign-out"
          ? "You are signed out."
          : "Every other phone and computer is signed out, and your old private link no longer works.";
    });

  const addRun = async () => {
    if (!routeId) throw new Error("Pick the route you ran first.");
    if (!file) throw new Error("Choose your run file first.");
    const r = await ask<AddRunResult>({ do: "add-run", routeId, points: packRun(await readRunFile(file)) });
    if (r.status === "failed") throw new Error(r.check.problems.map((p) => runProblemText(p, r.check)).join(" "));
    if (r.status === "run-used") throw new Error("This run is already on someone else's profile. Send in one you ran yourself.");
    if (r.status === "full") throw new Error("Your profile is full.");
    setFile(null);
    return r.status === "already" ? "This run was on your profile already." : "You ran it. It is one of your PCRs now.";
  };

  const status = (
    <div role="status" aria-live="polite">
      {say ? <p className={`mt-4 rounded-xl border-2 bg-pace-white p-4 text-sm ${say.ok ? "border-green-600" : "border-red-600"}`}>{say.text}</p> : null}
    </div>
  );
  const heading = "font-pace-heading text-3xl uppercase tracking-wide text-pace-blue sm:text-4xl break-words";

  if (!me)
    return lost ? (
      <>
        <h1 className={heading}>My profile</h1>
        {status}
        <button
          type="button"
          className={`${ghost} mt-4`}
          onClick={() => {
            setSay(null);
            setLost(false);
            void load();
          }}
        >
          Try again
        </button>
      </>
    ) : (
      <p className="text-sm text-pace-muted">Loading your profile...</p>
    );

  const risky = me.user && !me.user.passkeys && opening && !opening.mine;

  const openBox = opening ? (
    <Box title={`Open ${opening.name}'s profile?`}>
      <p className="mt-2 text-sm">
        {opening.mine
          ? "This is your own profile, and you are signed in already."
          : me.user
            ? `You are signed in as ${me.user.name}. Opening this one signs you out of that.`
            : "Someone sent you this private link. It signs you in on this device."}
      </p>
      {risky ? (
        <p className="mt-3 rounded border-l-2 border-red-600 bg-pace-warm px-3 py-2 text-sm">
          <strong>You could lose your own profile.</strong> You have not added Face ID, a fingerprint or a PIN to it, so there may be no way
          back. Press No thanks and add one first, or open this link in a private (incognito) window.
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          className={risky ? ghost : "pace-btn-primary px-6 py-3 text-sm disabled:opacity-60"}
          onClick={() =>
            void act(async () => {
              await ask({ do: "link-open", link: opening.token });
              setOpening(null);
              setMyLink(null);
              setFriendLink(null);
              return "You are in. Add Face ID, a fingerprint or your PIN below, so you can always get back.";
            })
          }
        >
          {risky ? "Open it anyway" : "Open it"}
        </button>
        <button type="button" className={ghost} onClick={() => setOpening(null)}>
          No thanks
        </button>
      </div>
    </Box>
  ) : null;

  if (!me.user)
    return (
      <>
        <h1 className={heading}>My profile</h1>
        <p className="mt-3 text-sm leading-relaxed">Keep your PCRs in one place. A PCR is a PaceCasso route you ran: a brand&apos;s logo, one from the gallery, or your own drawing. No password.</p>
        {status}
        {openBox}
        {saving ? <p className="mt-4 text-sm font-semibold">Make a profile or sign in, and we will save your route to it.</p> : null}
        <Box title="Make a profile">
          <ProfileForm
            start={{ name: "", email: "", city: "" }}
            startPhoto={null}
            busy={busy}
            button="Make my profile"
            mail={Boolean(me.mail)}
            onSave={(d: Details) =>
              void act(async () => {
                const { photo, ...rest } = d;
                await ask({ do: "create", ...rest });
                if (photo) await ask({ do: "update", ...d });
                return "Your profile is ready. Add Face ID, a fingerprint or your PIN below, so you can always get back.";
              })
            }
          />
        </Box>
        <Box title="I already have one">
          <p className="mt-2 text-sm">Use the face, finger or PIN you set up. If you were sent a private link, open that instead.</p>
          <button type="button" disabled={busy} className={`${ghost} mt-3`} onClick={() => void signIn()}>
            Sign in
          </button>
          {me.mail ? (
            <form
              className="mt-5 border-t border-pace-line pt-4"
              onSubmit={submit(async () => {
                await ask({ do: "mail-link", email: mailTo });
                setMailTo("");
                return "If a profile has that address, a link is on its way. It works for one hour. Look in your spam folder too.";
              })}
            >
              <label htmlFor="mail-link" className="block text-sm">
                New phone, or that does not work? Get a link by email, if you put your address in your profile.
              </label>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <input
                  id="mail-link"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={mailTo}
                  onChange={(e) => setMailTo(e.target.value)}
                  className="w-full max-w-xs rounded border border-pace-line bg-pace-white px-3 py-2 text-base"
                />
                <button type="submit" disabled={busy} className={ghost}>
                  Email me a link
                </button>
              </div>
            </form>
          ) : null}
        </Box>
      </>
    );

  const { user, runs, routes: mine, friends } = me;
  const rewards = runs.filter((r) => r.reward).length;
  const meters = runs.reduce((sum, r) => sum + r.runM, 0);
  const stats = [
    [String(runs.length), runs.length === 1 ? "PCR" : "PCRs"],
    [(meters / 1000).toFixed(1), "km"],
    [(meters / 1609.344).toFixed(1), "miles"],
    [String(rewards), rewards === 1 ? "reward" : "rewards"],
  ];
  const page = user.slug ? `${window.location.origin}/pcr/${user.slug}` : "";
  const share = async () => {
    // a phone opens its share sheet; anything else gets the link copied
    if (navigator.share) {
      await navigator.share({ title: `${user.name}'s PCRs on PaceCasso`, url: page }).catch(() => undefined);
      return;
    }
    await navigator.clipboard?.writeText(page).then(() => setCopied(true), () => setCopied(false));
  };
  return (
    <>
      <div className="flex items-center gap-4">
        <Avatar photo={user.photo} name={user.name} className="h-20 w-20 text-4xl sm:h-24 sm:w-24" />
        <div className="min-w-0">
          <h1 className={heading}>{user.name}</h1>
          {user.city ? <p className="text-sm text-pace-muted">{user.city}</p> : null}
          {editing ? null : (
            <button type="button" className="mt-1 text-sm text-pace-blue underline underline-offset-2" onClick={() => setEditing(true)}>
              Edit my profile
            </button>
          )}
        </div>
      </div>
      <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
        {stats.map(([n, label]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-xs text-pace-muted">{label}</dt>
            <dd className="font-bebas text-3xl leading-none">{n}</dd>
          </div>
        ))}
      </dl>
      {status}
      {openBox}

      {editing ? (
        <Box title="Edit my profile">
          <ProfileForm
            start={{ name: user.name, email: user.email ?? "", city: user.city ?? "" }}
            startPhoto={user.photo}
            mail={Boolean(me.mail)}
            busy={busy}
            button="Save"
            onCancel={() => setEditing(false)}
            onSave={(d) =>
              void act(async () => {
                await ask({ do: "update", ...d });
                setEditing(false);
                return "Saved.";
              })
            }
          />
        </Box>
      ) : null}

      {saving ? (
        <Box title="Save this route">
          <p className="mt-2 text-sm">Keep the route you drew here. After you run it, send in the recording and it becomes a PCR.</p>
          <form
            className="mt-3"
            onSubmit={submit(async () => {
              // their own version of it, when they changed it on the drawing page
              await ask({ do: "save-route", ...saving, title: saveTitle, points: editedPoints(`${saving.job}-${saving.index}`) ?? undefined });
              setSaving(null);
              setSaveTitle("");
              window.history.replaceState(null, "", window.location.pathname);
              return "Saved. You find it under Routes to run.";
            })}
          >
            <label htmlFor="save-title" className="block text-xs font-semibold">
              What is it called?
            </label>
            <input id="save-title" required maxLength={40} autoComplete="off" placeholder="My logo" value={saveTitle} onChange={(e) => setSaveTitle(e.target.value)} className={input} />
            <div className="mt-3 flex gap-3">
              <button type="submit" disabled={busy} className="pace-btn-primary px-6 py-3 text-sm disabled:opacity-60">
                Save it
              </button>
              <button type="button" className={ghost} onClick={() => setSaving(null)}>
                Cancel
              </button>
            </div>
          </form>
        </Box>
      ) : null}

      <Box title="My PCRs">
        <p className="mt-1 text-xs text-pace-muted">PCR = PaceCasso route: one you ran, checked against your recording.</p>
        {runs.length ? (
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {runs.map((r) => (
              <PcrCard key={r.key} run={{ ...r, sponsor: r.reward?.sponsor }} extra={r.seconds ? runClock(r.seconds) : undefined} dim={user.shown && r.hidden}>
                {r.reward ? (
                  <span className="mt-1 text-xs">
                    {r.reward.practice ? "Practice code" : "Code"}: <span className="block select-all whitespace-nowrap font-mono font-bold">{r.reward.code}</span>
                  </span>
                ) : null}
                <SharePcr run={r} />
                {user.shown ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="mt-2 self-start text-left text-xs text-pace-blue underline underline-offset-2"
                    onClick={() =>
                      void act(async () => {
                        await ask({ do: "hide-run", key: r.key, hidden: !r.hidden });
                        return null;
                      })
                    }
                  >
                    {r.hidden ? "Hidden. Show it" : "Hide from my public page"}
                  </button>
                ) : null}
              </PcrCard>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm">
            Nothing here yet. Pick a{" "}
            <Link href="/branded" className="text-pace-blue underline underline-offset-2">
              brand&apos;s logo
            </Link>
            , a route from the{" "}
            <Link href="/gallery" className="text-pace-blue underline underline-offset-2">
              gallery
            </Link>
            , or{" "}
            <Link href="/draw" className="text-pace-blue underline underline-offset-2">
              draw your own
            </Link>
            .
          </p>
        )}
      </Box>

      <Box title="Share my PCRs">
        {user.shown ? (
          <>
            <p className="mt-2 text-sm">
              <strong>Your PCR gallery is public.</strong> Anyone can see your picture, name, home city and PCRs with their dates and
              distances{runs.length ? ", and it is listed on Community" : ". It is listed on Community once you have a PCR"}. Your email and your codes stay private.
            </p>
            <p className="mt-2 break-all text-sm">
              <Link href={`/pcr/${user.slug}`} className="text-pace-blue underline underline-offset-2">
                {page.replace(/^https?:\/\//, "")}
              </Link>
            </p>
          </>
        ) : (
          <p className="mt-2 text-sm">
            <strong>Only you can see your PCRs.</strong> Make them public to get a page you can share. It shows your picture, name, home city and PCRs
            with their dates and distances, and Community links to it. Your email and your codes stay private.
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-3">
          {user.shown ? (
            <button type="button" className="pace-btn-primary px-6 py-3 text-sm" onClick={() => void share()}>
              {copied ? "Link copied" : "Share my page"}
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy}
            className={user.shown ? ghost : "pace-btn-primary px-6 py-3 text-sm disabled:opacity-60"}
            onClick={() =>
              void act(async () => {
                setCopied(false);
                await ask({ do: "show", shown: !user.shown });
                return null;
              })
            }
          >
            {user.shown ? "Make it private" : "Make my PCRs public"}
          </button>
        </div>
      </Box>

      {mine.length ? (
        <Box title="Routes to run">
          <p className="mt-2 text-sm">Your own drawings. Download one, run it, then add the run below.</p>
          <ul className="mt-3 divide-y divide-pace-line">
            {mine.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span>
                  <strong className="block break-words">{r.title}</strong>
                  <span className="text-pace-muted">{formatDistance(r.km, "km")}</span>
                </span>
                <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <button type="button" className={ghost} onClick={() => saveFile(fileOf(r, "gpx"))}>
                    Download GPX
                  </button>
                  <button type="button" className={ghost} onClick={() => saveFile(fileOf(r, "tcx"))}>
                    Garmin file
                  </button>
                  {gpxShares ? (
                    <button type="button" className={ghost} onClick={() => void shareRouteFile(fileOf(r, "gpx"))}>
                      Share GPX
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Remove ${r.title}`}
                    className="underline underline-offset-2"
                    onClick={() =>
                      void act(async () => {
                        await ask({ do: "remove-route", id: r.id });
                        return "Removed. PCRs you already ran stay.";
                      })
                    }
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </Box>
      ) : null}

      <Box title="Add a PCR">
        <p className="mt-2 text-sm">Ran a route? Send in the recording: branded, gallery or your own drawing. For a reward, use the Rewards page: that run lands here too.</p>
        <form className="mt-3 space-y-3" onSubmit={submit(addRun)}>
          <div>
            <label htmlFor="profile-route" className="block text-xs font-semibold">
              Which route?
            </label>
            <select id="profile-route" value={routeId} onChange={(e) => setRouteId(e.target.value)} className={input}>
              <option value="">Pick one</option>
              {[
                { label: "My own drawings", list: mine },
                { label: "Branded and gallery", list: routes },
              ].map(({ label, list }) =>
                list.length ? (
                  <optgroup key={label} label={label}>
                    {list.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}, {formatDistance(r.km, "km")}
                      </option>
                    ))}
                  </optgroup>
                ) : null,
              )}
            </select>
          </div>
          <div>
            <label htmlFor="profile-file" className={`${ghost} inline-block cursor-pointer`}>
              {file ? "Choose another file" : "Choose your run"}
            </label>
            {/* no accept list: phones grey out .gpx files they do not know */}
            <input
              id="profile-file"
              type="file"
              className="sr-only"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            {file ? <span className="ml-3 break-all text-xs text-pace-muted">{file.name}</span> : null}
          </div>
          <button type="submit" disabled={busy} className="pace-btn-primary px-6 py-3 text-sm disabled:opacity-60">
            {busy ? "One moment..." : "Check my run"}
          </button>
        </form>
      </Box>

      <Box title="Getting back in">
        <p className="mt-2 text-sm">
          {user.passkeys
            ? "You can sign in with your face, finger or PIN on the device where you set it up, and often on your other devices with the same account."
            : "This browser remembers you, but nothing else does yet. Add your face, finger or PIN so you cannot lose this profile."}
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" disabled={busy} className={ghost} onClick={() => void addPasskey()}>
            {user.passkeys ? "Add this device too" : "Add Face ID, fingerprint or PIN"}
          </button>
          <button
            type="button"
            disabled={busy}
            className={ghost}
            onClick={() =>
              void act(async () => {
                setMyLink((await ask<{ link: string }>({ do: "make-link" })).link);
                return null;
              })
            }
          >
            Open it on another device
          </button>
        </div>
        {myLink ? <PrivateLink link={myLink} forWhom="This private link opens your profile on another phone or computer." /> : null}
      </Box>

      <Box title="Set up a friend">
        <p className="mt-2 text-sm">Make a profile for someone else and send them the link. You stay signed in as yourself.</p>
        <form
          className="mt-3"
          onSubmit={submit(async () => {
            setFriendLink(await ask<{ name: string; link: string }>({ do: "create-friend", name: friend }));
            setFriend("");
            return null;
          })}
        >
          <label htmlFor="friend-name" className="block text-xs font-semibold">
            Their name
          </label>
          <input id="friend-name" required maxLength={40} autoComplete="off" value={friend} onChange={(e) => setFriend(e.target.value)} className={input} />
          <div className="mt-3">
            <button type="submit" disabled={busy} className={ghost}>
              Make their profile
            </button>
          </div>
        </form>
        {friendLink ? (
          <PrivateLink key={friendLink.link} link={friendLink.link} forWhom={`${friendLink.name}'s profile is ready. This is their private link; we show it only once.`} />
        ) : null}
        {friends.length ? (
          <div className="mt-4 border-t border-pace-line pt-3 text-sm">
            <p>Not opened yet. If a link ran out, make a new one:</p>
            <ul className="mt-2 space-y-2">
              {friends.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-3">
                  <strong className="break-words">{f.name}</strong>
                  <button
                    type="button"
                    disabled={busy}
                    className="text-pace-blue underline underline-offset-2"
                    onClick={() =>
                      void act(async () => {
                        setFriendLink(await ask<{ name: string; link: string }>({ do: "friend-link", id: f.id }));
                        return null;
                      })
                    }
                  >
                    New link
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Box>

      <div className="mt-8 text-sm">
        {leaving ? (
          <div className="rounded-xl border-2 border-red-600 bg-pace-white p-4">
            <p>
              {leaving === "delete"
                ? "Delete this profile, its PCRs, its public page and its codes for good?"
                : leaving === "sign-out-everywhere"
                  ? "Sign out every other phone and computer? You stay signed in here."
                  : user.passkeys
                  ? "Sign out on this device?"
                  : "You have not added Face ID, a fingerprint or a PIN. Without that or a private link you cannot get this profile back. Sign out anyway?"}
            </p>
            <div className="mt-3 flex gap-3">
              <button type="button" disabled={busy} className={ghost} onClick={() => void leave(leaving)}>
                {leaving === "delete" ? "Yes, delete it" : "Yes, sign out"}
              </button>
              <button type="button" autoFocus className={ghost} onClick={() => setLeaving(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <button type="button" className="underline underline-offset-2" onClick={() => setLeaving("sign-out")}>
              Sign out
            </button>
            <button type="button" className="underline underline-offset-2" onClick={() => setLeaving("sign-out-everywhere")}>
              Sign out my other devices
            </button>
            <button type="button" className="text-red-700 underline underline-offset-2" onClick={() => setLeaving("delete")}>
              Delete my profile
            </button>
          </div>
        )}
      </div>
    </>
  );
}
