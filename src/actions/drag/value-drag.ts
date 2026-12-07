import isEqual from "lodash/isEqual";
import type { AnimationData } from "../../store-types";
import type {
  DragMarkerHandleOffsets,
  DragStampTransform,
  DragState,
  SelectionState,
  ValueDragStartInput,
  ValueDragTarget,
  ValueDragTrackInput,
  ValueDragTrack,
  ValueDragUpdateInput,
  ValueDragsStartInput,
  ValueDragsUpdateInput,
  ValueScale,
} from "../../types";
import type { SelectionCleanup, TrackDiffOp } from "../../types/util/diff";
import type { SimpleKeypoint, SimpleRawValue, SimpleTrack } from "../../types/data/simple-track";
import { insertKeypointAtWorldStamp } from "../insert-keypoint-at-stamp";
import { findKeyAtStamp, localToWorld } from "../../functions/key-at-stamp";
import { computeLocalStamp } from "../../functions/compute-instance-time";
import {
  resolveNewKeyTransitionPreferences,
  resolveNewKeyTransitions,
} from "../../functions/resolve-new-key-transitions";
import { cloneTransitionValue } from "../../utils/clone-transitions";
import { DEFAULT_TRANSITION_IN, DEFAULT_TRANSITION_OUT } from "../../constants";
import { getWorldControlPoints } from "../../functions/get-world-control-points";
import { clearSelection } from "../../functions/selection-state-manager";
import { computeDragDiffOps, applyTrackDiffOpsToTrack } from "../../functions/drag-diff-ops";
import { currentDerivedSnapshot } from "../../subscriptions/init-derived-orchestrator";

const DEFAULT_TRANSFORM: DragStampTransform = {
  offset: 0,
  timescale: 1,
};

const resolveInstanceTransform = (state: AnimationData, instanceId: string): DragStampTransform => {
  for (const namespace of Object.values(state.namespaces)) {
    const instance = namespace.animationInstances[instanceId];
    if (instance) {
      return {
        offset: instance.settings.offset ?? 0,
        timescale: instance.settings.timescale ?? 1,
      };
    }
  }

  return DEFAULT_TRANSFORM;
};

const extractNumericValue = (value: unknown): number | undefined =>
  typeof value === "number" ? value : undefined;

const cloneRawValue = (value: SimpleRawValue): SimpleRawValue => {
  try {
    return JSON.parse(JSON.stringify(value)) as SimpleRawValue;
  } catch {
    return value;
  }
};

const cloneTransitionInfo = (
  transitions?: SimpleKeypoint["transitions"],
): SimpleKeypoint["transitions"] => {
  if (!transitions) {
    return undefined;
  }
  return {
    in: cloneTransitionValue(transitions.in),
    out: cloneTransitionValue(transitions.out),
    pairing: transitions.pairing,
  };
};

const cloneKeypoint = (point: SimpleKeypoint): SimpleKeypoint => ({
  ...point,
  value: cloneRawValue(point.value),
  transitions: cloneTransitionInfo(point.transitions),
});

const arraysEqual = (left: string[], right: string[]): boolean => {
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
};

interface SeedInsertionResult {
  inserted: SimpleKeypoint;
  diffs: TrackDiffOp[];
  track: SimpleTrack;
}

const buildSeedInsertDiffs = (
  state: AnimationData,
  track: SimpleTrack,
  worldStamp: number,
  instanceId: string,
  localStamp: number | undefined,
  firstKeyTransitions: SimpleKeypoint["transitions"],
): SeedInsertionResult | undefined => {
  const seededTrack: SimpleTrack = {
    ...track,
    points: track.points.map(cloneKeypoint),
  };
  const seedState: AnimationData = {
    ...state,
    tracks: {
      ...state.tracks,
      [track.id]: seededTrack,
    },
  };

  // Build a non-destructive insertion so preview/commit can share diff ops.
  let inserted = insertKeypointAtWorldStamp(seedState, track.id, worldStamp, instanceId);
  if (!inserted) {
    // Nothing gives the track a value at the stamp: it is empty and its
    // animatable declares no default. The key still needs a place to hold the
    // drag's value, and the drag shows and writes the track only once it has
    // one, so the placeholder value is never seen.
    if (seededTrack.points.length > 0) return undefined;
    const transform = resolveInstanceTransform(state, instanceId);
    const stamp =
      localStamp ?? computeLocalStamp(worldStamp, transform.timescale || 1, transform.offset);
    inserted = {
      id: crypto.randomUUID(),
      stamp,
      value: 0,
      transitions: resolveNewKeyTransitions({
        prevPoint: undefined,
        nextPoint: undefined,
        anchor: { stamp, value: 0 },
        defaults: resolveNewKeyTransitionPreferences(state),
      }),
    };
    seededTrack.points.push(inserted);
  }
  // A host keying at a local stamp it holds exactly gets the key there, not at
  // that stamp's round trip through world time.
  if (localStamp !== undefined) inserted.stamp = localStamp;
  if (track.points.length === 0 && firstKeyTransitions)
    inserted.transitions = cloneTransitionInfo(firstKeyTransitions);

  const diffs: TrackDiffOp[] = [];
  const baseById = new Map(track.points.map((point) => [point.id, point]));
  seededTrack.points.forEach((point) => {
    const original = baseById.get(point.id);
    if (!original) {
      diffs.push({
        type: "insertKeypoint",
        trackId: track.id,
        keypoint: {
          id: point.id,
          stamp: point.stamp,
          value: cloneRawValue(point.value),
          transitions: point.transitions
            ? {
                in: cloneTransitionValue(point.transitions.in),
                out: cloneTransitionValue(point.transitions.out),
                pairing: point.transitions.pairing,
              }
            : undefined,
        },
      });
      return;
    }

    const changes: Extract<TrackDiffOp, { type: "updateKeypoint" }>["changes"] = {};
    if (!Object.is(original.stamp, point.stamp)) {
      changes.stamp = point.stamp;
    }
    if (!isEqual(original.value, point.value)) {
      changes.value = cloneRawValue(point.value);
    }
    if (!isEqual(original.transitions, point.transitions)) {
      changes.transitions = point.transitions
        ? {
            in: cloneTransitionValue(point.transitions.in),
            out: cloneTransitionValue(point.transitions.out),
            pairing: point.transitions.pairing,
          }
        : undefined;
    }

    if (Object.keys(changes).length > 0) {
      diffs.push({
        type: "updateKeypoint",
        trackId: track.id,
        keypointId: original.id,
        changes,
      });
    }
  });

  const nextOrder = seededTrack.points.map((point) => point.id);
  if (
    !arraysEqual(
      nextOrder,
      track.points.map((point) => point.id),
    )
  ) {
    diffs.push({
      type: "reorderKeypoints",
      trackId: track.id,
      order: nextOrder,
    });
  }

  return {
    inserted,
    diffs,
    track: seededTrack,
  };
};

const buildAnchorFrameId = (
  keypointId: string,
  trackId: string,
  namespaceId: string,
  instanceId: string,
): string => `${keypointId}-${trackId}-${namespaceId}-${instanceId}`;

const findKeypointAtStamp = (
  track: SimpleTrack,
  worldStamp: number,
  timing: { timescale: number; offset: number },
): SimpleKeypoint | undefined => findKeyAtStamp(track.points, worldStamp, localToWorld(timing));

const resolveValueScale = (
  inputScale: ValueScale | undefined,
  state: AnimationData,
  rowId: string,
): ValueScale | undefined => {
  if (inputScale) return inputScale;
  const row = currentDerivedSnapshot(state)?.rows?.[rowId]?.computed;
  if (!row?.verticalBounds) return undefined;
  // Value-driven drags use literal row bounds; visual padding/offset from spline views is ignored.
  return {
    domain: [row.verticalBounds.min, row.verticalBounds.max],
    clamp: true,
  };
};

const computeMarkerHandleOffsets = ({
  track,
  keypoint,
}: {
  track: SimpleTrack;
  keypoint: SimpleKeypoint;
}): DragMarkerHandleOffsets | undefined => {
  const anchorValue = extractNumericValue(keypoint.value);
  if (typeof anchorValue !== "number") {
    return undefined;
  }

  const pointIndex = track.points.findIndex((point) => point.id === keypoint.id);
  if (pointIndex === -1) {
    return undefined;
  }

  const offsets: DragMarkerHandleOffsets = {};

  const nextPoint = track.points[pointIndex + 1];
  const outTransition = keypoint.transitions?.out ?? DEFAULT_TRANSITION_OUT;
  if (nextPoint) {
    const neighborValue = extractNumericValue(nextPoint.value);
    if (typeof neighborValue === "number") {
      const { start: cpWorld } = getWorldControlPoints(
        keypoint.stamp,
        nextPoint.stamp,
        anchorValue,
        neighborValue,
        { out: outTransition },
        { in: nextPoint.transitions?.in },
      );
      const deltaX = cpWorld.x - keypoint.stamp;
      const deltaY = (cpWorld.y as number) - anchorValue;
      offsets.out = {
        neighborKeypointId: nextPoint.id,
        delta: {
          x: deltaX,
          y: deltaY,
        },
      };
    }
  }

  const prevPoint = track.points[pointIndex - 1];
  const inTransition = keypoint.transitions?.in ?? DEFAULT_TRANSITION_IN;
  if (prevPoint) {
    const neighborValue = extractNumericValue(prevPoint.value);
    if (typeof neighborValue === "number") {
      const { end: cpWorld } = getWorldControlPoints(
        prevPoint.stamp,
        keypoint.stamp,
        neighborValue,
        anchorValue,
        { out: prevPoint.transitions?.out },
        { in: inTransition },
      );
      const deltaX = cpWorld.x - keypoint.stamp;
      const deltaY = (cpWorld.y as number) - anchorValue;
      offsets.in = {
        neighborKeypointId: prevPoint.id,
        delta: {
          x: deltaX,
          y: deltaY,
        },
      };
    }
  }

  if (!offsets.in && !offsets.out) {
    return undefined;
  }

  return offsets;
};

const isNonEditableTrack = (state: AnimationData, trackId: string): boolean =>
  Object.values(state.instancedTrackSources).some((row) =>
    row.data.some((d) => d.trackId === trackId && (d.locked || d.readonly)),
  );

/** The track's key the drag sets, resolved at the drag's start. */
const resolveValueTrack = (
  state: AnimationData,
  input: ValueDragsStartInput,
  transform: DragStampTransform,
  entry: ValueDragTrackInput,
): ValueDragTrack | undefined => {
  const track = state.tracks[entry.trackId];
  if (!track) return undefined;
  let keypoint = findKeypointAtStamp(track, input.worldStamp, transform);
  let seedDiffs: TrackDiffOp[] | undefined;
  let activeTrack = track;
  if (!keypoint) {
    // Seed an insert diff so preview/commit can apply a consistent pipeline.
    const seedInsertion = buildSeedInsertDiffs(
      state,
      track,
      input.worldStamp,
      input.instanceId,
      input.localStamp,
      entry.firstKeyTransitions as SimpleKeypoint["transitions"],
    );
    if (!seedInsertion) return undefined;
    keypoint = seedInsertion.inserted;
    seedDiffs = seedInsertion.diffs;
    activeTrack = seedInsertion.track;
  }
  if (extractNumericValue(keypoint.value) === undefined) return undefined;

  // Every point's handles stay where they are while the key's value moves.
  const markerHandleOffsets: Record<string, DragMarkerHandleOffsets> = {};
  activeTrack.points.forEach((point) => {
    const offsets = computeMarkerHandleOffsets({ track: activeTrack, keypoint: point });
    if (offsets) markerHandleOffsets[point.id] = offsets;
  });

  const valueScale = resolveValueScale(entry.valueScale, state, entry.rowId);
  return {
    trackId: entry.trackId,
    rowId: entry.rowId,
    keypointId: keypoint.id,
    inserted: seedDiffs !== undefined,
    points: activeTrack.points.map(cloneKeypoint),
    ...(seedDiffs ? { seedDiffs } : {}),
    ...(Object.keys(markerHandleOffsets).length > 0 ? { markerHandleOffsets } : {}),
    ...(valueScale ? { valueScale } : {}),
  };
};

/**
 * Start a value drag over several tracks of one instance at one stamp.
 *
 * Each track's key at the stamp is resolved now: the key already there, or
 * one inserted there (with its segment split as a new key's is), held as a
 * diff until the commit. The drag shows and writes only the tracks
 * {@link updateValueDrags} has given a value, so a track the gesture leaves
 * alone keeps its stored points, no inserted key included.
 *
 * The drag is refused as a whole when any of its tracks cannot be edited
 * (locked or read-only on a row) or holds no numeric value at the stamp: a
 * drag that cannot set every track it was asked to sets none.
 */
export function startValueDrags(state: AnimationData, input: ValueDragsStartInput): void {
  state.dragState = undefined;

  // Permission/lock gate: drag updates/commits inherit it by virtue of
  // `dragState` being undefined when the start was rejected.
  if (input.tracks.length === 0) return;
  if (input.tracks.some(({ trackId }) => isNonEditableTrack(state, trackId))) return;

  const instanceTransform = resolveInstanceTransform(state, input.instanceId);
  const valueTracks: ValueDragTrack[] = [];
  for (const entry of input.tracks) {
    if (valueTracks.some(({ trackId }) => trackId === entry.trackId)) continue;
    const resolved = resolveValueTrack(state, input, instanceTransform, entry);
    if (!resolved) return;
    valueTracks.push(resolved);
  }

  const first = valueTracks[0];
  const firstPoint = first.points.find((point) => point.id === first.keypointId)!;
  state.dragState = {
    axis: "vertical",
    instanceId: input.instanceId,
    instanceTransform,
    anchor: {
      keypointId: first.keypointId,
      trackId: first.trackId,
      rowId: first.rowId,
      valueScale: first.valueScale,
    },
    anchorFrameId: buildAnchorFrameId(
      first.keypointId,
      first.trackId,
      input.namespaceId,
      input.instanceId,
    ),
    stampOrigin: firstPoint.stamp,
    anchorValueOrigin: extractNumericValue(firstPoint.value),
    modifiers: {
      alt: false,
      shift: false,
      meta: false,
    },
    valueTracks,
    valueTargets: {},
    trackSnapshots: {},
    ...(input.dragId !== undefined ? { valueDragId: input.dragId } : {}),
    ...(input.restoreSelection ? { valueSelectionBefore: state.selectionState } : {}),
  };
}

/** Start a value drag on one track: {@link startValueDrags} with that track alone. */
export function startValueDrag(state: AnimationData, input: ValueDragStartInput): void {
  startValueDrags(state, {
    namespaceId: input.namespaceId,
    instanceId: input.instanceId,
    worldStamp: input.worldStamp,
    tracks: [{ trackId: input.trackId, rowId: input.rowId, valueScale: input.valueScale }],
  });
}

const sameKeys = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((key, index) => key === right[index]);

/** The selection a value drag's preview reads: the key of each track it sets, anchored on its anchor. */
const valueDragSelection = (dragState: DragState): SelectionState => {
  const keypoints = new Map<string, Set<string>>();
  for (const [trackId, target] of Object.entries(dragState.valueTargets ?? {}))
    keypoints.set(trackId, new Set([target.keypointId]));
  return {
    instanceId: dragState.instanceId,
    keypoints,
    reference: dragState.anchorFrameId
      ? { rowId: dragState.anchor.rowId, markerId: dragState.anchorFrameId }
      : null,
  };
};

/** Whether the selection still holds every key a value drag sets, on the drag's instance. */
const selectionHoldsDrag = (selection: SelectionState, dragState: DragState): boolean =>
  selection.instanceId === dragState.instanceId &&
  Object.entries(dragState.valueTargets ?? {}).every(([trackId, target]) =>
    selection.keypoints.get(trackId)?.has(target.keypointId),
  );

/**
 * Set the value of each track of the active value drag. The tracks given a
 * value are the drag: their keys are what the derived snapshot previews (from
 * `trackSnapshots`, with the inserted keys in place) and what the selection
 * holds, and the first of them anchors the drag. These are rebuilt only when
 * the set of tracks with a value changes; otherwise only the values move. A
 * selection changed while the drag runs (a deselect) is set back to the
 * drag's keys, since the preview is the selection's.
 */
export function updateValueDrags(state: AnimationData, input: ValueDragsUpdateInput): void {
  const current = state.dragState;
  if (!current?.valueTracks) return;

  const valueTargets: Record<string, ValueDragTarget> = {};
  const valued: ValueDragTrack[] = [];
  for (const entry of current.valueTracks) {
    const value = input.values[entry.trackId];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    valued.push(entry);
    valueTargets[entry.trackId] = {
      keypointId: entry.keypointId,
      value,
      ...(entry.valueScale ? { valueScale: entry.valueScale } : {}),
    };
  }

  const modifiers = { ...input.modifiers };
  const valuedIds = valued.map(({ trackId }) => trackId);
  if (sameKeys(Object.keys(current.valueTargets ?? {}), valuedIds)) {
    state.dragState = { ...current, modifiers, valueTargets };
    if (!selectionHoldsDrag(state.selectionState, state.dragState))
      state.selectionState = valueDragSelection(state.dragState);
    return;
  }

  const trackSnapshots: NonNullable<DragState["trackSnapshots"]> = {};
  const seedDiffs: TrackDiffOp[] = [];
  let markerHandleOffsets: DragState["markerHandleOffsets"];
  const keypoints = new Map<string, Set<string>>();
  for (const entry of valued) {
    trackSnapshots[entry.trackId] = {
      points: (entry.points as SimpleKeypoint[]).map(cloneKeypoint),
    };
    if (entry.seedDiffs) seedDiffs.push(...entry.seedDiffs);
    if (entry.markerHandleOffsets)
      markerHandleOffsets = { ...markerHandleOffsets, ...entry.markerHandleOffsets };
    keypoints.set(entry.trackId, new Set([entry.keypointId]));
  }

  const anchorTrack = valued[0];
  let { anchor, anchorFrameId, stampOrigin, anchorValueOrigin } = current;
  if (anchorTrack && anchorTrack.trackId !== current.anchor.trackId) {
    const point = anchorTrack.points.find(({ id }) => id === anchorTrack.keypointId)!;
    // Everything after the anchor's own ids in its frame id names the drag's
    // namespace and instance, which every track of the drag shares.
    const scope = (current.anchorFrameId ?? "").slice(
      `${current.anchor.keypointId}-${current.anchor.trackId}-`.length,
    );
    anchor = {
      keypointId: anchorTrack.keypointId,
      trackId: anchorTrack.trackId,
      rowId: anchorTrack.rowId,
      valueScale: anchorTrack.valueScale,
    };
    anchorFrameId = `${anchorTrack.keypointId}-${anchorTrack.trackId}-${scope}`;
    stampOrigin = point.stamp;
    anchorValueOrigin = extractNumericValue(point.value);
  }

  const selection: SelectionState = anchorTrack
    ? {
        instanceId: current.instanceId,
        keypoints,
        reference: anchorFrameId ? { rowId: anchor.rowId, markerId: anchorFrameId } : null,
      }
    : clearSelection(state.selectionState);
  state.selectionState = selection;

  state.dragState = {
    ...current,
    anchor,
    anchorFrameId,
    stampOrigin,
    anchorValueOrigin,
    modifiers,
    valueTargets,
    trackSnapshots,
    seedDiffs: seedDiffs.length > 0 ? seedDiffs : undefined,
    markerHandleOffsets,
    insertedKeypoint: anchorTrack?.inserted
      ? { trackId: anchorTrack.trackId, keypointId: anchorTrack.keypointId }
      : undefined,
  };
}

/** Set the value of a one-track value drag: {@link updateValueDrags} for its track. */
export function updateValueDrag(state: AnimationData, input: ValueDragUpdateInput): void {
  const current = state.dragState;
  if (!current?.valueTracks) return;
  updateValueDrags(state, {
    values: { [current.valueTracks[0].trackId]: input.currentValue },
    modifiers: input.modifiers,
  });
}

/** Explicit animatable constraint bounds of a track, used to clamp its value. */
const constraintBoundsOf = (
  state: AnimationData,
  trackId: string,
): { min: number; max: number } | undefined => {
  const track = state.tracks[trackId];
  const animatable = track && state.animatables[track.animatableId];
  if (animatable?.type !== "number") return undefined;
  const min = animatable.constraints?.min;
  const max = animatable.constraints?.max;
  return typeof min === "number" && typeof max === "number" ? { min, max } : undefined;
};

/**
 * Commit the active value drag: every track given a value takes its key, the
 * inserted ones included, in this one write.
 *
 * A track's write is the one the derived snapshot projected for the drag as
 * it now is, when a row showing the track projected one; a track no row shows
 * is projected here from the drag itself, by the same computation.
 */
export function commitValueDrag(state: AnimationData): void {
  const snapshot = currentDerivedSnapshot(state);
  const dragState = snapshot?.dragContext ?? state.dragState;
  if (!dragState?.valueTracks) {
    state.dragState = undefined;
    return;
  }

  const restore = state.dragState?.valueSelectionBefore ?? dragState.valueSelectionBefore;
  const targets = dragState.valueTargets ?? {};
  const valued = dragState.valueTracks.filter(({ trackId }) => targets[trackId] !== undefined);
  if (valued.length === 0) {
    endValueDrag(state, restore);
    return;
  }

  // The drag writes every key it was given a value for. A selection changed
  // since the last update (a deselect) is set back to the drag's keys, and
  // the snapshot's diffs, projected under the other selection, are not used.
  const held = selectionHoldsDrag(state.selectionState, dragState);
  if (!held) state.selectionState = valueDragSelection(dragState);
  const selection = state.selectionState;
  const pendingByTrack = new Map<string, TrackDiffOp[]>();
  (held ? (dragState.pendingDiffs ?? []) : []).forEach((diff) => {
    if (diff.type === "handle") return;
    const list = pendingByTrack.get(diff.trackId) ?? [];
    list.push(diff);
    pendingByTrack.set(diff.trackId, list);
  });
  const selectionCleanups: SelectionCleanup[] = (dragState.pendingSelectionCleanups ?? []).filter(
    (cleanup) => pendingByTrack.has(cleanup.trackId),
  );

  for (const entry of valued) {
    const track = state.tracks[entry.trackId];
    if (!track) continue;
    let diffs = pendingByTrack.get(entry.trackId);
    if (!diffs) {
      const constraintBounds = constraintBoundsOf(state, entry.trackId);
      const projected = computeDragDiffOps({
        trackId: entry.trackId,
        trackPoints: track.points,
        snapshotPoints: dragState.trackSnapshots?.[entry.trackId]?.points ?? entry.points,
        dragState,
        selection,
        bounds: constraintBounds,
        constraintBounds,
        preferAnchorId:
          dragState.anchor.trackId === entry.trackId ? dragState.anchor.keypointId : undefined,
      });
      diffs = projected.diffs;
      if (projected.selectionCleanup) selectionCleanups.push(projected.selectionCleanup);
    }
    applyTrackDiffOpsToTrack(track, [...(entry.seedDiffs ?? []), ...diffs]);
  }

  selectionCleanups.forEach(({ trackId, removedIds }) => {
    const selected = selection.keypoints.get(trackId);
    if (!selected) return;
    removedIds.forEach((id) => selected.delete(id));
    if (selected.size === 0) selection.keypoints.delete(trackId);
  });

  endValueDrag(state, restore);
}

/**
 * Clears the value drag, giving back the selection it found, when it was
 * asked to, without the keys that no longer exist.
 */
function endValueDrag(state: AnimationData, restore: SelectionState | undefined): void {
  state.dragState = undefined;
  if (!restore) return;
  const keypoints = new Map<string, Set<string>>();
  restore.keypoints.forEach((ids, trackId) => {
    const existing = new Set(state.tracks[trackId]?.points.map((point) => point.id) ?? []);
    const kept = new Set([...ids].filter((id) => existing.has(id)));
    if (kept.size > 0) keypoints.set(trackId, kept);
  });
  state.selectionState = { ...restore, keypoints };
}

/**
 * Cancel the active value drag. The stored tracks were never touched, so
 * nothing is written. The selection the drag found is given back when it was
 * asked to; otherwise a selection holding a key the drag inserted is cleared,
 * since that key no longer exists.
 */
export function cancelValueDrag(state: AnimationData): void {
  const current = state.dragState;
  if (!current) {
    return;
  }

  if (
    !current.valueSelectionBefore &&
    (current.insertedKeypoint || current.valueTracks?.some(insertedAndShown(current)))
  ) {
    state.selectionState = clearSelection(state.selectionState);
  }

  endValueDrag(state, current.valueSelectionBefore);
}

const insertedAndShown =
  (dragState: DragState) =>
  (entry: ValueDragTrack): boolean =>
    entry.inserted && dragState.valueTargets?.[entry.trackId] !== undefined;
