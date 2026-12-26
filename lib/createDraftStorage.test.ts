import assert from "node:assert/strict";
import {
  clearCreateDraft,
  draftForDrawing,
  isPickedShape,
  type CreateDraftV1,
  hasDrawing,
  type Drawings,
  loadCreateDraft,
  reconcileDraft,
  saveCreateDraft,
} from "./createDraftStorage";

const store = new Map<string, string>();

const fakeLocalStorage = {
  getItem(key: string) {
    return store.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    store.set(key, value);
  },
  removeItem(key: string) {
    store.delete(key);
  },
};

(globalThis as unknown as { window: unknown }).window = {
  localStorage: fakeLocalStorage,
};
(globalThis as unknown as { localStorage: unknown }).localStorage =
  fakeLocalStorage;

clearCreateDraft();

saveCreateDraft({
  currentStep: 4,
  selectedCityId: "manhattan",
  sourceKind: "image",
  contourCoordinates: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  sketchApproved: true,
  anchorLocation: {
    anchorLatLngs: [
      [40, -73],
      [40.001, -73.001],
      [40.002, -73.002],
      [40.003, -73.003],
    ],
    center: [40.0015, -73.0015],
    rotationDeg: 12,
    scale: 1.4,
    connectorSegmentIndices: [2, 0, 2, 999, -1, 1.5],
    preferredSnappedRoute: {
      coordinates: [
        [40, -73],
        [40.0005, -73.0005],
        [40.001, -73.001],
      ],
      blockWaypoints: [
        [40, -73],
        [40.001, -73.001],
      ],
      distanceMeters: -180,
    },
  },
  snappedRoute: null,
  editedRoute: {
    coordinates: [
      [40, -73],
      [40.0005, -73.0005],
      [40.001, -73.001],
    ],
    blockWaypoints: [
      [40, -73],
      [40.001, -73.001],
    ],
    preserveBlockWaypoints: true,
  },
  finalRoute: null,
  uploadedImageBase64: null,
});

const loaded = loadCreateDraft();
assert(loaded, "draft should load");
assert.deepEqual(loaded.anchorLocation?.connectorSegmentIndices, [0, 2]);
assert.deepEqual(loaded.anchorLocation?.preferredSnappedRoute?.coordinates, [
  [40, -73],
  [40.0005, -73.0005],
  [40.001, -73.001],
]);
assert.deepEqual(loaded.anchorLocation?.preferredSnappedRoute?.blockWaypoints, [
  [40, -73],
  [40.001, -73.001],
]);
assert.equal(
  loaded.anchorLocation?.preferredSnappedRoute?.distanceMeters,
  undefined,
);
assert.equal(loaded.editedRoute?.preserveBlockWaypoints, true);
assert.equal(loaded.sketchApproved, true);

const staleFinalWithoutSnap = reconcileDraft({
  version: 1,
  updatedAt: new Date().toISOString(),
  currentStep: 6,
  selectedCityId: "manhattan",
  sourceKind: "image",
  contourCoordinates: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  sketchApproved: true,
  anchorLocation: {
    anchorLatLngs: [
      [40, -73],
      [40.001, -73.001],
    ],
    center: [40, -73],
    rotationDeg: 0,
    scale: 1,
  },
  snappedRoute: null,
  editedRoute: {
    coordinates: [
      [40, -73],
      [40.001, -73.001],
    ],
  },
  finalRoute: {
    coordinates: [
      [40, -73],
      [40.001, -73.001],
    ],
  },
  uploadedImageBase64: "data:image/png;base64,abc",
});
assert.equal(staleFinalWithoutSnap.currentStep, 4);
assert.equal(staleFinalWithoutSnap.sketchApproved, true);
assert.equal(staleFinalWithoutSnap.editedRoute, null);
assert.equal(staleFinalWithoutSnap.finalRoute, null);

const approvedImageWithoutAnchor = reconcileDraft({
  version: 1,
  updatedAt: new Date().toISOString(),
  currentStep: 4,
  selectedCityId: "manhattan",
  sourceKind: "image",
  contourCoordinates: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  sketchApproved: false,
  anchorLocation: null,
  snappedRoute: null,
  editedRoute: null,
  finalRoute: null,
  uploadedImageBase64: "data:image/png;base64,abc",
});
assert.equal(approvedImageWithoutAnchor.currentStep, 3);
assert.equal(approvedImageWithoutAnchor.sketchApproved, true);

const unapprovedImageAtReview = reconcileDraft({
  version: 1,
  updatedAt: new Date().toISOString(),
  currentStep: 3,
  selectedCityId: "manhattan",
  sourceKind: "image",
  contourCoordinates: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  sketchApproved: false,
  anchorLocation: null,
  snappedRoute: null,
  editedRoute: null,
  finalRoute: null,
  uploadedImageBase64: "data:image/png;base64,abc",
});
assert.equal(unapprovedImageAtReview.currentStep, 3);
assert.equal(unapprovedImageAtReview.sketchApproved, false);

const staleSourceOnly = reconcileDraft({
  version: 1,
  updatedAt: new Date().toISOString(),
  currentStep: 5,
  selectedCityId: "manhattan",
  sourceKind: null,
  contourCoordinates: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  sketchApproved: true,
  anchorLocation: {
    anchorLatLngs: [
      [40, -73],
      [40.001, -73.001],
    ],
    center: [40, -73],
    rotationDeg: 0,
    scale: 1,
  },
  snappedRoute: {
    coordinates: [
      [40, -73],
      [40.001, -73.001],
    ],
  },
  editedRoute: null,
  finalRoute: null,
  uploadedImageBase64: "data:image/png;base64,abc",
});
assert.equal(staleSourceOnly.currentStep, 1);
assert.equal(staleSourceOnly.contourCoordinates, null);
assert.equal(staleSourceOnly.sketchApproved, false);
assert.equal(staleSourceOnly.anchorLocation, null);
assert.equal(staleSourceOnly.snappedRoute, null);
assert.equal(staleSourceOnly.uploadedImageBase64, null);

// hand drawings survive a save and load, per city; broken ones are dropped
const drawings: Drawings = {
  manhattan: {
    tap: {
      points: [[40.78, -73.97], [40.79, -73.96], [40.78, -73.95]],
      modes: ["streets", { drawn: [[40.785, -73.958]] }],
    },
  },
  chicago: { sketch: [[[41.88, -87.63], [41.89, -87.62]]] },
};
const plain = {
  currentStep: 2, selectedCityId: "manhattan", sourceKind: "freehand" as const, contourCoordinates: null,
  sketchApproved: true, anchorLocation: null, snappedRoute: null, editedRoute: null, finalRoute: null, uploadedImageBase64: null,
};
saveCreateDraft({ ...plain, drawings, freehandStyle: "sketch" });
assert.deepEqual(loadCreateDraft()?.drawings, drawings);
assert.equal(loadCreateDraft()?.freehandStyle, "sketch");
assert.equal(hasDrawing(drawings), true);
assert.equal(hasDrawing({ manhattan: { tap: { points: [], modes: [] } } }), false);
saveCreateDraft({ ...plain, drawings: { manhattan: { tap: { points: [[40.78, -73.97]], modes: ["streets"] } }, nowhere: drawings.chicago! } });
assert.deepEqual(loadCreateDraft()?.drawings, {});
saveCreateDraft(plain);
assert.deepEqual(loadCreateDraft()?.drawings, {}, "drafts saved before this still open");

// the DRAW button opens drawing, never the list of ready-made shapes
const opened = (d: Partial<CreateDraftV1>) => {
  saveCreateDraft({ ...plain, ...d });
  const o = draftForDrawing(loadCreateDraft())!;
  return [o.currentStep, o.sourceKind, o.selectedCityId];
};
assert.equal(draftForDrawing(null), null);
assert.deepEqual(opened({ currentStep: 1, sourceKind: null }), [0, null, "manhattan"], "was on the shape list");
assert.deepEqual(opened({ currentStep: 1, sourceKind: null, drawings }), [2, "freehand", "manhattan"]);
assert.deepEqual(opened({ currentStep: 0, sourceKind: null, selectedCityId: "dc", drawings: { chicago: drawings.chicago! } }), [2, "freehand", "chicago"]);
assert.deepEqual(opened({ currentStep: 4, sourceKind: "image", drawings }), [0, null, "manhattan"], "a picked shape is not a drawing");
assert.equal(isPickedShape(loadCreateDraft()), true);
assert.deepEqual(opened({ currentStep: 2, drawings }), [2, "freehand", "manhattan"]);

clearCreateDraft();
assert.equal(loadCreateDraft(), null);

console.log("createDraftStorage tests ok");
