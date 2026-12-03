import type { AnimationData } from "../store-types";
import { Keypoint } from "../types";
import { trackCurve } from "../functions/track-curve";
import { findKeyAtStamp } from "../functions/key-at-stamp";
import {
  findInsertionNeighbors,
  resolveNewKeyTransitionPreferences,
  resolveNewKeyTransitions,
} from "../functions/resolve-new-key-transitions";
import type { SimpleKeypoint, SimpleRawValue } from "../types/data/simple-track";

export interface KeypointDelta<T extends SimpleRawValue> extends Omit<
  Keypoint<T>,
  "stamp" | "value"
> {
  stamp: number | ((current: number) => number);
  value: T | ((current: T) => T);
}

/**
 * Updates or adds a keypoint in the specified track within the animation state.
 *
 * @param state - The current animation data state.
 * @param trackId - The ID of the track to update.
 * @param keypoint - The keypoint data to update or add. If updating, it should match by id or stamp (which can only match via a non-delta update).
 * @returns The updated or newly added keypoint, or undefined if the track does not exist.
 */
export function updateKeypoint(
  state: AnimationData,
  trackId: string,
  keypoint: Partial<SimpleKeypoint> | KeypointDelta<SimpleRawValue>,
  _matchSlopeWhenInserting = true,
): SimpleKeypoint | undefined {
  const track = state.tracks[trackId];
  if (!track) {
    return;
  }
  const points = track.points;
  const currentStamp = state.playerStore.getState().player.stamp;
  const matchStamp = keypoint.stamp ?? currentStamp;
  // An explicit id selects only that key; stamps can intentionally coincide.
  // A write naming a time edits the key at that time, matched as every
  // key-at-a-time path matches, and keeps that key's time so the write does
  // not nudge it.
  const atStamp =
    keypoint.id === undefined && typeof matchStamp === "number"
      ? findKeyAtStamp(points, matchStamp)
      : undefined;
  const existingPoints =
    keypoint.id !== undefined
      ? points.filter((point) => point.id === keypoint.id)
      : atStamp
        ? [atStamp]
        : [];
  if (existingPoints.length > 0) {
    // Stamp-only edits choose the first existing key without discarding its peers.
    const existingPoint = existingPoints[0];
    const updatedPoint = getUpdatedPoint(
      existingPoint,
      atStamp ? { ...keypoint, stamp: atStamp.stamp } : keypoint,
    );
    state.tracks[trackId].points = points.flatMap((point) => {
      if (point === existingPoint) return [updatedPoint];
      if (point.id === existingPoint.id) return [];
      return [point];
    });
    return updatedPoint;
  } else if (keypoint.value !== undefined || existingPoints.length === 0) {
    // We need to insert a new point because one does not yet exist
    let stamp = currentStamp;
    if (typeof keypoint.stamp === "number") {
      stamp = keypoint.stamp;
    } else if (typeof keypoint.stamp === "function") {
      stamp = keypoint.stamp(stamp);
    }
    const seedStamp = currentStamp;
    if (track.points.length === 0 && stamp !== seedStamp) {
      // Preserve a default anchor only when it is distinct from the authored key.
      const defaultValue = state.animatables[track.animatableId]?.default;
      if (defaultValue !== undefined) {
        const seedPoint: SimpleKeypoint = {
          id: crypto.randomUUID(),
          stamp: seedStamp,
          value: defaultValue as SimpleRawValue,
          transitions: resolveNewKeyTransitions({
            prevPoint: undefined,
            nextPoint: undefined,
            anchor: {
              stamp: seedStamp,
              value: defaultValue as SimpleRawValue,
            },
            defaults: resolveNewKeyTransitionPreferences(state),
          }),
        };
        track.points.push(seedPoint);
      }
    } else {
      // We need to insert a new point somewhere in the track.
      // TODO: To do this, we need to use a splitting algorithm to compute a new set
      // of points for the track that maintains the overall shape of the track.
      // However, for now we will just insert a point at the specified or default value,
      // using the default easing method.
    }
    const newPoint: SimpleKeypoint = {
      id: keypoint.id ?? crypto.randomUUID(),
      stamp,
      value: state.animatables[track.animatableId]?.default as SimpleRawValue,
    };

    if (typeof keypoint.value === "function") {
      // The track's current value there, as the module plays it.
      const curve = trackCurve(track, state.trackEvaluator);
      const currentValue =
        (curve?.(stamp) as SimpleRawValue | undefined) ??
        (state.animatables[track.animatableId]?.default as SimpleRawValue | undefined);
      if (currentValue !== undefined) {
        newPoint.value = keypoint.value(currentValue);
      }
    } else if (keypoint.value !== undefined) {
      newPoint.value = keypoint.value;
    }

    // Honor caller-provided transitions when present, otherwise fall back to
    // the user's configured new-key defaults computed against the current
    // neighborhood. Without this, slider-driven keypoint creation
    // (setValueAction) and hex-strip "add key" (updateKeypoints) would
    // silently skip the user's transition preference and render as cubic.
    if (keypoint.transitions) {
      newPoint.transitions = keypoint.transitions;
    } else {
      const sortedPoints = track.points.slice().sort((a, b) => a.stamp - b.stamp);
      const { prevPoint, nextPoint } = findInsertionNeighbors(sortedPoints, newPoint.stamp);
      newPoint.transitions = resolveNewKeyTransitions({
        prevPoint,
        nextPoint,
        anchor: { stamp: newPoint.stamp, value: newPoint.value },
        defaults: resolveNewKeyTransitionPreferences(state),
      });
    }

    const index = points.findIndex((point) => point.stamp > newPoint.stamp);
    if (index === -1) {
      points.push(newPoint);
    } else {
      points.splice(index, 0, newPoint);
    }
    state.tracks[trackId].points = points;
    return newPoint;
  }
}

function getUpdatedPoint(
  existingPoint: SimpleKeypoint,
  update: Partial<SimpleKeypoint> | KeypointDelta<SimpleRawValue>,
): SimpleKeypoint {
  let stamp = existingPoint.stamp;
  let value = existingPoint.value;
  if (update.stamp !== undefined && typeof update.stamp !== "function") {
    stamp = update.stamp;
  } else if (update.stamp !== undefined && typeof update.stamp === "function") {
    stamp = update.stamp(existingPoint.stamp);
  }
  if (update.value !== undefined && typeof update.value !== "function") {
    value = update.value;
  } else if (update.value !== undefined && typeof update.value === "function") {
    value = update.value(existingPoint.value);
  }
  const cleanUpdate: Partial<SimpleKeypoint> = { ...update, id: existingPoint.id, stamp, value };
  const updatedPoint: SimpleKeypoint = { ...existingPoint, ...cleanUpdate };
  return updatedPoint;
}
