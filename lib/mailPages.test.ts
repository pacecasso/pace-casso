import assert from "node:assert/strict";
import { rmSync } from "node:fs";

// a drawing someone wants a message about, and the way back into a profile by email
async function main() {
  Object.assign(process.env, { ROUTE_JOB_SECRET: "test", DRAW_WORKER_SECRET: "helper" });
  for (const k of ["RESEND_API_KEY", "RESEND_FROM"]) delete process.env[k];
  const { GET: LOOK, POST: UPLOAD } = await import("../app/api/draw-job/route");
  const { POST: DONE } = await import("../app/api/draw-job/worker/route");
  const { GET: ME, POST: PROFILE } = await import("../app/api/profile/route");
  const { loadDrawJob } = await import("./drawJob");

  const sent: { to: string[]; subject: string; text: string; html: string }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(url), "https://api.resend.com/emails", "nothing else is called");
    sent.push(JSON.parse(String(init?.body)));
    return Response.json({ id: "1" });
  }) as typeof fetch;
  const made: string[] = [];
  const upload = async () => {
    const res = await UPLOAD(new Request("http://local.test/api/draw-job", { method: "POST", headers: { origin: "http://localhost:3000", host: "localhost:3000" }, body: JSON.stringify({ imageBase64: "A".repeat(200), mode: "lineart", email: "runner@example.com" }) }));
    const body = (await res.json()) as { jobId: string; error?: string };
    assert.equal(res.status, 200, body.error);
    made.push(body.jobId);
    return body.jobId;
  };
  const look = async (id: string) => (await LOOK(new Request(`http://local.test/api/draw-job?id=${id}`))).json() as Promise<{ mailed: boolean }>;
  const done = (id: string) => DONE(new Request("http://local.test/api/draw-job/worker", { method: "POST", headers: { authorization: "Bearer helper" }, body: JSON.stringify({ id, routes: [], error: "none" }) }));
  const ask = async (body: unknown, cookie = "") => {
    const r = await PROFILE(new Request("http://local.test/api/profile", { method: "POST", headers: { origin: "http://localhost:3000", cookie, "x-forwarded-for": "8.8.8.8" }, body: JSON.stringify(body) }));
    return { status: r.status, cookie: r.headers.get("set-cookie")?.split(";")[0] ?? "", body: (await r.json()) as Record<string, string> };
  };
  const me = async (cookie: string) => (await (await ME(new Request("http://local.test/api/profile", { headers: { cookie } }))).json()) as { mail: boolean; user: { name: string } | null };
  try {
    // without the key nothing is offered, kept or sent
    const off = await upload();
    assert.equal((await loadDrawJob(off))?.email, null);
    assert.equal((await me("")).mail, false);
    assert.equal((await ask({ do: "mail-link", email: "a@example.com" })).status, 503);
    await done(off);
    assert.equal(sent.length, 0);

    Object.assign(process.env, { RESEND_API_KEY: "test", RESEND_FROM: "PaceCasso <hello@pacecasso.com>" });
    const id = await upload();
    assert.equal((await look(id)).mailed, true);
    assert(!JSON.stringify(await look(id)).includes("runner@"), "the page never gets the address");
    await done(id);
    assert.deepEqual(sent[0].to, ["runner@example.com"]);
    assert(sent[0].html.includes(`/draw?job=${id}`));
    assert.equal((await loadDrawJob(id))?.email, null, "used once, then forgotten");
    await done(id);
    assert.equal(sent.length, 1);

    // back into a profile
    const ann = await ask({ do: "create", name: "Ann", email: "a.nn@gmail.com" });
    const own = (await ask({ do: "make-link" }, ann.cookie)).body.link.split("#open=")[1];
    const nobody = await ask({ do: "mail-link", email: "nobody@example.com" });
    assert.equal(sent.length, 1);
    const asked = await ask({ do: "mail-link", email: "ANN@gmail.com" });
    assert.deepEqual(asked, nobody, "the answer does not tell who has a profile");
    assert.deepEqual(sent[1].to, ["a.nn@gmail.com"], "goes to the address in the profile");
    const link = sent[1].text.match(/#open=([\w-]+)/)![1];
    const phone = await ask({ do: "link-open", link });
    assert.equal((await me(phone.cookie)).user?.name, "Ann");
    assert.equal((await ask({ do: "link-look", link: own })).status, 200, "their own private link still works");
    await ask({ do: "sign-out-everywhere" }, ann.cookie);
    assert.equal((await ask({ do: "link-look", link })).status, 400, "signing out everywhere ends mailed links too");

    // a changed address moves along; the old one no longer opens it
    const again = await ask({ do: "create", name: "Bo", email: "bo@example.com" });
    await ask({ do: "update", name: "Bo", email: "bo2@example.com" }, again.cookie);
    await ask({ do: "mail-link", email: "bo@example.com" });
    assert.equal(sent.length, 2);
    for (let i = 0; i < 5; i++) await ask({ do: "mail-link", email: "bo2@example.com" });
    assert.equal(sent.length, 5, "three an hour at most");
    const cy = await ask({ do: "create", name: "Cy", email: "cy@example.com" });
    await ask({ do: "delete" }, cy.cookie);
    await ask({ do: "mail-link", email: "cy@example.com" });
    assert.equal(sent.length, 5, "deleted means gone");
  } finally {
    globalThis.fetch = real;
    for (const id of made) rmSync(`.route-jobs/${id}.bin`, { force: true });
  }
  console.log("mail pages tests ok");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
