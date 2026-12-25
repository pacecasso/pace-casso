import { kv } from "../../../lib/kv";
import { addOptions, addPasskey, signIn, signInOptions, siteOf } from "../../../lib/passkeys";
import { sessionCookie, sessionToken, tooMany } from "../../../lib/profileRequest";
import {
  addRun,
  cleanName,
  createUser,
  deleteUser,
  endSession,
  linkUser,
  listRuns,
  makeLink,
  saveUser,
  sessionUser,
  startSession,
  type User,
} from "../../../lib/profiles";
import { cleanPoints } from "../../../lib/rewards";

const json = (body: unknown, status = 200, cookie?: string) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...(cookie === undefined ? {} : { "Set-Cookie": cookie }) } });
const no = (error: string, status: number) => json({ error }, status);
const OFF = "Profiles are switched off right now. Please try again later.";
const OOPS = "Something went wrong on our side. Please try again in a minute.";

/** who is signed in, and their runs */
export async function GET(req: Request) {
  const store = kv();
  if (!store) return no(OFF, 503);
  try {
    const user = await sessionUser(store, sessionToken(req));
    return json(user ? { user: { name: user.name, passkeys: user.passkeys.length }, runs: await listRuns(store, user.id) } : { user: null, runs: [] });
  } catch (e) {
    console.error("profile read failed", e);
    return no(OOPS, 500);
  }
}

/** { do: "create" | "sign-in" | ... }, see the switch */
export async function POST(req: Request) {
  const store = kv();
  if (!store) return no(OFF, 503);
  // only our own pages may ask: the cookie alone must not be enough
  const site = siteOf(req.headers.get("origin"));
  if (!site) return no("Open www.pacecasso.com to use your profile.", 403);
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return no("That did not reach us in one piece. Try again.", 400);

  try {
    if (await tooMany(store, req, "profile", 120)) return no("That is a lot of tries. Please wait an hour and try again.", 429);
    const enter = async (user: User) => json({ ok: true }, 200, sessionCookie(await startSession(store, user.id)));

    // without being signed in
    switch (body.do) {
      case "create": {
        const name = cleanName(body.name);
        if (!name) return no("Type a name, up to 40 letters.", 400);
        if (await tooMany(store, req, "profile:create", 20)) return no("That is a lot of new profiles. Please wait an hour.", 429);
        return await enter(await createUser(store, name));
      }
      case "sign-in-options":
        return json(await signInOptions(store, site));
      case "sign-in": {
        const user = await signIn(store, site, body.reply);
        return user ? await enter(user) : no("We could not find a profile for that. Use your private link, or make a new profile.", 400);
      }
      case "link-look":
      case "link-open": {
        const user = await linkUser(store, body.link);
        if (!user) return no("This link has run out or was replaced by a newer one. Ask for a new link.", 400);
        return body.do === "link-look" ? json({ name: user.name }) : await enter(user);
      }
    }

    const token = sessionToken(req);
    const user = await sessionUser(store, token);
    if (!user || !token) return no("Sign in first.", 401);
    switch (body.do) {
      case "rename": {
        const name = cleanName(body.name);
        if (!name) return no("Type a name, up to 40 letters.", 400);
        await saveUser(store, { ...user, name });
        return json({ ok: true });
      }
      case "add-passkey-options":
        return json(await addOptions(store, site, user));
      case "add-passkey":
        return (await addPasskey(store, site, user, body.reply)) ? json({ ok: true }) : no("That did not work. Please try again.", 400);
      case "make-link":
        // after the #: browsers never send that part to a server, so it stays out of logs
        return json({ link: `${site.origin}/profile#open=${await makeLink(store, user)}` });
      case "create-friend": {
        const name = cleanName(body.name);
        if (!name) return no("Type a name, up to 40 letters.", 400);
        if (await tooMany(store, req, "profile:create", 20)) return no("That is a lot of new profiles. Please wait an hour.", 429);
        const friend = await createUser(store, name);
        return json({ name, link: `${site.origin}/profile#open=${await makeLink(store, friend)}` });
      }
      case "add-run": {
        const points = cleanPoints(body.points);
        if (!points || typeof body.routeId !== "string") return no("We could not read a run in that file.", 400);
        const result = await addRun(store, user, body.routeId, points);
        return result ? json(result) : no("There is no such route.", 404);
      }
      case "sign-out":
        await endSession(store, token);
        return json({ ok: true }, 200, sessionCookie(null));
      case "delete":
        await deleteUser(store, user);
        await endSession(store, token);
        return json({ ok: true }, 200, sessionCookie(null));
    }
    return no("We do not know how to do that.", 400);
  } catch (e) {
    console.error("profile request failed", e);
    return no(OOPS, 500);
  }
}
