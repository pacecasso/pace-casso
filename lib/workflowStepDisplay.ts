/** User-facing step labels; internal step indices stay as in WorkflowController. */

export type StepNum = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * tap: drawn on the map, straight to the finish. sketch: drawn, then snapped.
 * ready: a ready-made route. shape: a starter shape, placed on the map first.
 */
export type FlowKind = "tap" | "sketch" | "ready" | "shape";

const ORDER: Record<FlowKind, StepNum[]> = {
  tap: [0, 2, 6],
  sketch: [0, 2, 4, 5, 6],
  ready: [0, 1, 4, 5, 6],
  shape: [0, 1, 3, 4, 5, 6],
};

const LABEL: Record<StepNum, string> = {
  0: "Pick city",
  1: "Pick a shape",
  2: "Draw on map",
  3: "Place on map",
  4: "Snap to streets",
  5: "Tune your route",
  6: "Export & share",
};

export function getStepDisplay(
  currentStep: StepNum,
  flow: FlowKind,
): { stepNum: number; total: number; label: string } {
  // a drawing that ends up on a step tapping skips is counted the long way
  const order = flow === "tap" && !ORDER.tap.includes(currentStep) ? ORDER.sketch : ORDER[flow];
  return {
    stepNum: Math.max(0, order.indexOf(currentStep)) + 1,
    total: order.length,
    label: LABEL[currentStep],
  };
}
