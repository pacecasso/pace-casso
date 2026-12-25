import { kv } from "./kv";

/**
 * Is the drawing helper (scripts/perceptual/worker.ts, a program on one PC)
 * running? Each time it asks for work it leaves a mark that runs out by
 * itself: after 6 minutes when idle (it asks every 30 s), after 20 when it
 * goes off to draw (it gives up on a drawing after 12).
 */
const KEY = "draw:helper-seen";
let marked = 0;

export async function helperSeen(state: "idle" | "drawing" | "back"): Promise<void> {
  // not at every idle ask: that would double the storage requests of a helper with nothing to do
  if (state === "idle" && Date.now() - marked < 3 * 60_000) return;
  marked = Date.now();
  await kv()
    ?.set(KEY, String(marked), (state === "drawing" ? 20 : 6) * 60)
    .catch(() => {
      marked = 0;
    });
}

/** false when we cannot tell */
export async function helperAway(): Promise<boolean> {
  const store = kv();
  if (!store) return false;
  return (await store.get(KEY).catch(() => "unknown")) === null;
}
