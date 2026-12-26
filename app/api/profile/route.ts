import { kv } from "../../../lib/kv";
import { mailOn, mailPage, sendMail } from "../../../lib/mail";
import { addOptions, addPasskey, signIn, signInOptions, siteOf } from "../../../lib/passkeys";
import { sessionCookie, sessionToken, tooMany } from "../../../lib/profileRequest";
import { cleanEmail, cleanPoints } from "../../../lib/rewards";
import { loadDrawJob } from "../../../lib/drawJob";
import { cleanLine, sameDrawing } from "../../../lib/routeEdit";
import {
  addFriend,
  addRun,
  cleanName,
  cleanPhoto,
  createUser,
  deleteUser,
  endSession,
  friendArrived,
  getPhoto,
  linksForEmail,
  linkUser,
  listOwnRoutes,
  listRuns,
  makeLink,
  newFriendLink,
  noteEmail,
  removeOwnRoute,
  renewSession,
  saveOwnRoute,
  saveUser,
  sessionUser,
  setPhoto,
  setRunHidden,
  setShown,
  signOutEverywhere,
  startSession,
  waitingFriends,
  type User,
} from "../../../lib/profiles";

const json = (body: unknown, status = 200, cookie?: string) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...(cookie === undefined ? {} : { "Set-Cookie": cookie }) } });
const no = (error: string, status: number) => json({ error }, status);
const OFF = "Profiles are switched off right now. Please try again later.";
/** the parts of a profile someone types in; null with a reason when one is wrong */
function details(body: Record<string, unknown>): { name: string; email?: string; city?: string } | { error: string } {
  const name = cleanName(body.name);
  if (!name) return { error: "Type a name, up to 40 letters." };
  const typed = (v: unknown) => typeof v === "string" && v.trim() !== "";
  const email = typed(body.email) ? cleanEmail(body.email) : undefined;
  if (email === null) return { error: "That email address does not look right." };
  const city = typed(body.city) ? cleanName(body.city) : undefined;
  if (city === null) return { error: "That city name is too long." };
  return { name, email, city };
}
const OOPS = "Something went wrong on our side. Please try again in a minute.";

/** who is signed in, and their runs */
export async function GET(req: Request) {
  const store = kv();
  if (!store) return no(OFF, 503);
  try {
    const token = sessionToken(req);
    const user = await sessionUser(store, token);
    if (!user || !token) return json({ mail: mailOn(), user: null, runs: [], routes: [], friends: [] });
    const [photo, runs, routes, friends] = await Promise.all([
      user.hasPhoto ? getPhoto(store, user.id) : null,
      listRuns(store, user.id),
      listOwnRoutes(store, user.id),
      waitingFriends(store, user),
      renewSession(store, user, token),
      // profiles from before Dec 26 are not in the list of addresses yet
      noteEmail(store, user.id, user.email, user.email),
    ]);
    const { name, email, city, slug, shown } = user;
    return json({ mail: mailOn(), user: { name, email, city, photo, slug, shown: Boolean(shown), passkeys: user.passkeys.length }, runs, routes, friends }, 200, sessionCookie(token));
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
    const enter = async (user: User) => json({ ok: true }, 200, sessionCookie(await startSession(store, user)));
    const token = sessionToken(req);
    const user = await sessionUser(store, token);

    // without being signed in
    switch (body.do) {
      case "create": {
        // the page lost track of who is signed in: a second profile would shut them out of the first
        if (user) return no("You are signed in already. Reload the page to see your profile.", 409);
        const d = details(body);
        if ("error" in d) return no(d.error, 400);
        if (await tooMany(store, req, "profile:create", 20)) return no("That is a lot of new profiles. Please wait an hour.", 429);
        const made = { ...(await createUser(store, d.name)), ...d };
        await saveUser(store, made);
        await noteEmail(store, made.id, undefined, made.email);
        return await enter(made);
      }
      case "mail-link": {
        if (!mailOn()) return no("We cannot send email yet.", 503);
        const email = cleanEmail(body.email);
        if (!email) return no("That email address does not look right.", 400);
        if (await tooMany(store, req, "profile:mail", 10)) return no("That is a lot of tries. Please wait an hour.", 429);
        const found = await linksForEmail(store, email);
        for (const f of found)
          await sendMail({
            to: f.to,
            subject: "Your way back into PaceCasso",
            html: mailPage(`Hi ${f.name}`, ["Press the button to open your profile. It works for one hour.", "Did you not ask for this? Then you can ignore this message; nothing has changed."], { label: "Open my profile", href: `${site.origin}/profile#open=${f.link}` }),
            text: `Hi ${f.name}\n\nOpen your profile (works for one hour):\n${site.origin}/profile#open=${f.link}\n\nDid you not ask for this? Then you can ignore this message.`,
          });
        // the same answer either way: it must not tell who has a profile
        return json({ ok: true });
      }
      case "sign-in-options":
        return json(await signInOptions(store, site));
      case "sign-in": {
        const found = await signIn(store, site, body.reply);
        return found ? await enter(found) : no("We could not find a profile for that. Use your private link, or make a new profile.", 400);
      }
      case "link-look":
      case "link-open": {
        const theirs = await linkUser(store, body.link);
        if (!theirs) return no("This link has run out or was replaced by a newer one. Ask whoever sent it for a new one.", 400);
        if (body.do === "link-look") return json({ name: theirs.name, mine: theirs.id === user?.id });
        await friendArrived(store, theirs);
        return await enter(theirs);
      }
    }

    if (!user || !token) return no("Sign in first.", 401);
    switch (body.do) {
      case "update": {
        const d = details(body);
        if ("error" in d) return no(d.error, 400);
        // photo: a new picture, null to take it away, left out to keep it
        const photo = body.photo == null ? null : cleanPhoto(body.photo);
        if (body.photo != null && !photo) return no("We could not use that picture. Try another one.", 400);
        if (body.photo !== undefined) await setPhoto(store, user.id, photo);
        await saveUser(store, { ...user, email: undefined, city: undefined, ...d, hasPhoto: body.photo === undefined ? user.hasPhoto : Boolean(photo) });
        await noteEmail(store, user.id, user.email, d.email);
        return json({ ok: true });
      }
      case "show":
        await setShown(store, user, body.shown === true);
        return json({ ok: true });
      case "hide-run":
        return typeof body.key === "string" && (await setRunHidden(store, user, body.key, body.hidden === true)) ? json({ ok: true }) : no("We could not find that run.", 404);
      case "save-route": {
        const title = cleanName(body.title);
        if (!title) return no("Give the route a name, up to 40 letters.", 400);
        const job = typeof body.job === "string" && /^[0-9a-f]{32}$/.test(body.job) ? await loadDrawJob(body.job) : null;
        const route = job?.status === "done" && Number.isInteger(body.index) ? job.routes[body.index as number] : undefined;
        if (!route) return no("We could not find that drawing any more. Drawings are kept for 60 days.", 404);
        // points: the drawing with this person's own changes (Edit route)
        const edited = body.points === undefined ? null : cleanLine(body.points);
        if (body.points !== undefined && !(edited && sameDrawing(route.points, edited))) return no("We could not read your changes to this route. Open the drawing and edit it again.", 400);
        return (await saveOwnRoute(store, user, `${body.job}-${body.index}`, title, edited ?? route.points)) === "saved" ? json({ ok: true }) : no("You have 50 saved routes. Remove one first.", 400);
      }
      case "remove-route":
        if (typeof body.id === "string") await removeOwnRoute(store, user, body.id);
        return json({ ok: true });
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
        return json({ name, link: `${site.origin}/profile#open=${(await addFriend(store, user, name)).link}` });
      }
      case "friend-link": {
        const made = await newFriendLink(store, user, body.id);
        return made ? json({ name: made.name, link: `${site.origin}/profile#open=${made.link}` }) : no("They have opened their profile already, so only they can make a link for it.", 400);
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
      case "sign-out-everywhere":
        // this device stays in
        return await enter(await signOutEverywhere(store, user));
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
