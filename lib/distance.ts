/** Distance text. Apart from runnerProfile.ts, whose React hook cannot be loaded by pages made on the server. */
export type DistanceUnit = "km" | "mi";
export const KM_PER_MI = 1.609344;

/** both units, the runner's own first (Ralph, Dec 25): "6.1 km (3.8 mi)" */
export function formatDistance(distanceKm: number, unit: DistanceUnit): string {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return unit === "mi" ? "— mi" : "— km";
  }
  const km = `${distanceKm.toFixed(1)} km`;
  const mi = `${(distanceKm / KM_PER_MI).toFixed(1)} mi`;
  return unit === "mi" ? `${mi} (${km})` : `${km} (${mi})`;
}

/** a sentence from the drawing engine that says "25 km" -> "25 km (15.5 mi)" */
export function withMiles(text: string): string {
  return text.replace(/(\d+(?:\.\d+)?) km\b(?! \()/g, (all, km: string) => `${all} (${(Number(km) / KM_PER_MI).toFixed(1)} mi)`);
}
