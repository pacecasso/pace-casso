import { forwardMail, signedByResend } from "../../../../lib/mail";

export const maxDuration = 60;

/** Resend tells us here that a message came in for @pacecasso.com (lib/mail.ts passes it on) */
export async function POST(req: Request) {
  const body = await req.text();
  if (!signedByResend(req.headers, body)) return Response.json({ error: "not signed" }, { status: 401 });
  const event = JSON.parse(body) as { type?: string; data?: { email_id?: string } };
  if (event.type !== "email.received" || !event.data?.email_id) return Response.json({ ok: true, skipped: true });
  try {
    return Response.json({ ok: true, result: await forwardMail(event.data.email_id) });
  } catch (e) {
    // Resend tries again later when we do not say ok
    console.error("forwarding failed", (e as Error).message);
    return Response.json({ error: "try again" }, { status: 500 });
  }
}
