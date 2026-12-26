"use client";

import { ImageIcon, PencilLine } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { hasDrawing, isPickedShape, loadCreateDraft } from "../lib/createDraftStorage";

const CARD =
  "pace-card-editorial group flex flex-row items-center gap-4 p-5 text-left shadow-sm transition hover:border-pace-yellow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pace-yellow focus-visible:ring-offset-2 active:scale-[0.99] sm:flex-col sm:p-8 sm:text-center";
const ICON =
  "flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-pace-yellow bg-pace-yellow/20 text-pace-ink transition group-hover:bg-pace-yellow/40";

export default function CreateChoice() {
  // DRAW reopens whatever was left there; only "Start over" clears it
  const [unfinished, setUnfinished] = useState(false);
  const [pickedShape, setPickedShape] = useState(false);
  useEffect(() => {
    const draft = loadCreateDraft();
    setPickedShape(isPickedShape(draft));
    setUnfinished(hasDrawing(draft?.drawings) || (draft?.sourceKind === "freehand" && draft.currentStep >= 4));
  }, []);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-center font-pace-heading text-3xl uppercase tracking-wide text-pace-blue sm:text-4xl">
        Create your run
      </h1>
      <p className="mt-3 text-center text-sm text-pace-muted">Got a picture, or want to draw it yourself?</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Link href="/draw" className={CARD}>
          <span className={ICON}>
            <ImageIcon className="h-6 w-6" aria-hidden />
          </span>
          <span>
            <span className="block font-pace-heading text-2xl uppercase tracking-wide">Upload</span>
            <span className="mt-1 block text-sm text-pace-muted">A logo or any picture. We put it on the streets. New York City only for now.</span>
          </span>
        </Link>
        <Link href="/create/draw?draw=1" className={CARD}>
          <span className={ICON}>
            <PencilLine className="h-6 w-6" aria-hidden />
          </span>
          <span>
            <span className="block font-pace-heading text-2xl uppercase tracking-wide">Draw</span>
            <span className="mt-1 block text-sm text-pace-muted">{unfinished ? "Your last drawing is right where you left it." : "Tap out your own route on the map. Works in 5 cities."}</span>
          </span>
        </Link>
      </div>
      {pickedShape ? (
        <p className="mt-6 text-center text-sm">
          <Link href="/create/draw" className="pace-tap font-semibold text-pace-blue underline underline-offset-2">
            Back to the shape you picked →
          </Link>
        </p>
      ) : null}
    </div>
  );
}
