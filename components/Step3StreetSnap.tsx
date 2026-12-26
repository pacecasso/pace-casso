"use client";

import dynamic from "next/dynamic";
import type { LatLngExpression } from "leaflet";
import { useEffect, useMemo, useState } from "react";
import { formatDistance } from "../lib/runnerProfile";
import { OSM_TILE_ATTRIBUTION, OSM_TILE_URL } from "../lib/mapAttribution";
import {
  interpretationMatchPercent,
  shapeAccuracyPercent,
} from "../lib/shapeMatchScore";
import { routeQualityScore } from "../lib/routeQuality";
import { classifySnapReadiness } from "../lib/snapReadiness";
import { snapWalkingRoute } from "../lib/snapWalkingRoute";
import { preferredSnappedRouteFitsAnchor } from "../lib/preferredSnappedRoute";
import { safeRouteDistanceMeters } from "../lib/routeExport";
import { connectorSegmentPairs } from "../lib/oneLinePathAnalysis";
import { cleanupRouteSpurs } from "../lib/routeSpurCleanup";
import { useLeafletContainerId } from "../lib/useLeafletContainerId";
import LeafletInvalidateOnResize from "./LeafletInvalidateOnResize";
import MapChunkFallback from "./MapChunkFallback";
import MapStepSplitLayout from "./MapStepSplitLayout";
import ShapeMatchMeter from "./ShapeMatchMeter";
import type { AnchorLocation, RouteLineString } from "./WorkflowController";

function formatSnapError(err: unknown): string {
  if (!(err instanceof Error)) {
    return "Couldn’t fit your route to streets — tap Retry.";
  }
  const m = err.message.toLowerCase();
  if (m.includes("401") || m.includes("403")) {
    return "The map service said no — tap Retry.";
  }
  if (m.includes("429")) {
    return "The map service is busy — give it a minute and tap Retry.";
  }
  if (m.includes("network") || m.includes("failed to fetch")) {
    return "Couldn’t reach the map — check your connection and tap Retry.";
  }
  return "Couldn’t fit your route to streets — tap Retry.";
}

const MapContainer = dynamic(
  () => import("react-leaflet").then((m) => m.MapContainer),
  { ssr: false, loading: () => <MapChunkFallback /> },
);
const TileLayer = dynamic(
  () => import("react-leaflet").then((m) => m.TileLayer),
  { ssr: false },
);
const Polyline = dynamic(
  () => import("react-leaflet").then((m) => m.Polyline),
  { ssr: false },
);

type Step3StreetSnapProps = {
  anchorLocation: AnchorLocation;
  /** Photo trace: show original contour vs snapped line. Freehand: hide (same sketch as input). */
  routeSource: "image" | "freehand";
  onBack: () => void;
  onComplete: (route: RouteLineString) => void;
};

export default function Step3StreetSnap({
  anchorLocation,
  routeSource,
  onBack,
  onComplete,
}: Step3StreetSnapProps) {
  const [snapping, setSnapping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [route, setRoute] = useState<RouteLineString | null>(null);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const leafletId = useLeafletContainerId();

  const center = anchorLocation?.center ?? [40.7831, -73.9712];
  const preferredSnappedRoute = anchorLocation?.preferredSnappedRoute;

  const originalPolyline: LatLngExpression[] =
    anchorLocation?.anchorLatLngs || [];
  const snappedPolyline: LatLngExpression[] = route?.coordinates || [];
  const originalConnectorSegments = useMemo(
    () =>
      connectorSegmentPairs(
        anchorLocation?.anchorLatLngs ?? [],
        anchorLocation?.connectorSegmentIndices ?? [],
      ),
    [anchorLocation?.anchorLatLngs, anchorLocation?.connectorSegmentIndices],
  );

  useEffect(() => {
    if (!anchorLocation?.anchorLatLngs?.length) return;

    const ac = new AbortController();
    let cancelled = false;

    void runSnapping();

    return () => {
      cancelled = true;
      ac.abort();
    };

    async function runSnapping() {
      setSnapping(true);
      setError(null);

      try {
        if (!anchorLocation) throw new Error("Missing anchor.");
        if (
          retryToken === 0 &&
          preferredSnappedRoute &&
          (routeSource === "freehand" ||
            preferredSnappedRoute.preserveBlockWaypoints === true) &&
          preferredSnappedRouteFitsAnchor(
            anchorLocation.anchorLatLngs,
            preferredSnappedRoute,
          )
        ) {
          setRoute(
            preferredSnappedRoute.preserveBlockWaypoints
              ? preferredSnappedRoute
              : cleanupRouteSpurs(preferredSnappedRoute).route,
          );
          return;
        }
        setRoute(null);
        const coords = anchorLocation.anchorLatLngs;
        if (coords.length < 2) {
          throw new Error("Not enough points to snap to streets.");
        }

        const snappedRoute = await snapWalkingRoute(coords, {
          anchorSource: routeSource,
          startVariantCount: 4,
        });
        if (cancelled || ac.signal.aborted) return;
        setRoute(cleanupRouteSpurs(snappedRoute).route);
      } catch (err: unknown) {
        if (cancelled || ac.signal.aborted) return;
        console.error(err);
        setError(formatSnapError(err));
      } finally {
        if (!cancelled && !ac.signal.aborted) setSnapping(false);
      }
    }
  }, [anchorLocation, preferredSnappedRoute, retryToken, routeSource]);

  const safeDistance = route ? safeRouteDistanceMeters(route) : null;
  const distanceKm = safeDistance != null ? safeDistance / 1000 : undefined;
  const walkMinutes = distanceKm != null ? (distanceKm / 5) * 60 : undefined;
  const runMinutes = distanceKm != null ? (distanceKm / 10) * 60 : undefined;

  const outlineForMatch = useMemo((): [number, number][] => {
    const pts = anchorLocation?.anchorLatLngs;
    if (!pts?.length) return [];
    return pts.map(([lat, lng]) => [lat, lng] as [number, number]);
  }, [anchorLocation?.anchorLatLngs]);

  const streetForMatch = useMemo((): [number, number][] => {
    const c = route?.coordinates;
    if (!c?.length) return [];
    return c.map(([lat, lng]) => [lat, lng] as [number, number]);
  }, [route?.coordinates]);

  // A first draft hands its own route over as the "art", so comparing the
  // route to it always says ~100% (Sep 16 whale test: "Looks like your art
  // 100%" on a blob). No likeness-to-upload number exists on this path yet,
  // so show none rather than a false one. Ready-made routes do the same
  // (Oct 28 cold test: "NOT YET" right above "Looks like your art 100%").
  const artIsOwnRoute =
    anchorLocation?.preferredSnappedRoute?.draft === true ||
    anchorLocation?.preferredSnappedRoute?.readyMade === true;
  const isReadyMade = anchorLocation?.preferredSnappedRoute?.readyMade === true;
  const interpretationPct = useMemo(() => {
    if (artIsOwnRoute || outlineForMatch.length < 2 || streetForMatch.length < 2) return null;
    return interpretationMatchPercent(outlineForMatch, streetForMatch);
  }, [artIsOwnRoute, outlineForMatch, streetForMatch]);

  const tightFitPct = useMemo(() => {
    if (outlineForMatch.length < 2 || streetForMatch.length < 2) return null;
    return shapeAccuracyPercent(outlineForMatch, streetForMatch);
  }, [outlineForMatch, streetForMatch]);
  const cleanLineScore = useMemo(() => {
    if (streetForMatch.length < 2) return null;
    return routeQualityScore(streetForMatch);
  }, [streetForMatch]);

  const snapVerdict = useMemo(
    () =>
      classifySnapReadiness({
        hasRoute: !!route && streetForMatch.length >= 2,
        cleanLineScore,
        interpretationScore: interpretationPct,
        routeSource,
        verifiedRoute: route?.verified === true,
        draftRoute: route?.draft === true,
        readyMadeRoute: isReadyMade,
      }),
    [cleanLineScore, interpretationPct, isReadyMade, route, routeSource, streetForMatch.length],
  );

  // The verdict banner is advice, not a wall. Once Mapbox has snapped a
  // walkable route the runner can always open it in the editor; the banner
  // stays up to say why it may not read. Image uploads used to need a
  // "ready" verdict here, which left every imperfect logo on this step
  // with a disabled Tune button under a message saying "tune the route"
  // (Sep 6 phone test). Only "no route yet" blocks.
  const canTuneRoute = !!route && !snapping && streetForMatch.length >= 2;

  const matchMeterLabel =
    routeSource === "freehand"
      ? "Looks like your sketch"
      : "Looks like your art";
  const matchMeterTitle = "How much the route looks like your art.";
  const tightTitle = "A stricter, corner-by-corner check.";

  return (
    <MapStepSplitLayout
      railCollapsed={railCollapsed}
      onToggleRail={() => setRailCollapsed((c) => !c)}
      sidebar={
        <>
          <div className="pace-highlight flex flex-col gap-0.5">
            <span className="font-bebas text-xs tracking-[0.12em] text-pace-yellow">
              Snap to streets
            </span>
            <span className="font-dm text-xs leading-snug text-pace-muted">
              Putting your shape on real streets.
            </span>
          </div>

          <div className="mt-4 border-t border-pace-line pt-4">
            <div
              className={`mb-3 flex items-start gap-2 rounded-md border-2 px-3 py-2 text-[11px] leading-snug ${
                snapVerdict.tone === "ready"
                  ? "border-emerald-500/70 bg-emerald-50 text-emerald-900"
                  : snapVerdict.tone === "check"
                    ? "border-amber-400 bg-amber-50 text-amber-900"
                    : "border-red-400 bg-red-50 text-red-900"
              }`}
              role="status"
              aria-live="polite"
            >
              <span
                aria-hidden
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${
                  snapVerdict.tone === "ready"
                    ? "bg-emerald-500"
                    : snapVerdict.tone === "check"
                      ? "bg-amber-500"
                      : "bg-red-500"
                }`}
              >
                {snapVerdict.tone === "ready"
                  ? "OK"
                  : snapVerdict.tone === "check"
                    ? "!"
                    : "X"}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block font-bebas tracking-[0.12em] ${
                    snapVerdict.tone === "ready"
                      ? "text-emerald-800"
                      : snapVerdict.tone === "check"
                        ? "text-amber-800"
                        : "text-red-800"
                  }`}
                >
                  {snapVerdict.tone === "ready"
                    ? "READY TO TUNE"
                    : snapVerdict.tone === "check"
                      ? "CHECK THIS"
                      : "NOT YET"}
                  <span className="ml-2 font-dm text-[11px] font-normal normal-case tracking-normal opacity-80">
                    {snapVerdict.title}
                  </span>
                </span>
                <span className="mt-0.5 block font-dm">{snapVerdict.detail}</span>
              </span>
            </div>
            {!artIsOwnRoute && (
            <ShapeMatchMeter
              label={matchMeterLabel}
              percent={interpretationPct}
              pendingText={snapping ? "…" : "—"}
              title={matchMeterTitle}
              secondaryPercent={interpretationPct != null ? tightFitPct : null}
              secondaryLabel="Tight fit"
              secondaryTitle={tightTitle}
            />
            )}
            {!isReadyMade && (
            <div className="mt-3">
              <ShapeMatchMeter
                label="Clean route"
                percent={cleanLineScore}
                pendingText={snapping ? "..." : "-"}
                title="Higher means less doubling back."
              />
            </div>
            )}
          </div>

          <div className="mt-4 space-y-3 border-t border-pace-line pt-4 font-dm text-xs text-pace-ink">
            {snapping ? (
              <p className="text-[11px] font-medium text-pace-blue">
                Finding the streets. Just a few seconds.
              </p>
            ) : null}
            {error && (
              <div
                className="space-y-2"
                role="alert"
                aria-live="assertive"
                aria-atomic="true"
              >
                <p className="text-[11px] leading-snug text-red-600">{error}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="pace-toolbar-btn-primary font-bebas text-[11px] tracking-[0.06em]"
                    onClick={() => {
                      setError(null);
                      setRoute(null);
                      setRetryToken((t) => t + 1);
                    }}
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    className="pace-toolbar-btn font-dm text-[11px]"
                    onClick={() => setError(null)}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
            {distanceKm != null && (
              <div className="space-y-1.5">
                <p className="text-[11px] text-pace-ink">
                  <span className="text-pace-muted">Distance</span>{" "}
                  <span className="font-bold tabular-nums text-pace-ink">
                    {formatDistance(distanceKm, "km")}
                  </span>
                </p>
                <p className="text-[11px] text-pace-muted">
                  Walk ~{walkMinutes?.toFixed(0) ?? "—"} min · Run ~
                  {runMinutes?.toFixed(0) ?? "—"} min
                </p>
              </div>
            )}
          </div>
        </>
      }
      sidebarFooter={
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-2">
          <button type="button" onClick={onBack} className="pace-toolbar-btn sm:min-w-0">
            Back
          </button>
          <button
            type="button"
            disabled={!canTuneRoute}
            onClick={() => {
              if (!canTuneRoute) return;
              onComplete(route);
            }}
            className="pace-toolbar-btn-primary font-bebas tracking-[0.08em] sm:shrink-0"
          >
            Tune route →
          </button>
        </div>
      }
      map={
        <div className="relative h-full min-h-0 w-full">
          {snapping ? (
            <div
              className="pointer-events-none absolute inset-0 z-[500] flex items-center justify-center bg-pace-warm/80 backdrop-blur-[1px]"
              role="status"
              aria-live="polite"
              aria-busy="true"
            >
              <div className="flex max-w-[16rem] items-center gap-2.5 rounded-md border border-pace-line bg-pace-white/95 px-4 py-3 text-center font-dm text-xs font-medium leading-snug text-pace-ink shadow-sm">
                <span
                  aria-hidden
                  className="inline-block h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-pace-yellow border-t-transparent"
                />
                <span>Snapping to streets…</span>
              </div>
            </div>
          ) : null}
          <MapContainer
            id={leafletId}
            center={center as LatLngExpression}
            zoom={13}
            className="h-full w-full"
            scrollWheelZoom
          >
            <LeafletInvalidateOnResize />
            <TileLayer attribution={OSM_TILE_ATTRIBUTION} url={OSM_TILE_URL} />

            {routeSource === "image" && originalPolyline.length > 0 && (
              <>
                <Polyline
                  positions={originalPolyline}
                  pathOptions={{
                    color: "#065f46",
                    weight: 4,
                    opacity: 0.9,
                  }}
                />
                {originalConnectorSegments.map((segment, idx) => (
                  <Polyline
                    key={`art-connector-${idx}`}
                    positions={segment}
                    pathOptions={{
                      color: "#ffb800",
                      weight: 7,
                      opacity: 0.96,
                      dashArray: "10 8",
                    }}
                  />
                ))}
              </>
            )}
            {snappedPolyline.length > 0 && (
              <Polyline
                positions={snappedPolyline}
                pathOptions={{
                  color: "#b91c1c",
                  weight: 5,
                  opacity: 0.95,
                }}
              />
            )}
          </MapContainer>
        </div>
      }
    />
  );
}
