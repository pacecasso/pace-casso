import { mailOn } from "../../../lib/mail";
import { helperAway } from "../../../lib/helperSeen";
import { rateLimitAllow } from "../../../lib/mapboxRateLimit";
import { shieldExpensiveRoute, trustedClientIp } from "../../../lib/apiShield";
import { jobStoreConfigured } from "../../../lib/routeJobStore";
import { cleanTargetKm, cleanWords, DRAW_MODES, enqueue, loadDrawJob, newDrawJobId, saveDrawJob, type DrawJob } from "../../../lib/drawJob";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_IMAGE_B64 = 4_000_000;

/** Queue an upload for the GPU worker. Returns immediately. */
export async function POST(req: Request) {
  // every drawing is two jobs since Oct 31 (the line drawing, then the route), so the caps doubled
  const shield = shieldExpensiveRoute(req, "draw-job", 400);
  if (!shield.ok) return Response.json({ error: shield.message }, { status: shield.status });
  if (!rateLimitAllow(`draw-job:${trustedClientIp(req)}`, 12)) {
    return Response.json({ error: "Too many uploads - try again in a minute." }, { status: 429 });
  }
  if (!jobStoreConfigured()) return Response.json({ error: "job store not configured" }, { status: 503 });
  let body: { imageBase64?: unknown; email?: unknown; mode?: unknown; words?: unknown; goal?: unknown; targetKm?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const imageBase64 =
    typeof body.imageBase64 === "string" && body.imageBase64.length > 100 && body.imageBase64.length <= MAX_IMAGE_B64
      ? body.imageBase64
      : null;
  if (!imageBase64) return Response.json({ error: "Upload a PNG, JPG or WebP under 3 MB." }, { status: 400 });
  const email =
    mailOn() && typeof body.email === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email.trim())
      ? body.email.trim().slice(0, 254)
      : null;
  const mode = DRAW_MODES.find((m) => m === body.mode);
  const words = cleanWords(body.words);
  // best quality at any length, or routes fitted to a distance (a sketch job draws no route)
  const targetKm = body.goal === "distance" ? cleanTargetKm(body.targetKm) : null;
  const goal = mode === "sketch" ? null : targetKm ? ("distance" as const) : body.goal === "best" ? ("best" as const) : null;
  const job: DrawJob = {
    kind: "draw",
    ...(mode ? { mode } : {}),
    // a touched-up drawing comes with the name its sketch job read off the upload;
    // a sketch job with a name is a redraw with the name the person typed
    ...(mode && words ? { words } : {}),
    ...(goal ? { goal } : {}),
    ...(goal === "distance" && targetKm ? { targetKm } : {}),
    id: newDrawJobId(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    status: "queued",
    email,
    imageBase64,
    subject: null,
    routes: [],
    error: null,
    claimedAt: null,
  };
  await saveDrawJob(job);
  await enqueue(job.id);
  return Response.json({ jobId: job.id });
}

/**
 * Status for the page; never returns the image or the email. No queue
 * position: that cost a Blob list() on every page poll.
 */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const job = await loadDrawJob(id);
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({
    jobId: job.id,
    mode: job.mode ?? null,
    status: job.status,
    // nobody is there to draw it: the page says so instead of "waiting"
    away: job.status === "queued" && (await helperAway()),
    lineArt: job.status === "done" ? (job.lineArt ?? null) : null,
    // every drawing to choose from, the one shown first at the front (sketch jobs since Nov 11)
    lineArts: job.status === "done" ? (job.lineArts ?? (job.lineArt ? [job.lineArt] : [])) : [],
    // sketch jobs: the name read off the upload, which the page sends on with the touched-up drawing
    words: job.mode === "sketch" && job.status === "done" ? (job.words ?? null) : null,
    left: job.mode === "sketch" && job.status === "done" ? (job.left ?? null) : null,
    // the page says a message will come; never to which address
    mailed: Boolean(job.email) && mailOn(),
    goal: job.goal ?? null,
    targetKm: job.targetKm ?? null,
    createdAt: job.createdAt,
    subject: job.subject,
    note: job.note ?? null,
    routes: job.status === "done" ? job.routes : [],
    error: job.error,
  });
}
