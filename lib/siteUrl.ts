/**
 * Where the site lives, for link previews and share text. A vercel.app address
 * is private (visitors get a 404), so it is never used, whatever the setting says.
 */
export function siteUrlFrom(setting: string | undefined, production: boolean): string {
  const url = setting?.trim().replace(/\/$/, "");
  if (url && !/\.vercel\.app$/i.test(url) && !(production && /\/\/localhost\b/i.test(url))) return url;
  return production ? "https://www.pacecasso.com" : "http://localhost:3000";
}

export function getSiteUrl(): string {
  return siteUrlFrom(process.env.NEXT_PUBLIC_SITE_URL, process.env.NODE_ENV === "production");
}
