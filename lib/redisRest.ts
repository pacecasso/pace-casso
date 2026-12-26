/**
 * Minimal Upstash Redis REST client (plain fetch, no SDK).
 *
 * Added Oct 26 when the Vercel Blob store stayed suspended for weeks after
 * the Sep 26 poll burned its Hobby operation allowance: job records and
 * the /draw queue move here whenever Redis is configured. The Vercel
 * Marketplace Upstash integration sets KV_REST_API_URL / KV_REST_API_TOKEN;
 * a direct Upstash database uses the UPSTASH_REDIS_REST_* names.
 *
 * PACE_KV_* is the database in Ralph's own Vercel account (moved Dec 26). It
 * goes first: the plain KV_* names came along with the move and still point
 * at the old database, which gets no new data any more.
 */
const NAMES = [
  ["PACE_KV_REST_API_URL", "PACE_KV_REST_API_TOKEN"],
  ["KV_REST_API_URL", "KV_REST_API_TOKEN"],
  ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
];

function config(): { url: string; token: string } | null {
  // an address always goes with its own key
  for (const [u, t] of NAMES) {
    const url = process.env[u]?.trim();
    const token = process.env[t]?.trim();
    if (url && token) return { url: url.replace(/\/$/, ""), token };
  }
  return null;
}

export function redisConfigured(): boolean {
  return config() !== null;
}

/** Run one Redis command, e.g. redis(["SET", "k", "v"]). Throws on a Redis error. */
export async function redis<T = unknown>(command: (string | number)[]): Promise<T> {
  const c = config();
  if (!c) throw new Error("Redis not configured");
  const res = await fetch(c.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command.map(String)),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!res.ok || body.error) throw new Error(`Redis ${command[0]}: ${body.error ?? res.status}`);
  return body.result as T;
}
