import { afterEach, describe, expect, test } from "vitest";
import { buildDerivedSnapshot } from "../../functions";
import type { ViolationCache } from "../../functions/build-derived-snapshot";
import { createEmptySelectionState } from "../../functions/selection-state-manager";
import { testTrackEvaluator } from "../../test-fixtures/track-evaluator";
import { createMinimalAnimationStore } from "../../test-fixtures";
import { TRACK_IDS } from "../../test-fixtures/animation-store-factory";
import { buildTrackKey } from "../../utils/track-key";
import { ViolationType, type DragState, type Track, type Violation } from "../../types";
import { flushMicrotasks } from "../utils/flush-microtasks";

/**
 * The host's violations in a drag's preview and through the store, and the
 * ids and objects the editor's own violations keep across rebuilds.
 */

const NAMESPACE = "default";
const INSTANCE = "main";
const trackKey = buildTrackKey(NAMESPACE, INSTANCE, TRACK_IDS.SCALE);

const hostViolation: Violation = {
  id: "host-1",
  stampRange: { start: 100, end: 200 },
  type: ViolationType.Torque,
  trackId: TRACK_IDS.SCALE,
  namespace: NAMESPACE,
  instanceId: INSTANCE,
  detail: { peak: 60, peakStamp: 150, limit: 56 },
};

/** A large vertical drag of the scale track's third key, past its bounds. */
function dragOf(state: ReturnType<ReturnType<typeof createMinimalAnimationStore>["getState"]>) {
  const rowId = Object.keys(state.instancedTrackSources)[0];
  const track = state.tracks[TRACK_IDS.SCALE];
  const anchor = track.points.find((point) => point.id === "s2")!;
  const selectionState = createEmptySelectionState(INSTANCE);
  selectionState.keypoints.set(TRACK_IDS.SCALE, new Set([anchor.id]));
  const dragState: DragState = {
    axis: "vertical",
    instanceId: INSTANCE,
    instanceTransform: { offset: 0, timescale: 1 },
    anchor: {
      keypointId: anchor.id,
      trackId: TRACK_IDS.SCALE,
      rowId,
      valueScale: { domain: [0, 2], clamp: false },
    },
    anchorValueOrigin: anchor.value as number,
    normalizedValueDelta: 5,
    modifiers: { alt: false, shift: false, meta: false },
  };
  return { rowId, selectionState, dragState };
}

function snapshotOf(
  state: ReturnType<ReturnType<typeof createMinimalAnimationStore>["getState"]>,
  overrides: Partial<Parameters<typeof buildDerivedSnapshot>[0]> = {},
) {
  return buildDerivedSnapshot({
    trackEvaluator: testTrackEvaluator,
    tracks: state.tracks,
    namespaces: state.namespaces,
    animations: state.animations,
    animatables: state.animatables,
    instancedTrackSources: state.instancedTrackSources,
    dragState: undefined,
    selectionState: createEmptySelectionState(INSTANCE),
    version: 1,
    ...overrides,
  });
}

describe("host violations while a key is dragged", () => {
  test("the drag's preview of a track the host checks shows the host's violations, on the track and its row", () => {
    const state = createMinimalAnimationStore({ trackEvaluator: testTrackEvaluator }).getState();
    const { rowId, selectionState, dragState } = dragOf(state);
    // The editor's own checks find something in this drag.
    const own = snapshotOf(state, { dragState, selectionState });
    expect(own.tracks[trackKey]?.preview?.violations?.length ?? 0).toBeGreaterThan(0);

    const hosted = snapshotOf(state, {
      dragState,
      selectionState,
      hostViolations: { [trackKey]: [hostViolation] },
    });
    expect(hosted.tracks[trackKey]?.preview?.violations).toEqual([hostViolation]);
    expect(Object.values(hosted.rows[rowId].computed.violationSet.violations)).toEqual([
      hostViolation,
    ]);
  });
});

describe("host violations through the store", () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => cleanup?.());

  test("the derived snapshot follows the store's hostViolations", async () => {
    const store = createMinimalAnimationStore({ trackEvaluator: testTrackEvaluator });
    cleanup = store.getState().initAnimationSubscriptions();
    await flushMicrotasks();
    store.setState({ hostViolations: { [trackKey]: [hostViolation] } });
    await flushMicrotasks();
    expect(store.getState().derivedSnapshot?.tracks[trackKey]?.canonical.violations).toEqual([
      hostViolation,
    ]);
    store.setState({ hostViolations: { [trackKey]: [] } });
    await flushMicrotasks();
    expect(store.getState().derivedSnapshot?.tracks[trackKey]?.canonical.violations).toEqual([]);
  });
});

describe("the editor's own violations across rebuilds", () => {
  test("a rebuild that changes no track keeps every violation list as it was", () => {
    const state = createMinimalAnimationStore({ trackEvaluator: testTrackEvaluator }).getState();
    const cache: ViolationCache = new Map();
    // Past the bounds, so the track has violations to keep.
    const track = state.tracks[TRACK_IDS.SCALE];
    const tracks = {
      ...state.tracks,
      [TRACK_IDS.SCALE]: {
        ...track,
        points: track.points.map((point, i) => (i === 1 ? { ...point, value: 99 } : point)),
      } as Track<never>,
    };
    const first = snapshotOf(state, { tracks, violationCache: cache });
    const violations = first.tracks[trackKey]!.canonical.violations;
    expect(violations.length).toBeGreaterThan(0);
    const selected = createEmptySelectionState(INSTANCE);
    selected.keypoints.set(TRACK_IDS.SCALE, new Set(["s1"]));
    const second = snapshotOf(state, { tracks, violationCache: cache, selectionState: selected });
    expect(second.tracks[trackKey]!.canonical.violations).toBe(violations);
  });

  test("an edit that moves a violation keeps its id", () => {
    const state = createMinimalAnimationStore({ trackEvaluator: testTrackEvaluator }).getState();
    const cache: ViolationCache = new Map();
    const track = state.tracks[TRACK_IDS.SCALE];
    const withPeak = (value: number) => ({
      ...state.tracks,
      [TRACK_IDS.SCALE]: {
        ...track,
        points: track.points.map((point, i) => (i === 1 ? { ...point, value } : point)),
      } as Track<never>,
    });
    const before = snapshotOf(state, { tracks: withPeak(99), violationCache: cache });
    const after = snapshotOf(state, { tracks: withPeak(120), violationCache: cache });
    const upper = (snapshot: typeof before) =>
      snapshot.tracks[trackKey]!.canonical.violations.find((v) => v.type === ViolationType.Upper)!;
    expect(upper(after).stampRange).not.toEqual(upper(before).stampRange);
    expect(upper(after).id).toBe(upper(before).id);
    expect(after.tracks[trackKey]!.canonical.violations).not.toBe(
      before.tracks[trackKey]!.canonical.violations,
    );
  });
});
