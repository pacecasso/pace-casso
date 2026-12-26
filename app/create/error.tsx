"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function CreateError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-pace-warm px-4 text-center font-dm">
      <div className="max-w-md space-y-2">
        <h1 className="font-bebas text-2xl tracking-wide text-pace-ink">
          Create flow hit a snag
        </h1>
        <p className="text-sm leading-relaxed text-pace-muted">
          The map tools sometimes need a refresh. Your saved draft may still be
          in this browser after you reload.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-lg border border-pace-line bg-pace-white px-5 py-2.5 text-sm font-semibold text-pace-ink shadow-sm transition hover:border-pace-yellow"
        >
          Try again
        </button>
        <Link
          href="/create/draw"
          className="rounded-lg bg-pace-yellow px-5 py-2.5 text-sm font-semibold text-pace-ink transition hover:opacity-90"
        >
          Reload create
        </Link>
        <Link
          href="/landing.html"

          prefetch={false}
          className="text-sm font-medium text-pace-blue underline-offset-2 hover:underline"
        >
          Home
        </Link>
      </div>
    </main>
  );
}
