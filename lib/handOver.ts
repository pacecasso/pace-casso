/** a phone or tablet: its downloads go to a Files app, not a Downloads folder, and it has a share sheet */
export const onTouchScreen = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

const canShare = (file: File) => typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });

/** saves a file the page made; returns its name */
export function saveFile(file: File): string {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return file.name;
}

/** opens the share menu with the file; "closed": nothing was chosen, "failed": the browser would not do it */
async function share(file: File): Promise<"shared" | "closed" | "failed"> {
  try {
    await navigator.share({ files: [file] });
    return "shared";
  } catch (e) {
    return (e as Error).name === "AbortError" ? "closed" : "failed";
  }
}

/**
 * Hands a finished picture to the person. On a phone that is the phone's own
 * share sheet (save to Photos, Instagram, Messages): a download there lands in
 * the Files app, where nobody looks for a picture. Everywhere else, and on a
 * phone that cannot share a file, it is downloaded. null: the share sheet was
 * closed without choosing.
 */
export async function handOver(blob: Blob, name: string): Promise<"picture" | "shared" | null> {
  const file = new File([blob], name, { type: "image/png" });
  if (onTouchScreen() && canShare(file)) {
    const how = await share(file);
    // failed (the picture took too long to make and the tap no longer counts): download it
    if (how !== "failed") return how === "shared" ? "shared" : null;
  }
  saveFile(file);
  return "picture";
}

/**
 * Can this browser put a GPX file in the share menu? (Ralph, Dec 26: "so that
 * the user can send it to their running app of choice".) Each browser has its
 * own list of kinds of file it lets through, so it is asked, never assumed.
 * Which apps then show up is up to the phone.
 */
export const canShareGpx = () => canShare(new File(["<gpx/>"], "route.gpx", { type: "application/gpx+xml" }));

/** the share menu with a route file; where that fails the file is saved instead */
export async function shareRouteFile(file: File): Promise<"shared" | "saved" | null> {
  const how = await share(file);
  if (how === "failed") saveFile(file);
  return how === "shared" ? "shared" : how === "failed" ? "saved" : null;
}
