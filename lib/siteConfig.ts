/** Our pages elsewhere. public/landing.html has its own copy of these links in its footer. */
export const SOCIAL_LINKS: { label: string; href: string }[] = [
  { label: "Instagram", href: "https://www.instagram.com/pacecasso/" },
  { label: "Facebook", href: "https://www.facebook.com/pacecasso" },
  { label: "TikTok", href: "https://www.tiktok.com/@pacecasso" },
];

/** Handle for share copy (no @ required in env). */
export function getShareTwitterHandle(): string {
  return process.env.NEXT_PUBLIC_SOCIAL_X_HANDLE?.trim() || "pacecasso";
}
