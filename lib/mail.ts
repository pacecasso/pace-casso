import crypto from "node:crypto";

/**
 * Email in and out, through Resend's web API (Ralph, Dec 26: "enable emails
 * for pacecasso"). Off until these are set on Vercel, and every page that
 * offers an email asks mailOn() first:
 *   RESEND_API_KEY         full access: receiving needs more than sending
 *   RESEND_FROM            e.g. "PaceCasso <hello@pacecasso.com>"; without our own
 *                          domain Resend only delivers to the account's owner
 *   RESEND_WEBHOOK_SECRET  proves an incoming message really comes from Resend
 *   MAIL_FORWARD_TO        the inbox that mail to hello@pacecasso.com goes to
 */
const API = "https://api.resend.com";
const env = (k: string) => process.env[k]?.trim() || null;

export const mailOn = () => Boolean(env("RESEND_API_KEY") && env("RESEND_FROM"));

type Attachment = { filename: string; content: string; content_type?: string; content_id?: string };
export type Mail = { to: string; subject: string; html: string; text?: string; from?: string; replyTo?: string[]; attachments?: Attachment[]; /** the same key within a day sends once */ once?: string };

const call = (path: string, init: RequestInit = {}) =>
  fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(20_000),
  });

/** false when mail is off or was refused; the reason goes to the log, never the address */
export async function sendMail(m: Mail): Promise<boolean> {
  if (!mailOn()) return false;
  try {
    const res = await call("/emails", {
      method: "POST",
      headers: m.once ? { "Idempotency-Key": m.once } : {},
      body: JSON.stringify({
        from: m.from ?? env("RESEND_FROM"),
        to: [m.to],
        subject: m.subject,
        html: m.html,
        ...(m.text ? { text: m.text } : {}),
        ...(m.replyTo?.length ? { reply_to: m.replyTo } : {}),
        ...(m.attachments?.length ? { attachments: m.attachments } : {}),
      }),
    });
    if (!res.ok) console.error("mail refused", res.status);
    return res.ok;
  } catch (e) {
    console.error("mail failed", (e as Error).name);
    return false;
  }
}

export const htmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** our own messages: a heading, a few lines, one button */
export function mailPage(heading: string, lines: string[], button?: { label: string; href: string }): string {
  const p = (s: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5">${s}</p>`;
  return (
    `<div style="background:#f7f4ee;padding:24px;font-family:Arial,sans-serif;color:#0d0d0d"><div style="max-width:480px;margin:0 auto;background:#fff;border-top:6px solid #ffb800;padding:24px">` +
    `<h1 style="margin:0 0 16px;font-size:22px">${htmlEscape(heading)}</h1>${lines.map((l) => p(htmlEscape(l))).join("")}` +
    (button
      ? `<p style="margin:24px 0"><a href="${htmlEscape(button.href)}" style="background:#ffb800;color:#0d0d0d;padding:14px 24px;font-weight:bold;text-decoration:none;display:inline-block">${htmlEscape(button.label)}</a></p>`
      : "") +
    `<p style="margin:0;font-size:12px;color:#6b7280">PaceCasso, www.pacecasso.com</p></div></div>`
  );
}

/** is this message signed with our secret, and sent just now? (Resend signs the way Svix does) */
export function signedByResend(headers: Headers, body: string, secret = env("RESEND_WEBHOOK_SECRET"), now = Date.now()): boolean {
  const id = headers.get("svix-id");
  const time = headers.get("svix-timestamp");
  const given = headers.get("svix-signature");
  if (!secret || !id || !time || !given || !(Math.abs(now / 1000 - Number(time)) <= 300)) return false;
  const want = crypto.createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${time}.${body}`).digest();
  return given.split(" ").some((s) => {
    const [version, value] = s.split(",");
    const got = Buffer.from(value ?? "", "base64");
    return version === "v1" && got.length === want.length && crypto.timingSafeEqual(got, want);
  });
}

type Received = { from?: string; to?: string[]; subject?: string | null; html?: string | null; text?: string | null; reply_to?: string[]; headers?: Record<string, string> };
type ReceivedFile = { filename?: string | null; size?: number; content_type?: string; content_id?: string | null; download_url?: string };

/** Resend takes 40 MB in all, and files grow by a third on the way */
const MAX_FILES_BYTES = 20_000_000;
/** just the address out of "Name <name@host>" */
const address = (s: string) => (s.match(/<([^<>\s]+)>\s*$/)?.[1] ?? s).trim().toLowerCase();

/**
 * Passes a message sent to our domain on to MAIL_FORWARD_TO. It has to come
 * from our own address (nobody may send as someone else), so the sender's name
 * is shown beside it and Reply goes to the sender. Throws when it should be
 * tried again; Resend then sends the notice again later.
 */
export async function forwardMail(emailId: string): Promise<"sent" | "ours" | "off"> {
  const to = env("MAIL_FORWARD_TO");
  const own = env("RESEND_FROM");
  if (!mailOn() || !to || !own) return "off";
  const host = address(own).split("@")[1];
  if (address(to).endsWith(`@${host}`)) return "off"; // it would come straight back in, for ever

  const id = encodeURIComponent(emailId);
  const res = await call(`/emails/receiving/${id}?html_format=cid`);
  if (!res.ok) throw new Error(`could not fetch the message: ${res.status}`);
  const m = (await res.json()) as Received;
  const from = m.from ?? "";
  if (address(from) === address(own)) return "ours";

  const list = await call(`/emails/receiving/${id}/attachments`);
  if (!list.ok) throw new Error(`could not fetch the attachments: ${list.status}`);
  const files = ((await list.json()) as { data?: ReceivedFile[] }).data ?? [];
  const attachments: Attachment[] = [];
  const left: string[] = [];
  let room = MAX_FILES_BYTES;
  for (const f of files) {
    const name = f.filename || "attachment";
    if (!f.download_url || (f.size ?? 0) > room) {
      left.push(name);
      continue;
    }
    const got = await fetch(f.download_url, { signal: AbortSignal.timeout(20_000) });
    if (!got.ok) throw new Error(`could not fetch an attachment: ${got.status}`);
    const bytes = Buffer.from(await got.arrayBuffer());
    if (bytes.length > room) {
      left.push(name);
      continue;
    }
    room -= bytes.length;
    attachments.push({ filename: name, content: bytes.toString("base64"), content_type: f.content_type, ...(f.content_id ? { content_id: f.content_id } : {}) });
  }

  const shown = (from.replace(/<[^<>]*>\s*$/, "").replace(/["\\\r\n<>,;:@]/g, " ").replace(/\s+/g, " ").trim() || address(from).replace("@", " at ")).slice(0, 60);
  const note = [`From ${from} to ${(m.to ?? []).join(", ")}`, ...(left.length ? [`Too big to pass on: ${left.join(", ")}`] : [])];
  const text = m.text ?? "";
  const sent = await sendMail({
    to,
    from: `"${shown} (PaceCasso)" <${address(own)}>`,
    replyTo: m.reply_to?.length ? m.reply_to : [address(from)],
    subject: m.subject || "(no subject)",
    html: `<p style="font:12px Arial;color:#6b7280">${note.map(htmlEscape).join("<br>")}</p>${m.html ?? `<pre style="font:14px Arial;white-space:pre-wrap">${htmlEscape(text)}</pre>`}`,
    text: `${note.join("\n")}\n\n${text}`,
    attachments,
    once: `forward-${emailId}`,
  });
  if (!sent) throw new Error("could not pass the message on");
  return "sent";
}
