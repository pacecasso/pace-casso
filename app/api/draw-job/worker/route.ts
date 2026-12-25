import { helperSeen } from "../../../../lib/helperSeen";
import { cleanLineArt, cleanLineArts, cleanRoutes, cleanWords, dequeue, loadDrawJob, queuedIds, saveDrawJob, setQueueFlag, workerAuthorized } from "../../../../lib/drawJob";

export const runtime = "nodejs";
export const maxDuration = 30;

/** a claimed job with no result after this is handed out again (the helper itself gives up after 12 minutes) */
const RECLAIM_MS = 20 * 60_000;

/**
 * The GPU worker's side of the queue (scripts/perceptual/worker.ts).
 * GET claims the oldest queued job and returns its image; POST stores the
 * routes. Both need DRAW_WORKER_SECRET as a bearer token.
 *
 * An empty claim lowers the queue flag and returns its URL, so the worker
 * can watch the flag over the CDN and only come back here when an upload
 * raised it again. On Blob each GET here costs a list(), so it must stay
 * rare; on Redis it is one ZRANGE and there is no flag (flagUrl null).
 */
export async function GET(req: Request) {
  if (!workerAuthorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  for (const id of await queuedIds()) {
    const job = await loadDrawJob(id);
    if (!job || job.status === "done" || job.status === "failed") {
      await dequeue(id);
      continue;
    }
    if (job.status === "running" && job.claimedAt && Date.now() - job.claimedAt < RECLAIM_MS) continue;
    job.status = "running";
    job.claimedAt = Date.now();
    await saveDrawJob(job);
    await helperSeen("drawing");
    return Response.json({
      job: { id: job.id, imageBase64: job.imageBase64, mode: job.mode ?? null, words: job.words ?? null, targetKm: job.targetKm ?? null },
      flagUrl: null,
    });
  }
  await helperSeen("idle");
  // A failed flag write (e.g. the Blob store suspended, Oct 4) must not turn
  // an empty claim into a 500: the worker then falls back to claiming with
  // its own backoff.
  const flagUrl = await setQueueFlag(false).catch(() => null);
  return Response.json({ job: null, flagUrl });
}

export async function POST(req: Request) {
  if (!workerAuthorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  let body: {
    id?: unknown;
    routes?: unknown;
    subject?: unknown;
    note?: unknown;
    error?: unknown;
    lineArt?: unknown;
    lineArts?: unknown;
    words?: unknown;
    left?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  await helperSeen("back");
  const job = await loadDrawJob(typeof body.id === "string" ? body.id : "");
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  if (job.mode === "sketch") {
    // the line drawing for the touch-up step; the person is on the page, so no email
    job.lineArt = cleanLineArt(body.lineArt);
    job.lineArts = cleanLineArts(job.lineArt, body.lineArts);
    // the name it read off the upload, for the short version's letters later
    job.words = cleanWords(body.words);
    // ... and the wording it read but left out of the drawing, which the page says
    job.left = cleanWords(body.left);
    job.status = job.lineArt ? "done" : "failed";
    job.error = job.lineArt ? null : typeof body.error === "string" ? body.error.slice(0, 300) : "No drawing made.";
    job.imageBase64 = null;
    await saveDrawJob(job);
    await dequeue(job.id);
    return Response.json({ ok: true, lineArt: Boolean(job.lineArt) });
  }
  const routes = cleanRoutes(body.routes);
  job.subject = typeof body.subject === "string" ? body.subject.slice(0, 120) : null;
  job.routes = routes;
  job.note = typeof body.note === "string" ? body.note.slice(0, 200) : null;
  job.status = routes.length ? "done" : "failed";
  job.error = routes.length ? null : typeof body.error === "string" ? body.error.slice(0, 300) : "No route found.";
  // the upload is only needed by the worker; do not keep it
  job.imageBase64 = null;
  await saveDrawJob(job);
  await dequeue(job.id);
  if (job.email) await sendDrawEmail(job.email, job.id, routes.length > 0);
  return Response.json({ ok: true, routes: routes.length });
}

async function sendDrawEmail(to: string, id: string, found: boolean): Promise<void> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return;
  const from = process.env.RESEND_FROM?.trim() || "PaceCasso <onboarding@resend.dev>";
  const link = `https://www.pacecasso.com/draw?job=${id}`;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        subject: found ? "Your PaceCasso routes are ready" : "Your PaceCasso drawing - no route this time",
        html: found
          ? `<p>Your drawing is on the map. Pick the one you like and download the GPX.</p><p><a href="${link}">See your routes</a></p>`
          : `<p>We could not fit this image onto the streets. Bold, simple shapes work best.</p><p><a href="${link}">Details</a></p>`,
      }),
    });
  } catch {
    /* the result also waits on the page */
  }
}
