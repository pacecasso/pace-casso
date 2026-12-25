"use client";

import { useSyncExternalStore } from "react";

declare global {
  interface Window {
    /** public/install.js */
    paceInstall?: { state: "" | "prompt" | "ios"; install: () => void };
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("paceinstall", onChange);
  return () => window.removeEventListener("paceinstall", onChange);
}

/** Shown only where the browser can install the site, and gone once it is installed. */
export default function InstallAppButton({ className }: { className?: string }) {
  const can = useSyncExternalStore(subscribe, () => Boolean(window.paceInstall?.state), () => false);
  if (!can) return null;
  return (
    <button type="button" className={className} onClick={() => window.paceInstall?.install()}>
      Install app
    </button>
  );
}
