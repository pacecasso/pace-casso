import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { Kv } from "./kv";
import { getUser, passkeyKey, saveUser, type User } from "./profiles";

/** Passkeys: the phone or computer keeps the secret, we keep the public half. */

type RegistrationReply = Parameters<typeof verifyRegistrationResponse>[0]["response"];
type SignInReply = Parameters<typeof verifyAuthenticationResponse>[0]["response"];
export type Site = { origin: string; rpID: string };

/** a passkey belongs to a domain: ours, or a local copy of the site while building it */
export function siteOf(origin: string | null): Site | null {
  if (origin === "https://www.pacecasso.com" || origin === "https://pacecasso.com") return { origin, rpID: "pacecasso.com" };
  if (process.env.NODE_ENV !== "production" && origin && /^http:\/\/localhost(:\d+)?$/.test(origin)) return { origin, rpID: "localhost" };
  return null;
}

const MAX_PASSKEYS = 10;
const challengeKey = (c: string) => `profile:challenge:${c}`;
/** each challenge works once, within five minutes, and only for what it was made for */
const usedFor = (kv: Kv, purpose: string) => async (c: string) => (await kv.take(challengeKey(c))) === purpose;

export async function addOptions(kv: Kv, site: Site, user: User) {
  const options = await generateRegistrationOptions({
    rpName: "PaceCasso",
    rpID: site.rpID,
    userName: user.name,
    userDisplayName: user.name,
    userID: new TextEncoder().encode(user.id),
    excludeCredentials: user.passkeys.map((p) => ({ id: p.id, transports: p.transports })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  await kv.set(challengeKey(options.challenge), `add:${user.id}`, 300);
  return options;
}

export async function addPasskey(kv: Kv, site: Site, user: User, reply: unknown): Promise<boolean> {
  if (user.passkeys.length >= MAX_PASSKEYS) return false;
  const response = reply as RegistrationReply;
  const v = await verifyRegistrationResponse({
    response,
    expectedChallenge: usedFor(kv, `add:${user.id}`),
    expectedOrigin: site.origin,
    expectedRPID: site.rpID,
  }).catch(() => null);
  if (!v?.verified) return false;
  const c = v.registrationInfo.credential;
  if (!(await kv.setNew(passkeyKey(c.id), user.id))) return false;
  const passkey = {
    id: c.id,
    publicKey: Buffer.from(c.publicKey).toString("base64url"),
    counter: c.counter,
    transports: c.transports as string[] | undefined,
    added: Date.now(),
  };
  await saveUser(kv, { ...user, passkeys: [...user.passkeys, passkey] });
  return true;
}

export async function signInOptions(kv: Kv, site: Site) {
  const options = await generateAuthenticationOptions({ rpID: site.rpID, userVerification: "required" });
  await kv.set(challengeKey(options.challenge), "sign-in", 300);
  return options;
}

export async function signIn(kv: Kv, site: Site, reply: unknown): Promise<User | null> {
  const response = reply as SignInReply;
  if (typeof response?.id !== "string") return null;
  const owner = await kv.get(passkeyKey(response.id));
  const user = owner ? await getUser(kv, owner) : null;
  const known = user?.passkeys.find((p) => p.id === response.id);
  if (!user || !known) return null;
  const v = await verifyAuthenticationResponse({
    response,
    expectedChallenge: usedFor(kv, "sign-in"),
    expectedOrigin: site.origin,
    expectedRPID: site.rpID,
    credential: { id: known.id, publicKey: new Uint8Array(Buffer.from(known.publicKey, "base64url")), counter: known.counter },
  }).catch(() => null);
  if (!v?.verified) return null;
  if (v.authenticationInfo.newCounter !== known.counter)
    await saveUser(kv, { ...user, passkeys: user.passkeys.map((p) => (p === known ? { ...p, counter: v.authenticationInfo.newCounter } : p)) });
  return user;
}
