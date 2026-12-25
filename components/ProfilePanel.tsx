"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { AddRunResult, SavedRun } from "../lib/profiles";
import { packRun, readRunFile } from "../lib/runFile";
import { kmAndMiles, runClock, runProblemText } from "../lib/runMessages";

type Me = { user: { name: string; passkeys: number } | null; runs: SavedRun[] };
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
        <strong>{forWhom}</strong> It works for 7 days. Anyone who has it can open the profile, so send it to one person only.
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

export default function ProfilePanel({ routes }: { routes: { id: string; title: string; km: number }[] }) {
  const [me, setMe] = useState<Me | null>(null);
  const [say, setSay] = useState<Say>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [opening, setOpening] = useState<{ token: string; name: string } | null>(null);
  const [myLink, setMyLink] = useState<string | null>(null);
  const [friend, setFriend] = useState("");
  const [friendLink, setFriendLink] = useState<{ name: string; link: string } | null>(null);
  const [routeId, setRouteId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [leaving, setLeaving] = useState<"sign-out" | "delete" | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/profile", { cache: "no-store" }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as (Me & { error?: string }) | null;
    if (res?.ok && body) setMe(body);
    else {
      setMe({ user: null, runs: [] });
      setSay({ ok: false, text: body?.error ?? LOST });
    }
  }, []);

  useEffect(() => {
    void load();
    const read = () => {
      const token = window.location.hash.match(/^#open=([\w-]+)$/)?.[1];
      if (!token) return;
      // out of the address bar, so it is not in a screenshot or the history
      window.history.replaceState(null, "", window.location.pathname);
      ask<{ name: string }>({ do: "link-look", link: token }).then(
        (r) => setOpening({ token, name: r.name }),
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

  const leave = (how: "sign-out" | "delete") =>
    act(async () => {
      await ask({ do: how });
      setMyLink(null);
      setFriendLink(null);
      setLeaving(null);
      return how === "delete" ? "Your profile and its runs are gone." : "You are signed out.";
    });

  const addRun = async () => {
    if (!routeId) throw new Error("Pick the route you ran first.");
    if (!file) throw new Error("Choose your run file first.");
    const r = await ask<AddRunResult>({ do: "add-run", routeId, points: packRun(await readRunFile(file)) });
    if (r.status === "failed") throw new Error(r.check.problems.map((p) => runProblemText(p, r.check)).join(" "));
    if (r.status === "run-used") throw new Error("This run is already on someone else's profile. Send in one you ran yourself.");
    if (r.status === "full") throw new Error("Your profile is full.");
    setFile(null);
    return r.status === "already" ? "This run was on your profile already." : "You ran it. It is on your profile.";
  };

  const status = (
    <div role="status" aria-live="polite">
      {say ? <p className={`mt-4 rounded-xl border-2 bg-pace-white p-4 text-sm ${say.ok ? "border-green-600" : "border-red-600"}`}>{say.text}</p> : null}
    </div>
  );
  const heading = "font-pace-heading text-3xl uppercase tracking-wide text-pace-blue sm:text-4xl break-words";

  if (!me) return <p className="text-sm text-pace-muted">Loading your profile...</p>;

  const openBox = opening ? (
    <Box title={`Open ${opening.name}'s profile?`}>
      <p className="mt-2 text-sm">
        {me.user ? `You are signed in as ${me.user.name}. Opening this one signs you out of that.` : "Someone sent you this private link. It signs you in on this device."}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          className="pace-btn-primary px-6 py-3 text-sm disabled:opacity-60"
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
          Open it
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
        <p className="mt-3 text-sm leading-relaxed">Keep the logos you ran and the rewards you earned in one place. No password, no email.</p>
        {status}
        {openBox}
        <Box title="Make a profile">
          <form
            className="mt-3"
            onSubmit={submit(async () => {
              await ask({ do: "create", name });
              setName("");
              return "Your profile is ready. Add Face ID, a fingerprint or your PIN below, so you can always get back.";
            })}
          >
            <label htmlFor="profile-name" className="block text-xs font-semibold">
              Your name
            </label>
            <input id="profile-name" required maxLength={40} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} className={input} />
            <div className="mt-3">
              <button type="submit" disabled={busy} className="pace-btn-primary px-6 py-3 text-sm disabled:opacity-60">
                Make my profile
              </button>
            </div>
          </form>
        </Box>
        <Box title="I already have one">
          <p className="mt-2 text-sm">Use the face, finger or PIN you set up. If you were sent a private link, open that instead.</p>
          <button type="button" disabled={busy} className={`${ghost} mt-3`} onClick={() => void signIn()}>
            Sign in
          </button>
        </Box>
      </>
    );

  const { user, runs } = me;
  const rewards = runs.filter((r) => r.reward).length;
  const stats = [
    [String(runs.length), runs.length === 1 ? "run" : "runs"],
    [(runs.reduce((s, r) => s + r.runM, 0) / 1000).toFixed(1), "km"],
    [String(rewards), rewards === 1 ? "reward" : "rewards"],
  ];
  return (
    <>
      <h1 className={heading}>{user.name}</h1>
      <dl className="mt-4 flex gap-8">
        {stats.map(([n, label]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-xs text-pace-muted">{label}</dt>
            <dd className="font-bebas text-3xl leading-none">{n}</dd>
          </div>
        ))}
      </dl>
      {status}
      {openBox}

      <Box title="My runs">
        {runs.length ? (
          <ul className="mt-3 divide-y divide-pace-line">
            {runs.map((r) => (
              <li key={`${r.routeId}-${r.at}`} className="py-3 text-sm">
                <strong>{r.title}</strong>
                <span className="block text-pace-muted">
                  {new Date(r.at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })} · {kmAndMiles(r.runM)}
                  {r.seconds ? ` · ${runClock(r.seconds)}` : ""}
                </span>
                {r.reward ? (
                  <span className="mt-1 block">
                    {r.reward.sponsor} {r.reward.practice ? "practice code" : "code"}: <span className="select-all font-mono font-bold">{r.reward.code}</span>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm">
            Nothing here yet. Pick a route in the{" "}
            <Link href="/gallery" className="text-pace-blue underline underline-offset-2">
              gallery
            </Link>{" "}
            or run for a{" "}
            <Link href="/rewards" className="text-pace-blue underline underline-offset-2">
              reward
            </Link>
            .
          </p>
        )}
      </Box>

      <Box title="Add a run">
        <p className="mt-2 text-sm">Ran a route from the gallery? Send in the recording. For a reward, use the Rewards page: that run lands here too.</p>
        <form className="mt-3 space-y-3" onSubmit={submit(addRun)}>
          <div>
            <label htmlFor="profile-route" className="block text-xs font-semibold">
              Which route?
            </label>
            <select id="profile-route" value={routeId} onChange={(e) => setRouteId(e.target.value)} className={input}>
              <option value="">Pick one</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}, {r.km} km
                </option>
              ))}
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
      </Box>

      <div className="mt-8 text-sm">
        {leaving ? (
          <div className="rounded-xl border-2 border-red-600 bg-pace-white p-4">
            <p>
              {leaving === "delete"
                ? "Delete this profile, its runs and its codes for good?"
                : user.passkeys
                  ? "Sign out on this device?"
                  : "You have not added Face ID, a fingerprint or a PIN. Without that or a private link you cannot get this profile back. Sign out anyway?"}
            </p>
            <div className="mt-3 flex gap-3">
              <button type="button" disabled={busy} className={ghost} onClick={() => void leave(leaving)}>
                {leaving === "delete" ? "Yes, delete it" : "Yes, sign out"}
              </button>
              <button type="button" className={ghost} onClick={() => setLeaving(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-6">
            <button type="button" className="underline underline-offset-2" onClick={() => setLeaving("sign-out")}>
              Sign out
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
