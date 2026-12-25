import crypto from "node:crypto";
import type { Kv } from "./kv";
import { SESSION_DAYS } from "./profiles";

/** what the profile endpoints share: the sign-in cookie and the limit on tries */
const COOKIE = "pc_profile";

export function sessionToken(req: Request): string | null {
  const m = (req.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{20,100})(?:;|$)`));
  return m ? m[1] : null;
}

export function sessionCookie(token: string | null): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${token ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? SESSION_DAYS * 86_400 : 0}${secure}`;
}

/** true when this address has asked more than `max` times in the hour */
export async function tooMany(kv: Kv, req: Request, what: string, max: number): Promise<boolean> {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "none";
  return (await kv.hit(`${what}:tries:${crypto.createHash("sha256").update(ip).digest("hex").slice(0, 24)}`)) > max;
}
