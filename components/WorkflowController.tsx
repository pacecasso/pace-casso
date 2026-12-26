"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

const CREATE_INTRO_STORAGE_KEY = "pacecasso-create-intro-dismissed-v1";
import { formatDistance } from "../lib/runnerProfile";
import type { RouteLineString } from "../lib/routeTypes";
import type { CuratedRun } from "../lib/curatedManhattanRuns";
import { readyRouteToLine } from "../lib/readyToRunRouteLibrary";
import { safeRouteDistanceMeters } from "../lib/routeExport";
import {
  clearCreateDraft,
  draftForDrawing,
  hasDrawing,
  isPickedShape,
  cityPresetFromDraftId,
  loadCreateDraft,
  reconcileDraft,
  saveCreateDraft,
  type Drawings,
} from "../lib/createDraftStorage";
import { getStepDisplay, type StepNum as DisplayStepNum } from "../lib/workflowStepDisplay";
import {
  CITY_PRESETS,
  DEFAULT_CITY_ID,
  type CityPreset,
} from "../lib/cityPresets";
import Step1ImageUpload, { NormalizedPoint } from "./Step1ImageUpload";
import Step2MapAnchor from "./Step2MapAnchor";
import Step3StreetSnap from "./Step3StreetSnap";
import Step4RouteEditor from "./Step4RouteEditor";
import Step5RouteComplete from "./Step5RouteComplete";
import StepStrokeEdit, { type StrokeEditHandoff } from "./StepStrokeEdit";
import StepCityGate from "./StepCityGate";
import StepFreehandMapDraw from "./StepFreehandMapDraw";
import StepTapRoute from "./StepTapRoute";
import type { TapRouteState } from "../lib/tapRoute";
import { centroidLatLng, latLngPathToNormalizedContour } from "../lib/latLngPathToNormalizedContour";
import StepSourceChoice from "./StepSourceChoice";
import BrandLogo from "./BrandLogo";
import SocialLinks from "./SocialLinks";

type StepNum = DisplayStepNum;

export type AnchorLocation = {
  anchorLatLngs: [number, number][];
  center: [number, number];
  rotationDeg: number;
  scale: number;
  connectorSegmentIndices?: number[];
  preferredSnappedRoute?: RouteLineString;
} | null;

export type { RouteLineString };
function routeCenter(coords: [number, number][]): [number, number] {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const [lat, lng] of coords) {
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
  }
  if (!Number.isFinite(minLat) || !Number.isFinite(minLng)) {
    return CITY_PRESETS.manhattan.defaultCenter;
  }
  return [(minLat + maxLat) / 2, (minLng + maxLng) / 2];
}

function normalizedContourFromRoute(
  coords: [number, number][],
): NormalizedPoint[] {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const [lat, lng] of coords) {
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
  }
  const latSpan = Math.max(maxLat - minLat, 1e-6);
  const lngSpan = Math.max(maxLng - minLng, 1e-6);
  return coords.map(([lat, lng]) => ({
    x: (lng - minLng) / lngSpan,
    y: 1 - (lat - minLat) / latSpan,
  }));
}

export default function WorkflowController() {
  const [currentStep, setCurrentStep] = useState<StepNum>(0);
  const [cityPreset, setCityPreset] = useState<CityPreset>(
    () => CITY_PRESETS[DEFAULT_CITY_ID],
  );
  const [selectedCityId, setSelectedCityId] = useState<string>(DEFAULT_CITY_ID);
  const [sourceKind, setSourceKind] = useState<"image" | "freehand" | null>(
    null,
  );
  const [contourCoordinates, setContourCoordinates] = useState<
    NormalizedPoint[] | null
  >(null);
  /**
   * Original uploaded image as a data-URL. Populated by Step1ImageUpload and
   * forwarded to Step2MapAnchor for PaceCasso AI vision rescoring. Persisted to
   * draft storage when small enough (~1.5 MB cap); if it's too large to fit
   * the image silently won't persist and vision degrades to snap-only order
   * on refresh. Typical downscaled JPEGs from Step1 are ~150–400 KB, well
   * inside the cap.
   */
  const [uploadedImageBase64, setUploadedImageBase64] = useState<string | null>(
    null,
  );
  const [uploadedImageName, setUploadedImageName] = useState<string | null>(null);
  const [sketchApproved, setSketchApproved] = useState(false);
  // Subject of an AI street-ready redraw, blind-verified during sketch
  // review — passed to placement so its judge screens against the right
  // reading instead of re-guessing. Null for literal traces.
  const [interpretedSubject, setInterpretedSubject] = useState<string | null>(null);
  const [anchorLocation, setAnchorLocation] = useState<AnchorLocation>(null);
  /**
   * The drawing behind the $0 draft. When it is present, step 4 is the edit
   * step instead of the Mapbox snap - the snap is a pass-through for these
   * routes anyway, because the draft already hands over street geometry.
   */
  const [strokeDraft, setStrokeDraft] = useState<StrokeEditHandoff | null>(null);
  /**
   * Manual drawing style. "tap" = onthegomap-style tap-to-route (default);
   * "sketch" = the older freehand pen that snaps afterwards.
   */
  const [freehandStyle, setFreehandStyle] = useState<"tap" | "sketch">("tap");
  /**
   * Everything drawn by hand, per city. Saved after every line; only "Start
   * over" clears it (Ralph, Dec 26), not leaving the page and not "Back".
   */
  const [drawings, setDrawings] = useState<Drawings>({});
  const tapRouteDraft = drawings[selectedCityId]?.tap ?? null;
  const saveTapRoute = useCallback(
    (tap: TapRouteState) =>
      setDrawings((d) => ({ ...d, [selectedCityId]: { ...d[selectedCityId], tap } })),
    [selectedCityId],
  );
  const saveSketch = useCallback(
    (sketch: [number, number][][]) =>
      setDrawings((d) => ({ ...d, [selectedCityId]: { ...d[selectedCityId], sketch } })),
    [selectedCityId],
  );
  const [snappedRoute, setSnappedRoute] = useState<RouteLineString | null>(
    null,
  );
  const [editedRoute, setEditedRoute] = useState<RouteLineString | null>(null);
  const [finalRoute, setFinalRoute] = useState<RouteLineString | null>(null);
  const [draftHydrated, setDraftHydrated] = useState(false);
  /** DRAW pressed with a picked shape saved: leave it saved until they really draw. */
  const keepSavedShapeRef = useRef(false);
  const startedRef = useRef(false);
  const [showCreateIntro, setShowCreateIntro] = useState(false);
  const stepTitleRef = useRef<HTMLHeadingElement>(null);


  useLayoutEffect(() => {
    // Once only: React's development mode runs this twice, and by the second
    // time ?draw=1 is gone from the address, so the old shape came back.
    if (startedRef.current) return;
    startedRef.current = true;
    const saved = loadCreateDraft();
    // ?draw=1 is the DRAW button (?new=1 in older links); a plain reload
    // reopens exactly what was on screen.
    const params = new URLSearchParams(window.location.search);
    const pressedDraw = params.has("draw") || params.has("new");
    if (pressedDraw) window.history.replaceState(null, "", "/create/draw");
    keepSavedShapeRef.current = pressedDraw && isPickedShape(saved);
    const raw = pressedDraw ? draftForDrawing(saved) : saved;
    setDrawings(raw?.drawings ?? {});
    setFreehandStyle(raw?.freehandStyle ?? "tap");
    // Photo routes are made on /draw now. A saved draft still sitting in the
    // old photo-tracing steps (before a route exists) can't be resumed.
    if (raw && raw.sourceKind === "image" && Number(raw.currentStep) < 4) {
      setDraftHydrated(true);
      return;
    }
    if (raw) {
      const d = reconcileDraft(raw);
      setCurrentStep(d.currentStep as StepNum);
      setSelectedCityId(d.selectedCityId);
      setCityPreset(cityPresetFromDraftId(d.selectedCityId));
      setSourceKind(d.sourceKind);
      setContourCoordinates(
        d.contourCoordinates?.length
          ? (d.contourCoordinates as NormalizedPoint[])
          : null,
      );
      setAnchorLocation(
        d.anchorLocation
          ? {
              anchorLatLngs: d.anchorLocation.anchorLatLngs,
              center: d.anchorLocation.center,
              rotationDeg: d.anchorLocation.rotationDeg,
              scale: d.anchorLocation.scale,
              connectorSegmentIndices:
                d.anchorLocation.connectorSegmentIndices ?? undefined,
              preferredSnappedRoute:
                d.anchorLocation.preferredSnappedRoute ?? undefined,
            }
          : null,
      );
      setSnappedRoute(d.snappedRoute);
      setEditedRoute(d.editedRoute);
      setFinalRoute(d.finalRoute);
      setUploadedImageBase64(d.uploadedImageBase64 ?? null);
      setSketchApproved(d.sketchApproved);
    }
    setDraftHydrated(true);
  }, []);

  useEffect(() => {
    try {
      setShowCreateIntro(
        typeof window !== "undefined" &&
          window.localStorage.getItem(CREATE_INTRO_STORAGE_KEY) !== "1",
      );
    } catch {
      setShowCreateIntro(true);
    }
  }, []);

  const dismissCreateIntro = useCallback(() => {
    try {
      window.localStorage.setItem(CREATE_INTRO_STORAGE_KEY, "1");
    } catch {
      /* ignore quota / private mode */
    }
    setShowCreateIntro(false);
  }, []);

  useLayoutEffect(() => {
    if (!draftHydrated) return;
    if (currentStep > 0) keepSavedShapeRef.current = false;
    if (keepSavedShapeRef.current) return;
    // Right away (a layout effect, no pause): tapping Home straight after a
    // line must not lose that line.
    const hasProgress =
      hasDrawing(drawings) ||
      currentStep > 0 ||
      selectedCityId !== DEFAULT_CITY_ID ||
      sourceKind !== null ||
      (contourCoordinates != null && contourCoordinates.length > 0) ||
      anchorLocation !== null ||
      snappedRoute !== null ||
      editedRoute !== null ||
      finalRoute !== null;

    if (!hasProgress) {
      clearCreateDraft();
      return;
    }

    saveCreateDraft({
      currentStep,
      selectedCityId,
      sourceKind,
      contourCoordinates,
      sketchApproved,
      anchorLocation: anchorLocation
        ? {
            anchorLatLngs: anchorLocation.anchorLatLngs,
            center: anchorLocation.center,
            rotationDeg: anchorLocation.rotationDeg,
            scale: anchorLocation.scale,
            connectorSegmentIndices:
              anchorLocation.connectorSegmentIndices ?? undefined,
            preferredSnappedRoute:
              anchorLocation.preferredSnappedRoute ?? undefined,
          }
        : null,
      snappedRoute,
      editedRoute,
      finalRoute,
      uploadedImageBase64,
      drawings,
      freehandStyle,
    });
  }, [
    draftHydrated,
    currentStep,
    selectedCityId,
    sourceKind,
    contourCoordinates,
    sketchApproved,
    anchorLocation,
    snappedRoute,
    editedRoute,
    finalRoute,
    uploadedImageBase64,
    drawings,
    freehandStyle,
  ]);

  const resetWorkflowData = useCallback(() => {
    setContourCoordinates(null);
    setUploadedImageBase64(null);
    setUploadedImageName(null);
    setSketchApproved(false);
    setAnchorLocation(null);
    setSnappedRoute(null);
    setEditedRoute(null);
    setFinalRoute(null);
    setSourceKind(null);
    setDrawings({});
    setFreehandStyle("tap");
  }, []);

  const clearPlacedRouteData = useCallback(() => {
    setAnchorLocation(null);
    setSnappedRoute(null);
    setEditedRoute(null);
    setFinalRoute(null);
  }, []);

  const handleStartOver = useCallback(() => {
    clearCreateDraft();
    resetWorkflowData();
    setCurrentStep(0);
  }, [resetWorkflowData]);

  const handleSelectCityId = useCallback((id: string) => {
    setSelectedCityId(id);
    const p = CITY_PRESETS[id];
    if (p) setCityPreset(p);
  }, []);
  const handlePickReadyRoute = useCallback(
    (run: CuratedRun) => {
      const route = readyRouteToLine(run);
      const coords = route.coordinates;
      setSelectedCityId("manhattan");
      setCityPreset(CITY_PRESETS.manhattan);
      setSourceKind("image");
      setContourCoordinates(normalizedContourFromRoute(coords));
      setUploadedImageBase64(null);
      setUploadedImageName(run.title);
      setSketchApproved(true);
      setInterpretedSubject(run.title);
      setSnappedRoute(null);
      setEditedRoute(null);
      setFinalRoute(null);
      setAnchorLocation({
        anchorLatLngs: coords,
        center: routeCenter(coords),
        rotationDeg: 0,
        scale: 1,
        preferredSnappedRoute: route,
      });
      setCurrentStep(4);
    },
    [],
  );

  const goBackToSourcePicker = useCallback(() => {
    setContourCoordinates(null);
    setUploadedImageBase64(null);
    setUploadedImageName(null);
    setSketchApproved(false);
    clearPlacedRouteData();
    setSourceKind(null);
    // drawing by hand starts right after the city; the shape list only leads to ready-made ones
    setCurrentStep(sourceKind === "freehand" ? 0 : 1);
  }, [clearPlacedRouteData, sourceKind]);

  const { stepNum, total, label } = getStepDisplay(currentStep, sourceKind ?? (currentStep === 0 ? "freehand" : null));
  const displayLabel = label;

  const showHeaderStartOver =
    hasDrawing(drawings) ||
    currentStep > 0 ||
    sourceKind !== null ||
    selectedCityId !== DEFAULT_CITY_ID ||
    contourCoordinates != null ||
    anchorLocation !== null ||
    snappedRoute != null ||
    editedRoute != null ||
    finalRoute != null;

  const stepRecap = useMemo(() => {
    if (currentStep < 1) return null;
    const parts: string[] = [cityPreset.label];
    if (
      sourceKind === "image" &&
      anchorLocation?.preferredSnappedRoute?.preserveBlockWaypoints === true &&
      !uploadedImageBase64
    ) {
      parts.push("Ready-made");
    } else if (sourceKind === "image") parts.push("Photo");
    else if (sourceKind === "freehand") parts.push("Your drawing");
    const routeForDistance = finalRoute ?? editedRoute ?? snappedRoute;
    const dm = routeForDistance ? safeRouteDistanceMeters(routeForDistance) : null;
    if (dm != null) {
      parts.push(formatDistance(dm / 1000, "km"));
    }
    return parts.join(" · ");
  }, [
    currentStep,
    cityPreset.label,
    sourceKind,
    anchorLocation?.preferredSnappedRoute?.preserveBlockWaypoints,
    uploadedImageBase64,
    finalRoute,
    editedRoute,
    snappedRoute,
  ]);

  useLayoutEffect(() => {
    const scrollTop = () => {
      window.scrollTo(0, 0);
      const root = document.scrollingElement ?? document.documentElement;
      root.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    scrollTop();
    requestAnimationFrame(scrollTop);
    queueMicrotask(scrollTop);
  }, [currentStep, sourceKind]);

  useLayoutEffect(() => {
    const el = stepTitleRef.current;
    if (!el) return;
    const id = requestAnimationFrame(() => {
      el.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [currentStep, sourceKind]);

  const isMapWorkspaceStep =
    (currentStep === 2 && sourceKind === "freehand") ||
    currentStep === 3 ||
    currentStep === 4 ||
    currentStep === 5;

  return (
    <main
      className={`flex flex-col bg-pace-warm ${
        isMapWorkspaceStep ? "h-dvh overflow-hidden" : "min-h-screen"
      }`}
    >
      <header className="shrink-0 bg-pace-white">
        {/* Identical geometry + sizing to MarketingNav + landing.html so the
            header never changes between pages. Right-slot is Start Over here
            (instead of Start Creating, since we're already mid-create). */}
        <div className="pace-app-nav--create flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <Link
            href="/landing.html"

            prefetch={false}
            className="inline-block shrink-0 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-pace-yellow focus-visible:ring-offset-2"
            aria-label="PaceCasso home"
          >
            {/* Deliberately smaller than the marketing nav — the map steps
                are height-constrained. Still clickable, still branded, just
                doesn't eat half the viewport. */}
            <BrandLogo className="h-[clamp(2.75rem,8vw,4rem)] w-auto object-contain object-left" />
          </Link>
          {/* Map workspace steps are height-constrained; drop the marketing
              links there so the map gets the row back. Logo + Start Over
              keep the header branded and escapable. */}
          <nav
            className={`${
              isMapWorkspaceStep ? "hidden lg:flex" : "flex"
            } order-3 w-full flex-wrap items-center justify-center gap-x-[clamp(0.75rem,2.5vw,1.5rem)] gap-y-1 border-t border-pace-line pt-1.5 lg:order-1 lg:flex-1 lg:w-auto lg:border-t-0 lg:pt-0`}
            aria-label="Main"
          >
            <Link
              href="/landing.html"

              prefetch={false}
              className="pace-nav-link font-bebas text-[0.95rem] tracking-[0.12em] text-pace-ink transition hover:text-pace-yellow"
            >
              Home
            </Link>
            <Link
              href="/gallery"
              className="pace-nav-link font-bebas text-[0.95rem] tracking-[0.12em] text-pace-ink transition hover:text-pace-yellow"
            >
              Gallery
            </Link>
            <Link
              href="/how"
              className="pace-nav-link font-bebas text-[0.95rem] tracking-[0.12em] text-pace-ink transition hover:text-pace-yellow"
            >
              How It Works
            </Link>
            <Link
              href="/community"
              className="pace-nav-link font-bebas text-[0.95rem] tracking-[0.12em] text-pace-ink transition hover:text-pace-yellow"
            >
              Community
            </Link>
            <Link
              href="/help"
              className="pace-nav-link font-bebas text-[0.95rem] tracking-[0.12em] text-pace-ink transition hover:text-pace-yellow"
            >
              Help
            </Link>
          </nav>
          {showHeaderStartOver ? (
            <button
              type="button"
              onClick={handleStartOver}
              className="pace-tap order-2 shrink-0 rounded border-2 border-pace-line bg-pace-white px-3 py-1 font-bebas text-[11px] tracking-[0.14em] text-pace-muted uppercase transition hover:border-pace-ink hover:text-pace-ink sm:px-4 sm:py-1.5 sm:text-xs lg:order-3"
              aria-label="Start over — clear saved draft and return to city selection"
            >
              Start Over
            </button>
          ) : (
            <span className="hidden shrink-0 lg:order-3 lg:block lg:w-[7rem]" aria-hidden />
          )}
        </div>

        <div className="border-b border-pace-line bg-pace-white px-[clamp(1rem,4vw,2.5rem)] py-1 sm:py-1.5">
          <div className="mx-auto flex max-w-5xl flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="pace-highlight flex min-w-0 flex-col gap-0.5">
              <div className="flex min-w-0 flex-row flex-wrap items-center gap-x-2 gap-y-0">
                <h2
                  ref={stepTitleRef}
                  tabIndex={-1}
                  className="font-bebas min-w-0 truncate text-sm tracking-[0.1em] text-pace-ink outline-none focus-visible:ring-2 focus-visible:ring-pace-yellow focus-visible:ring-offset-2 sm:text-base"
                >
                  {displayLabel}
                </h2>
                <p className="shrink-0 text-[11px] font-medium tracking-wide text-pace-muted sm:text-xs">
                  Step {stepNum} of {total}
                </p>
              </div>
              {stepRecap ? (
                <p
                  className="font-dm min-w-0 truncate text-[11px] text-pace-muted sm:text-[11px]"
                  title={stepRecap}
                >
                  {stepRecap}
                </p>
              ) : null}
            </div>
            <div className="flex w-full min-w-0 flex-row flex-wrap items-center gap-2 sm:max-w-xl sm:flex-1 sm:justify-end sm:gap-2.5">
              <div
                className="flex min-w-0 flex-1 gap-1 sm:max-w-[min(100%,17.5rem)]"
                role="list"
                aria-label="Progress"
              >
                {Array.from({ length: total }, (_, i) => (
                  <div
                    key={i}
                    role="listitem"
                    className={`h-2.5 flex-1 rounded-full transition-all duration-300 sm:h-2 sm:max-w-8 ${
                      i < stepNum - 1
                        ? "bg-pace-yellow shadow-[0_0_0_1px_rgba(255,184,0,0.4)]"
                        : i === stepNum - 1
                          ? "pace-step-active bg-pace-blue"
                          : "bg-pace-line"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="pace-create-surface flex min-h-0 flex-1 flex-col">
        {draftHydrated &&
        currentStep === 0 &&
        showCreateIntro ? (
          <div
            className="border-b-2 border-pace-yellow/50 bg-pace-white px-[clamp(1rem,4vw,2.5rem)] py-4 shadow-sm"
            role="region"
            aria-label="Getting started"
          >
            <div className="mx-auto flex max-w-5xl flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
              <div className="min-w-0 flex-1">
                <p className="font-bebas text-base tracking-[0.12em] text-pace-ink">
                  First time here?
                </p>
                <ul className="mt-2 space-y-1.5 pl-4 text-xs leading-relaxed text-pace-muted [list-style-type:disc]">
                  <li>
                    Pick a city and draw on the map.
                  </li>
                  <li>
                    We put it on real streets. Tweak it if you like.
                  </li>
                  <li>
                    It saves as you go, in this browser.
                  </li>
                </ul>
                <p className="mt-3 text-xs text-pace-muted">
                  <Link
                    href="/help"
                    className="font-semibold text-pace-blue underline-offset-2 hover:underline"
                  >
                    Help
                  </Link>{" "}
                  is here if you get stuck.
                </p>
              </div>
              <button
                type="button"
                onClick={dismissCreateIntro}
                className="shrink-0 rounded-lg border border-pace-line bg-pace-warm px-4 py-2 font-bebas text-sm tracking-[0.12em] text-pace-ink transition hover:border-pace-yellow hover:bg-pace-white"
              >
                Got it
              </button>
            </div>
          </div>
        ) : null}
        {currentStep === 0 && (
          <StepCityGate
            selectedCityId={selectedCityId}
            onSelectCityId={handleSelectCityId}
            onContinue={() => {
              setSourceKind("freehand");
              setContourCoordinates(null);
              setUploadedImageBase64(null);
              setUploadedImageName(null);
              setSketchApproved(true);
              clearPlacedRouteData();
              setCurrentStep(2);
            }}
            onPickShape={() => setCurrentStep(1)}
          />
        )}

        {currentStep === 1 && (
          <StepSourceChoice
            onBack={() => setCurrentStep(0)}
            cityPreset={cityPreset}
            onPickReadyRoute={handlePickReadyRoute}
            onPickAreaTemplate={(contour) => {
              setSourceKind("image");
              setContourCoordinates(contour as NormalizedPoint[]);
              setUploadedImageBase64(null);
              setUploadedImageName(null);
              setSketchApproved(true);
              clearPlacedRouteData();
              setCurrentStep(3);
            }}
          />
        )}

        {currentStep === 2 && sourceKind === "image" && (
          <Step1ImageUpload
            cityLabel={cityPreset.label}
            // Restores the picture when the user comes BACK from sketch
            // review, instead of dropping them on an empty file picker.
            initialImageBase64={uploadedImageBase64}
            initialImageName={uploadedImageName}
            onBack={goBackToSourcePicker}
            onComplete={(normalizedContour, imageBase64, sourceName) => {
              setContourCoordinates(normalizedContour);
              setUploadedImageBase64(imageBase64);
              setUploadedImageName(sourceName ?? null);
              setSketchApproved(true);
              setInterpretedSubject(null);
              clearPlacedRouteData();
              setCurrentStep(3);
            }}
          />
        )}

        {currentStep === 2 && sourceKind === "freehand" && freehandStyle === "tap" && (
          <StepTapRoute
            defaultCenter={cityPreset.defaultCenter}
            initialRoute={tapRouteDraft}
            onRouteChange={saveTapRoute}
            onBack={goBackToSourcePicker}
            onSwitchToSketch={() => setFreehandStyle("sketch")}
            onComplete={({ route, coordinates, distanceMeters }) => {
              // Already on streets, leg by leg: skip the snap and the editor
              // and go straight to export. "Back" from export reopens this.
              const line: RouteLineString = {
                coordinates,
                distanceMeters,
                blockWaypoints: route.points,
                preserveBlockWaypoints: true,
              };
              saveTapRoute(route);
              setContourCoordinates(
                latLngPathToNormalizedContour(coordinates) as NormalizedPoint[],
              );
              setUploadedImageBase64(null);
              setUploadedImageName(null);
              setSketchApproved(true);
              setAnchorLocation({
                anchorLatLngs: coordinates,
                center: centroidLatLng(coordinates),
                rotationDeg: 0,
                scale: 1,
              });
              setSnappedRoute(line);
              setEditedRoute(line);
              setFinalRoute(line);
              setCurrentStep(6);
            }}
          />
        )}

        {currentStep === 2 && sourceKind === "freehand" && freehandStyle === "sketch" && (
          <StepFreehandMapDraw
            defaultCenter={cityPreset.defaultCenter}
            initialStrokes={drawings[selectedCityId]?.sketch}
            onStrokesChange={saveSketch}
            onBack={() => setFreehandStyle("tap")}
            onComplete={({ anchorLatLngs, contour, center }) => {
              setContourCoordinates(contour);
              setUploadedImageBase64(null);
              setUploadedImageName(null);
              setSketchApproved(true);
              setSnappedRoute(null);
              setEditedRoute(null);
              setFinalRoute(null);
              setAnchorLocation({
                anchorLatLngs,
                center,
                rotationDeg: 0,
                scale: 1,
              });
              setCurrentStep(4);
            }}
          />
        )}

        {currentStep === 3 &&
          contourCoordinates &&
          sourceKind === "image" && (
          <Step2MapAnchor
            // Remount on city change: the component seeds its map center from
            // defaultCenter once, so a gallery hand-off that switches city
            // would otherwise place the shape over the previous city.
            key={selectedCityId}
            contour={contourCoordinates}
            cityPreset={cityPreset}
            defaultCenter={cityPreset.defaultCenter}
            imageBase64={uploadedImageBase64}
            imageSourceName={uploadedImageName}
            interpretedSubject={interpretedSubject}
            onBack={() => {
              setSketchApproved(false);
              clearPlacedRouteData();
              setCurrentStep(2);
            }}
            onComplete={({
              anchorLatLngs,
              center,
              rotationDeg,
              scale,
              connectorSegmentIndices,
              preferredSnappedRoute,
              strokeDraft,
            }) => {
              setSnappedRoute(null);
              setEditedRoute(null);
              setFinalRoute(null);
              setAnchorLocation({
                anchorLatLngs,
                center,
                rotationDeg,
                scale,
                connectorSegmentIndices,
                preferredSnappedRoute,
              });
              setStrokeDraft(strokeDraft ?? null);
              setCurrentStep(4);
            }}
          />
        )}

        {currentStep === 4 && anchorLocation && strokeDraft && (
          <StepStrokeEdit
            draft={strokeDraft}
            imageBase64={uploadedImageBase64}
            cityId={selectedCityId}
            initialRoute={anchorLocation.preferredSnappedRoute?.coordinates ?? anchorLocation.anchorLatLngs}
            initialKm={(anchorLocation.preferredSnappedRoute?.distanceMeters ?? 0) / 1000}
            onBack={() => {
              setStrokeDraft(null);
              setCurrentStep(3);
            }}
            onComplete={({ chain, km }) => {
              setSnappedRoute({
                coordinates: chain,
                distanceMeters: Math.round(km * 1000),
                blockWaypoints: chain,
                preserveBlockWaypoints: true,
                verified: false,
                draft: true,
              });
              setEditedRoute(null);
              setFinalRoute(null);
              setCurrentStep(5);
            }}
          />
        )}

        {currentStep === 4 && anchorLocation && !strokeDraft && (
          <Step3StreetSnap
            anchorLocation={anchorLocation}
            routeSource={sourceKind === "freehand" ? "freehand" : "image"}
            onBack={() => {
              if (sourceKind === "freehand") {
                setSnappedRoute(null);
                setAnchorLocation(null);
                setContourCoordinates(null);
                setCurrentStep(2);
              } else {
                setCurrentStep(3);
              }
            }}
            onComplete={(snapped) => {
              setSnappedRoute(snapped);
              setEditedRoute(null);
              setFinalRoute(null);
              setCurrentStep(5);
            }}
          />
        )}

        {currentStep === 5 && anchorLocation && snappedRoute && (
          <Step4RouteEditor
            anchorLocation={anchorLocation}
            snappedRoute={snappedRoute}
            routeSource={sourceKind === "freehand" ? "freehand" : "image"}
            onBack={() => {
              setSnappedRoute(null);
              setEditedRoute(null);
              setFinalRoute(null);
              setCurrentStep(4);
            }}
            onComplete={(route) => {
              setEditedRoute(route);
              setFinalRoute(route);
              setCurrentStep(6);
            }}
          />
        )}

        {currentStep === 6 &&
          ((finalRoute ?? editedRoute) && anchorLocation ? (
            <Step5RouteComplete
              route={finalRoute ?? editedRoute!}
              anchorLocation={anchorLocation}
              routeSource={sourceKind === "freehand" ? "freehand" : "image"}
              onBackToFineTune={() => {
                if (sourceKind === "freehand" && freehandStyle === "tap" && tapRouteDraft) {
                  setFinalRoute(null);
                  setCurrentStep(2);
                  return;
                }
                const routeToTune = finalRoute ?? editedRoute ?? snappedRoute;
                if (routeToTune) {
                  setSnappedRoute(routeToTune);
                  setEditedRoute(routeToTune);
                }
                setFinalRoute(null);
                setCurrentStep(5);
              }}
              onStartOver={handleStartOver}
            />
          ) : (
            <div className="flex min-h-[calc(100dvh-14rem)] flex-col items-center justify-center gap-6 px-4 text-center">
              <p className="max-w-sm text-sm leading-relaxed text-pace-muted">
                Something went wrong. Start again from the beginning.
              </p>
              <button
                type="button"
                className="pace-btn-primary px-8"
                onClick={handleStartOver}
              >
                Start over
              </button>
            </div>
          ))}
      </section>

      {!isMapWorkspaceStep ? (
        <footer className="mt-auto border-t border-pace-line bg-pace-warm px-[clamp(1.25rem,4vw,2.5rem)] py-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-center text-xs text-pace-muted font-dm">
        <Link
          href="/landing.html"

          prefetch={false}
          className="font-bebas tracking-[0.18em] text-pace-yellow transition hover:text-pace-ink"
        >
          PaceCasso
        </Link>
        <span aria-hidden> · </span>
        <Link
          href="/help"
          className="pace-tap font-bebas tracking-[0.14em] text-pace-ink transition hover:text-pace-yellow"
        >
          Help
        </Link>
        <span aria-hidden> · </span>
        <Link
          href="/privacy"
          className="pace-tap font-bebas tracking-[0.14em] text-pace-ink transition hover:text-pace-yellow"
        >
          Privacy
        </Link>
        <span aria-hidden> · </span>
        <Link
          href="/contact"
          className="pace-tap font-bebas tracking-[0.14em] text-pace-ink transition hover:text-pace-yellow"
        >
          Contact
        </Link>
        <SocialLinks />
        <span aria-hidden> · </span>
        Design. Run. Repeat.
        </footer>
      ) : null}
    </main>
  );
}
