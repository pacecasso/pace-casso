"use client";

import { useState, type FormEvent } from "react";
import { Avatar } from "./PcrCard";

export type Details = { name: string; email: string; city: string; /** undefined = leave it as it is */ photo?: string | null };

const SIZE = 256;

/** a small square JPEG of the middle of the picture; redrawing it also drops where and when it was taken */
async function squarePhoto(file: File): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error("We could not open that picture. Try a JPG or PNG.");
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, SIZE, SIZE);
  const side = Math.min(bmp.width, bmp.height);
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  for (const q of [0.85, 0.7, 0.5]) {
    const url = c.toDataURL("image/jpeg", q);
    if (url.length < 58_000) return url;
  }
  throw new Error("We could not make that picture small enough. Try another one.");
}

const input = "mt-1 w-full max-w-sm rounded border border-pace-line bg-pace-white px-3 py-2 text-base";

export default function ProfileForm({
  start,
  startPhoto,
  busy,
  button,
  mail,
  onSave,
  onCancel,
}: {
  start: { name: string; email: string; city: string };
  startPhoto: string | null;
  busy: boolean;
  button: string;
  /** can the site send email? */
  mail: boolean;
  onSave: (d: Details) => void;
  onCancel?: () => void;
}) {
  const [d, setD] = useState<Details>(start);
  const [problem, setProblem] = useState<string | null>(null);
  const photo = d.photo === undefined ? startPhoto : d.photo;
  const set = (part: Partial<Details>) => setD((was) => ({ ...was, ...part }));

  return (
    <form
      className="mt-3 space-y-4"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSave(d);
      }}
    >
      <div className="flex items-center gap-4">
        <Avatar photo={photo} name={d.name || "?"} className="h-20 w-20 text-3xl" />
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label htmlFor="profile-photo" className="pace-btn-ghost pace-btn-ghost--sm cursor-pointer">
            {photo ? "Change picture" : "Add a picture"}
          </label>
          <input
            id="profile-photo"
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              setProblem(null);
              if (file)
                squarePhoto(file).then(
                  (p) => set({ photo: p }),
                  (err: Error) => setProblem(err.message),
                );
            }}
          />
          {photo ? (
            <button type="button" className="underline underline-offset-2" onClick={() => set({ photo: null })}>
              Remove
            </button>
          ) : null}
        </div>
      </div>
      {problem ? <p className="text-sm text-red-700">{problem}</p> : null}
      <div>
        <label htmlFor="profile-name" className="block text-xs font-semibold">
          Full name
        </label>
        <input id="profile-name" required maxLength={40} autoComplete="name" value={d.name} onChange={(e) => set({ name: e.target.value })} className={input} />
      </div>
      <div>
        <label htmlFor="profile-email" className="block text-xs font-semibold">
          Email <span className="font-normal text-pace-muted">{mail ? "(optional, only you see it; lets you back in if you lose your phone)" : "(optional, only you see it; we do not send email yet)"}</span>
        </label>
        <input id="profile-email" type="email" maxLength={254} autoComplete="email" value={d.email} onChange={(e) => set({ email: e.target.value })} className={input} />
      </div>
      <div>
        <label htmlFor="profile-city" className="block text-xs font-semibold">
          Home city <span className="font-normal text-pace-muted">(optional)</span>
        </label>
        <input id="profile-city" maxLength={40} autoComplete="address-level2" value={d.city} onChange={(e) => set({ city: e.target.value })} className={input} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="pace-btn-primary px-6 py-3 text-sm disabled:opacity-60">
          {button}
        </button>
        {onCancel ? (
          <button type="button" className="pace-btn-ghost pace-btn-ghost--sm" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}
