import { sendMail } from "./mail";
import type { RouteJob } from "./routeJobServer";

/**
 * Result notification (lib/mail.ts sends it). Email failure never fails the
 * job — the result also waits on the site.
 */
export async function sendJobResultEmail(job: RouteJob): Promise<boolean> {
  if (!job.email) return false;
  const link = `https://www.pacecasso.com/create?job=${job.id}`;
  const found = job.result && job.result.kind !== "none";
  const subject = found
    ? "Your PaceCasso route is ready"
    : "Your PaceCasso search finished — no route this time";
  const body = found
    ? `<p>Your route search finished — a route cleared the blind judges.</p>` +
      `<p><a href="${link}">Open your route</a> to review, tweak, and export it for your watch.</p>`
    : `<p>Your route search finished, but nothing cleared the judge's bar this time.</p>` +
      `<p>Bold, simple shapes work best. <a href="${link}">See the details</a> or try another image.</p>`;
  return sendMail({ to: job.email, subject, html: body });
}
