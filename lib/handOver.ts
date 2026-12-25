/** a phone or tablet: its downloads go to a Files app, not a Downloads folder, and it has a share sheet */
export const onTouchScreen = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

/**
 * Hands a finished picture to the person. On a phone that is the phone's own
 * share sheet (save to Photos, Instagram, Messages): a download there lands in
 * the Files app, where nobody looks for a picture. Everywhere else, and on a
 * phone that cannot share a file, it is downloaded. null: the share sheet was
 * closed without choosing.
 */
export async function handOver(blob: Blob, name: string): Promise<"picture" | "shared" | null> {
  if (onTouchScreen() && typeof navigator.canShare === "function") {
    const files = [new File([blob], name, { type: "image/png" })];
    if (navigator.canShare({ files })) {
      try {
        await navigator.share({ files });
        return "shared";
      } catch (e) {
        // closed without choosing: nothing to report. Anything else (the
        // picture took too long to make and the tap no longer counts): download it.
        if ((e as Error).name === "AbortError") return null;
      }
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return "picture";
}
