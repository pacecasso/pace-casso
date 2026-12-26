import assert from "node:assert/strict";
import crypto from "node:crypto";
import { POST } from "../app/api/mail/inbound/route";
import { forwardMail, mailOn, mailPage, sendMail, signedByResend } from "./mail";

const SECRET = `whsec_${Buffer.from("a secret for this test only").toString("base64")}`;
const sign = (id: string, t: number, body: string) =>
  `v1,${crypto.createHmac("sha256", Buffer.from(SECRET.slice(6), "base64")).update(`${id}.${t}.${body}`).digest("base64")}`;

async function main() {
  // Svix's own published example, so this is their scheme and not just ours
  const theirs = new Headers({ "svix-id": "msg_p5jXN8AQM9LWM0D4loKWxJek", "svix-timestamp": "1614265330", "svix-signature": "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=" });
  assert(signedByResend(theirs, '{"test": 2432232314}', "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", 1614265330_000));
  assert(!signedByResend(theirs, '{"test": 2432232315}', "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", 1614265330_000), "changed");
  assert(!signedByResend(theirs, '{"test": 2432232314}', "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", 1614265330_000 + 600_000), "old");
  assert(!signedByResend(theirs, '{"test": 2432232314}', null, 1614265330_000), "no secret set: nothing gets in");

  for (const k of ["RESEND_API_KEY", "RESEND_FROM", "RESEND_WEBHOOK_SECRET", "MAIL_FORWARD_TO"]) delete process.env[k];
  assert(!mailOn());
  assert.equal(await sendMail({ to: "a@example.com", subject: "x", html: "x" }), false, "off sends nothing");
  assert.equal(await forwardMail("1"), "off");
  assert(mailPage("<b>", ["a & b"], { label: "Go", href: 'https://x/?a="' }).includes("&lt;b&gt;"));

  Object.assign(process.env, { RESEND_API_KEY: "test", RESEND_FROM: "PaceCasso <hello@pacecasso.com>", RESEND_WEBHOOK_SECRET: SECRET, MAIL_FORWARD_TO: "owner@example.com" });
  const real = globalThis.fetch;
  const sent: { body: Record<string, unknown>; key: string | null }[] = [];
  let message: Record<string, unknown> = {};
  let refuse = false;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith("https://files.example/")) return new Response("0123456789");
    if (u.endsWith("/attachments"))
      return Response.json({ data: [{ filename: "a.gpx", size: 10, content_type: "text/xml", download_url: "https://files.example/a" }, { filename: "film.mov", size: 90_000_000, download_url: "https://files.example/b" }] });
    if (u.includes("/emails/receiving/")) return Response.json(message);
    if (refuse) return new Response("no", { status: 500 });
    sent.push({ body: JSON.parse(String(init?.body)), key: new Headers(init?.headers).get("Idempotency-Key") });
    return Response.json({ id: "1" });
  }) as typeof fetch;
  const notice = (event: unknown, ok = true) => {
    const body = JSON.stringify(event);
    const t = Math.floor(Date.now() / 1000);
    return POST(new Request("http://local.test/api/mail/inbound", { method: "POST", body, headers: { "svix-id": "m1", "svix-timestamp": String(t), "svix-signature": ok ? sign("m1", t, body) : "v1,AAAA" } }));
  };
  const came = { type: "email.received", data: { email_id: "abc" } };
  try {
    message = { from: 'Insta "gram", Inc. <no-reply@mail.example.org>', to: ["hello@pacecasso.com"], subject: "Your code", html: "<b>123456</b>", text: "123456", reply_to: [] };
    assert.equal((await notice(came, false)).status, 401);
    assert.equal(sent.length, 0, "nothing passed on without the signature");
    assert.equal((await notice(came)).status, 200);
    const [one] = sent;
    assert.deepEqual(one.body.to, ["owner@example.com"]);
    assert.equal(one.body.from, '"Insta gram Inc. (PaceCasso)" <hello@pacecasso.com>');
    assert.deepEqual(one.body.reply_to, ["no-reply@mail.example.org"], "Reply goes to the sender");
    assert.equal(one.body.subject, "Your code");
    assert(String(one.body.html).includes("<b>123456</b>") && String(one.body.html).includes("film.mov"), "the message, and what was too big");
    assert.deepEqual((one.body.attachments as { filename: string; content: string }[]).map((a) => [a.filename, a.content]), [["a.gpx", Buffer.from("0123456789").toString("base64")]]);
    assert.equal(one.key, "forward-abc", "a repeated notice does not send twice");

    await notice({ type: "email.delivered", data: { email_id: "abc" } });
    message = { ...message, from: "PaceCasso <hello@pacecasso.com>" };
    await notice(came);
    process.env.MAIL_FORWARD_TO = "other@pacecasso.com";
    message = { ...message, from: "x@example.org" };
    await notice(came);
    assert.equal(sent.length, 1, "other events, our own mail and a loop are not passed on");
    process.env.MAIL_FORWARD_TO = "owner@example.com";
    refuse = true;
    assert.equal((await notice(came)).status, 500, "asks Resend to try again");
  } finally {
    globalThis.fetch = real;
  }
  console.log("mail tests ok");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
