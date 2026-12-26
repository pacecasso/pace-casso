import type { RouteLineString } from "./routeTypes";
import type { LegMode, TapRouteState } from "./tapRoute";
import type { CityPreset } from "./cityPresets";
import { CITY_PRESETS, DEFAULT_CITY_ID } from "./cityPresets";

export type NormalizedPointDraft = { x: number; y: number };

export type AnchorLocationDraft = {
  anchorLatLngs: [number, number][];
  center: [number, number];
  rotationDeg: number;
  scale: number;
  connectorSegmentIndices?: number[];
  preferredSnappedRoute?: RouteLineString;
};

/** What someone drew by hand in one city, with each of the two drawing tools. */
export type CityDrawing = {
  tap?: TapRouteState;
  sketch?: [number, number][][];
};
/** City id -> drawing, so looking at another city never costs you your work. */
export type Drawings = Record<string, CityDrawing>;

export type CreateDraftV1 = {
  version: 1;
  updatedAt: string;
  currentStep: number;
  selectedCityId: string;
  sourceKind: "image" | "freehand" | null;
  contourCoordinates: NormalizedPointDraft[] | null;
  sketchApproved: boolean;
  anchorLocation: AnchorLocationDraft | null;
  snappedRoute: RouteLineString | null;
  editedRoute: RouteLineString | null;
  finalRoute: RouteLineString | null;
  /** Downscaled uploaded image as a data URL. Persisted so the Claude vision
   *  auto-placement still works after a page refresh. Skipped if too large to
   *  fit localStorage comfortably. */
  uploadedImageBase64: string | null;
  drawings?: Drawings;
  /** Which drawing tool was open. */
  freehandStyle?: "tap" | "sketch";
};

/** Cap in characters (~1 MB). localStorage quota is typically 5 MB per origin,
 *  but we leave headroom for the rest of the draft + other localStorage uses. */
const MAX_PERSISTED_IMAGE_CHARS = 1_500_000;

const KEY = "pacecasso-create-draft-v1";

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isValidNormalizedPoint(v: unknown): v is NormalizedPointDraft {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  return isFiniteNum(p.x) && isFiniteNum(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

function isValidLatLng(v: unknown): v is [number, number] {
  if (!Array.isArray(v) || v.length < 2) return false;
  return isFiniteNum(v[0]) && isFiniteNum(v[1]) && v[0] >= -90 && v[0] <= 90 && v[1] >= -180 && v[1] <= 180;
}

function isValidRouteCoords(coords: unknown): coords is [number, number][] {
  return Array.isArray(coords) && coords.length >= 2 && coords.every(isValidLatLng);
}

function sanitizeDistanceMeters(value: unknown): number | undefined {
  return isFiniteNum(value) && value >= 0 ? value : undefined;
}

function sanitizeRoute(value: unknown): RouteLineString | null {
  if (!value || typeof value !== "object") return null;
  const route = value as Partial<RouteLineString>;
  if (!isValidRouteCoords(route.coordinates)) return null;
  return {
    coordinates: route.coordinates,
    distanceMeters: sanitizeDistanceMeters(route.distanceMeters),
    blockWaypoints: isValidRouteCoords(route.blockWaypoints)
      ? route.blockWaypoints
      : undefined,
    preserveBlockWaypoints:
      route.preserveBlockWaypoints === true ? true : undefined,
    verified: route.verified === true ? true : undefined,
  };
}

function sanitizeLegMode(m: unknown): LegMode | null {
  if (m === "streets" || m === "straight") return m;
  const drawn = (m as { drawn?: unknown } | null)?.drawn;
  return Array.isArray(drawn) && drawn.every(isValidLatLng) ? { drawn } : null;
}

function sanitizeDrawings(value: unknown): Drawings {
  const out: Drawings = {};
  if (!value || typeof value !== "object") return out;
  for (const [cityId, raw] of Object.entries(value)) {
    if (!CITY_PRESETS[cityId] || !raw || typeof raw !== "object") continue;
    const { tap, sketch } = raw as { tap?: Partial<TapRouteState>; sketch?: unknown };
    const drawing: CityDrawing = {};
    if (tap && Array.isArray(tap.points) && tap.points.length && tap.points.every(isValidLatLng)) {
      const modes = Array.isArray(tap.modes) ? tap.modes.map(sanitizeLegMode) : [];
      if (modes.length === tap.points.length - 1 && modes.every((m) => m !== null)) {
        drawing.tap = { points: tap.points, modes: modes as LegMode[] };
      }
    }
    if (Array.isArray(sketch) && sketch.length && sketch.every((s) => Array.isArray(s) && s.length && s.every(isValidLatLng))) {
      drawing.sketch = sketch as [number, number][][];
    }
    if (drawing.tap || drawing.sketch) out[cityId] = drawing;
  }
  return out;
}

export function hasDrawing(drawings: Drawings | undefined): boolean {
  return Object.values(drawings ?? {}).some((d) => d.tap?.points.length || d.sketch?.length);
}

/** A ready-made route or starter shape somebody opened, past the picking. */
export function isPickedShape(d: CreateDraftV1 | null): boolean {
  return d?.sourceKind === "image" && d.currentStep >= 4;
}

/**
 * What the DRAW button opens. Always drawing: your own drawing if there is
 * one, else the city list. Never the list of ready-made shapes, nor a shape
 * picked from it, just because that was open last.
 */
export function draftForDrawing(d: CreateDraftV1 | null): CreateDraftV1 | null {
  if (!d || d.sourceKind === "freehand") return d;
  const blank: CreateDraftV1 = {
    ...d,
    currentStep: 0,
    sourceKind: null,
    contourCoordinates: null,
    sketchApproved: false,
    anchorLocation: null,
    snappedRoute: null,
    editedRoute: null,
    finalRoute: null,
    uploadedImageBase64: null,
  };
  // the picked shape is still saved; stop at the city list, so a tap on DRAW
  // alone does not replace it
  if (isPickedShape(d)) return blank;
  const drawn = (id: string) => hasDrawing({ [id]: d.drawings?.[id] ?? {} });
  const city = drawn(d.selectedCityId) ? d.selectedCityId : Object.keys(d.drawings ?? {}).find(drawn);
  if (!city) return blank;
  return { ...blank, currentStep: 2, sourceKind: "freehand", sketchApproved: true, selectedCityId: city };
}

function validConnectorSegmentIndices(
  value: unknown,
  anchorCount: number,
): number[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const max = Math.max(0, anchorCount - 2);
  const out = value
    .filter((v): v is number => Number.isInteger(v) && v >= 0 && v <= max)
    .slice(0, 64);
  return out.length ? [...new Set(out)].sort((a, b) => a - b) : undefined;
}

export function loadCreateDraft(): CreateDraftV1 | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const d = parsed as Partial<CreateDraftV1>;
    if (d.version !== 1) return null;
    if (typeof d.currentStep !== "number" || d.currentStep < 0 || d.currentStep > 6) {
      return null;
    }
    if (
      d.sourceKind !== null &&
      d.sourceKind !== "image" &&
      d.sourceKind !== "freehand"
    ) {
      return null;
    }
    const cityId =
      typeof d.selectedCityId === "string" && CITY_PRESETS[d.selectedCityId]
        ? d.selectedCityId
        : DEFAULT_CITY_ID;
    return {
      version: 1,
      updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : new Date().toISOString(),
      currentStep: d.currentStep,
      selectedCityId: cityId,
      sourceKind: d.sourceKind ?? null,
      contourCoordinates:
        Array.isArray(d.contourCoordinates) &&
        d.contourCoordinates.length >= 2 &&
        d.contourCoordinates.every(isValidNormalizedPoint)
          ? (d.contourCoordinates as NormalizedPointDraft[])
          : null,
      sketchApproved: d.sketchApproved === true,
      anchorLocation: (() => {
        const al = d.anchorLocation as AnchorLocationDraft | undefined;
        if (!al || typeof al !== "object") return null;
        if (!isValidRouteCoords(al.anchorLatLngs)) return null;
        if (!isValidLatLng(al.center)) return null;
        if (!isFiniteNum(al.rotationDeg) || !isFiniteNum(al.scale)) return null;
        return {
          ...al,
          connectorSegmentIndices: validConnectorSegmentIndices(
            al.connectorSegmentIndices,
            al.anchorLatLngs.length,
          ),
          preferredSnappedRoute:
            sanitizeRoute(al.preferredSnappedRoute) ?? undefined,
        };
      })(),
      snappedRoute: sanitizeRoute(d.snappedRoute),
      editedRoute: sanitizeRoute(d.editedRoute),
      finalRoute: sanitizeRoute(d.finalRoute),
      uploadedImageBase64:
        typeof d.uploadedImageBase64 === "string" &&
        d.uploadedImageBase64.startsWith("data:image/") &&
        d.uploadedImageBase64.length <= MAX_PERSISTED_IMAGE_CHARS * 1.2
          ? d.uploadedImageBase64
          : null,
      drawings: sanitizeDrawings(d.drawings),
      freehandStyle: d.freehandStyle === "sketch" ? "sketch" : "tap",
    };
  } catch {
    return null;
  }
}

export function reconcileDraft(d: CreateDraftV1): CreateDraftV1 {
  let {
    currentStep,
    sourceKind,
    contourCoordinates,
    sketchApproved,
    anchorLocation,
    snappedRoute,
    editedRoute,
    finalRoute,
    uploadedImageBase64,
  } = { ...d };

  const hadMovedPastImageSketch =
    d.sourceKind === "image" &&
    (d.sketchApproved === true || d.currentStep >= 4 || d.anchorLocation != null);

  if (sourceKind == null) {
    if (currentStep >= 2) currentStep = 1;
    contourCoordinates = null;
    sketchApproved = false;
    anchorLocation = null;
    snappedRoute = null;
    editedRoute = null;
    finalRoute = null;
    uploadedImageBase64 = null;
  }

  if (sourceKind === "image") {
    if (currentStep >= 3 && (!contourCoordinates || contourCoordinates.length < 2)) {
      currentStep = Math.min(currentStep, 2);
      sketchApproved = false;
      anchorLocation = null;
      snappedRoute = null;
      editedRoute = null;
      finalRoute = null;
    } else if (currentStep >= 3) {
      sketchApproved = hadMovedPastImageSketch;
    } else {
      sketchApproved = false;
    }
    if (currentStep >= 4 && !anchorLocation) {
      currentStep = 3;
      snappedRoute = null;
      editedRoute = null;
      finalRoute = null;
    }
  }
  if (sourceKind === "freehand") {
    sketchApproved = true;
    if (currentStep >= 4 && !anchorLocation) {
      currentStep = 2;
      snappedRoute = null;
      editedRoute = null;
      finalRoute = null;
    }
  }
  if (currentStep >= 5 && !snappedRoute) {
    currentStep = 4;
    editedRoute = null;
    finalRoute = null;
  }
  if (currentStep >= 6 && !d.finalRoute && !d.editedRoute) {
    currentStep = 5;
    finalRoute = null;
  }

  return {
    ...d,
    currentStep,
    contourCoordinates,
    sketchApproved,
    anchorLocation,
    snappedRoute,
    editedRoute,
    finalRoute,
    uploadedImageBase64,
  };
}

export function saveCreateDraft(
  draft: Omit<CreateDraftV1, "version" | "updatedAt">,
): void {
  if (typeof window === "undefined") return;
  try {
    // Drop the image if it's too big to persist comfortably — the draft should
    // still save (route state, etc.). On refresh the user will just lose the
    // image and vision will quietly disable for that shape.
    const safeImage =
      draft.uploadedImageBase64 &&
      draft.uploadedImageBase64.length <= MAX_PERSISTED_IMAGE_CHARS
        ? draft.uploadedImageBase64
        : null;

    const payload: CreateDraftV1 = {
      version: 1,
      updatedAt: new Date().toISOString(),
      ...draft,
      uploadedImageBase64: safeImage,
    };
    localStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    /* quota or private mode — try again without the image if it was present */
    if (draft.uploadedImageBase64) {
      try {
        const payload: CreateDraftV1 = {
          version: 1,
          updatedAt: new Date().toISOString(),
          ...draft,
          uploadedImageBase64: null,
        };
        localStorage.setItem(KEY, JSON.stringify(payload));
      } catch {
        /* give up */
      }
    }
  }
}

export function clearCreateDraft(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(KEY);
    // Start over also abandons any async route-search state — a kept job
    // pointer would re-apply the old design's result onto the new flow.
    localStorage.removeItem("pacecasso.activeRouteJob.v1");
    localStorage.removeItem("pacecasso.step2.searchState.v1");
  } catch {
    /* ignore */
  }
}

export function cityPresetFromDraftId(id: string): CityPreset {
  return CITY_PRESETS[id] ?? CITY_PRESETS[DEFAULT_CITY_ID];
}
