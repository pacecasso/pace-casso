"use client";

import Link from "next/link";
import {
  CITY_PRESETS,
  CITY_PRESETS_ORDERED,
  DEFAULT_CITY_ID,
} from "../lib/cityPresets";

type Props = {
  selectedCityId: string;
  onSelectCityId: (id: string) => void;
  onContinue: () => void;
  /** the ready routes and starter shapes */
  onPickShape: () => void;
};

export default function StepCityGate({
  selectedCityId,
  onSelectCityId,
  onContinue,
  onPickShape,
}: Props) {
  const preset = CITY_PRESETS[selectedCityId] ?? CITY_PRESETS[DEFAULT_CITY_ID];

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-3 py-4 sm:gap-5 sm:py-6">
      <Link href="/create" className="pace-link-back">
        ← Upload or draw
      </Link>
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="flex items-center gap-2 font-bebas text-xs tracking-[0.2em] text-pace-yellow">
          <span className="inline-block h-px w-6 bg-pace-yellow" aria-hidden />
          Step 1
          <span className="inline-block h-px w-6 bg-pace-yellow" aria-hidden />
        </p>
        <h2 className="font-pace-heading text-2xl uppercase leading-tight tracking-tight text-pace-ink sm:text-3xl">
          Pick your city
        </h2>
        <p className="max-w-md font-dm text-xs leading-relaxed text-pace-muted sm:text-sm">
          Where are you running? More cities soon!
        </p>
      </div>

      <div className="w-full max-w-sm rounded-xl border border-pace-line bg-pace-white p-4 shadow-sm sm:p-5">
        <label
          htmlFor="city-picker"
          className="block font-bebas text-xs tracking-[0.14em] text-pace-muted"
        >
          City
        </label>
        <select
          id="city-picker"
          value={selectedCityId}
          onChange={(e) => onSelectCityId(e.target.value)}
          className="font-dm mt-2 w-full rounded-lg border border-pace-line bg-pace-panel px-3 py-3 text-base font-medium text-pace-ink outline-none transition focus:border-pace-yellow focus:ring-4 focus:ring-pace-yellow/25"
        >
          {CITY_PRESETS_ORDERED.map((city) => (
            <option key={city.id} value={city.id}>
              {city.label}
              {city.region ? ` — ${city.region}` : ""}
            </option>
          ))}
        </select>

        {preset.tagline && (
          <p className="mt-3 text-[12px] leading-relaxed text-pace-muted">
            {preset.tagline}
          </p>
        )}

      </div>

      <button
        type="button"
        onClick={onContinue}
        className="pace-btn-primary px-8"
      >
        Draw in {preset.label}
      </button>

      <button
        type="button"
        onClick={onPickShape}
        className="pace-tap text-sm font-semibold text-pace-blue underline underline-offset-2"
      >
        Or start from a ready-made shape
      </button>
    </div>
  );
}
