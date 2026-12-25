import type { CuratedRun } from "./curatedManhattanRuns";
import { alongMeters, type LatLng } from "./turnCues";
import routes from "./data/draw-gallery-routes.json";

/**
 * Gallery routes that came out of /draw (Ralph, Dec 25: "add a bunch of those
 * images we already have as gallery images"). All are our own test pictures
 * or Gas Digital's logo; no visitor's upload and no other company's logo.
 * Coordinates: lib/data/draw-gallery-routes.json, the engine's route with
 * points that lie on a straight line dropped.
 */
const CARDS: { id: keyof typeof routes; title: string; icon: string; place: string; blurb: string }[] = [
  { id: "draw-gas", title: "GAS", icon: "⛽", place: "East Flatbush, Brooklyn", blurb: "Three big letters on a square street grid. Short enough for a lunch run." },
  { id: "draw-gas-pump", title: "Gas Pump", icon: "⛽", place: "East New York, Brooklyn", blurb: "A pump with its window, and the hose hanging off the side." },
  { id: "draw-gas-digital", title: "Gas Digital", icon: "🎧", place: "Downtown Manhattan", blurb: "The whole Gas Digital logo: the pump, the hose and the man in headphones." },
  { id: "draw-car", title: "Brooklyn Car", icon: "🚗", place: "Midwood & Gravesend, Brooklyn", blurb: "Roof, hood and two wheels on south Brooklyn's long straight avenues." },
  { id: "draw-anchor", title: "Downtown Anchor", icon: "⚓", place: "East Village to Chinatown", blurb: "Dropped between two rivers, with the hooks curling up on both sides." },
  { id: "draw-umbrella", title: "Umbrella", icon: "☂️", place: "East New York & City Line", blurb: "Three panels and a hooked handle, about a half marathon and a bit more." },
  { id: "draw-rabbit", title: "Manhattan Rabbit", icon: "🐇", place: "Chelsea to the Lower East Side", blurb: "Ears by the Hudson, nose by the East River." },
  { id: "draw-smiley", title: "Brooklyn Smiley", icon: "🙂", place: "Bed-Stuy, Williamsburg & Bushwick", blurb: "A round face with two eyes and a small straight smile." },
  { id: "draw-penguin", title: "Queens Penguin", icon: "🐧", place: "Jackson Heights, Elmhurst & Corona", blurb: "Eyes, beak, belly, wings and feet. An ultra: bring friends and split it." },
];

export const DRAW_GALLERY_RUNS: CuratedRun[] = CARDS.map(({ id, title, icon, place, blurb }) => {
  const coords = routes[id] as LatLng[];
  const distanceKm = Math.round(alongMeters(coords)[coords.length - 1] / 100) / 10;
  return { id, title, icon, area: place, blurb, distanceKm, coords, fromDraw: true };
});

export function getDrawGalleryRun(id: string): CuratedRun | undefined {
  return DRAW_GALLERY_RUNS.find((r) => r.id === id);
}
