import type { CuratedRun } from "./curatedManhattanRuns";
import { alongMeters, type LatLng } from "./turnCues";
import routes from "./data/draw-gallery-routes.json";

/**
 * Gallery routes that came out of /draw, chosen by Ralph (Dec 25). `brand`: a
 * company's logo, shown on /branded and not in the gallery. None is a
 * visitor's upload. Coordinates: lib/data/draw-gallery-routes.json, the
 * engine's route with points that lie on a straight line dropped.
 */
const CARDS: { id: keyof typeof routes; title: string; icon: string; place: string; blurb: string; brand?: string }[] = [
  { id: "draw-umbrella", title: "Umbrella", icon: "☂️", place: "East New York & City Line", blurb: "Three panels and a hooked handle. A half marathon, then another 6 km (3.7 mi)." },
  { id: "draw-rabbit", title: "Manhattan Rabbit", icon: "🐇", place: "Chelsea to the Lower East Side", blurb: "Ears by the Hudson, nose by the East River." },
  { id: "draw-anchor", title: "Downtown Anchor", icon: "⚓", place: "East Village to Chinatown", blurb: "Dropped between two rivers, with the hooks curling up on both sides." },
  { id: "draw-leaf", title: "The Leaf", icon: "🌿", place: "Chelsea to the Lower East Side", blurb: "Seven points, river to river. Take it easy on the corners." },
  { id: "draw-smiley", title: "Brooklyn Smiley", icon: "🙂", place: "Bed-Stuy, Williamsburg & Bushwick", blurb: "A round face with two eyes and a small straight smile." },
  { id: "draw-frog", title: "Downtown Frog", icon: "🐸", place: "Greenwich Village to the Lower East Side", blurb: "Sitting up, eye on the Hudson, folded legs by the East River." },
  { id: "draw-wu-tang", title: "Wu-Tang", icon: "🐝", place: "Greenwich Village to Chinatown", blurb: "The W, right across downtown Manhattan." },

  { id: "draw-gas-manhattan", brand: "Gas Digital", title: "GAS Downtown", icon: "⛽", place: "Nolita & the Lower East Side", blurb: "Three big letters between Houston Street and Broome." },
  { id: "draw-gas", brand: "Gas Digital", title: "GAS Brooklyn", icon: "⛽", place: "East Flatbush, Brooklyn", blurb: "The same letters on a square street grid. Short enough for a lunch run." },
  { id: "draw-gas-digital", brand: "Gas Digital", title: "Gas Digital", icon: "🎧", place: "Downtown Manhattan", blurb: "The whole logo: the pump, the hose and the man in headphones." },
  { id: "draw-apple-short", brand: "Apple", title: "Apple", icon: "🍎", place: "Greenwich Village to Chinatown", blurb: "Bite on the right and a leaf on top. Starts and ends at the same corner." },
  { id: "draw-apple", brand: "Apple", title: "Apple, the long one", icon: "🍎", place: "Greenwich Village to the Lower East Side", blurb: "Bite on the right and a leaf on top." },
  { id: "draw-nike-short", brand: "Nike", title: "Nike", icon: "👟", place: "Bushwick, Brooklyn", blurb: "The whole swoosh, short enough for a weekday run." },
  { id: "draw-nike", brand: "Nike", title: "Nike, the long one", icon: "👟", place: "Bed-Stuy, Bushwick & Ridgewood", blurb: "One long swoosh from Brooklyn up into Queens." },
  { id: "draw-mcdonalds", brand: "McDonald's", title: "McDonald's", icon: "🍟", place: "Jackson Heights & East Elmhurst, Queens", blurb: "The arches, standing on the avenues of Queens." },
  { id: "draw-strava", brand: "Strava", title: "Strava", icon: "🔺", place: "Astoria to Elmhurst, Queens", blurb: "Both peaks, the big one up and the small one down." },
  { id: "draw-chanel", brand: "Chanel", title: "Chanel", icon: "🖤", place: "Greenwich Village to Chinatown", blurb: "Two Cs, back to back, across downtown Manhattan." },
  { id: "draw-mitsubishi", brand: "Mitsubishi", title: "Mitsubishi", icon: "♦️", place: "Chelsea to the East Village", blurb: "Three diamonds that meet near Gramercy." },
];

export const DRAW_GALLERY_RUNS: CuratedRun[] = CARDS.map(({ id, title, icon, place, blurb, brand }) => {
  const coords = routes[id] as LatLng[];
  const distanceKm = Math.round(alongMeters(coords)[coords.length - 1] / 100) / 10;
  return { id, title, icon, area: place, blurb, distanceKm, coords, fromDraw: true, brand };
});

export function getDrawGalleryRun(id: string): CuratedRun | undefined {
  return DRAW_GALLERY_RUNS.find((r) => r.id === id);
}
