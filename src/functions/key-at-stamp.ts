import { closestFrame } from "@semio/utils";
import type { AnimationData } from "../store-types";
import { computeWorldStamp, worldStampOf } from "./compute-instance-time";

/**
 * How near a key must be to a time to count as the key at that time, in ms.
 *
 * Every path that asks "is there a key at the playhead?" uses this: the key
 * buttons, adding and removing keys, the value slider, pasting, and a host
 * writing a value at the playhead. They must agree, or one path finds the key
 * another misses and keys a second one beside it.
 *
 * It is wide enough to absorb floating-point noise in a time worked out from a
 * frame number, an instance's offset or timescale, or a save round trip in
 * whole nanoseconds. It is far narrower than a frame, because a key is placed
 * at the playhead's exact time and the playhead may rest between frames on
 * purpose: a key a few ms from another is a different key.
 *
 * It is a distance in world time, the playhead's time. A key's own time is in
 * its instance's local time, which a timescale stretches; measured there, the
 * same key would be at the playhead for one path and not for another. Only a
 * write that names no instance (`updateKeypoint`) measures in the track's own
 * time, which is world time for an instance at timescale 1.
 */
export const KEY_STAMP_TOLERANCE_MS = 0.1;

/** Whether two times, in the same time, are one key's time. */
export function isSameKeyStamp(a: number, b: number): boolean {
  return Math.abs(a - b) <= KEY_STAMP_TOLERANCE_MS;
}

/**
 * The point at `worldStamp`: the nearest one within the tolerance, if any.
 * `toWorld` takes a point's stamp to world time; without it the points'
 * stamps are taken to be in the same time as `worldStamp`.
 */
export function findKeyAtStamp<T extends { stamp: number }>(
  points: readonly T[],
  worldStamp: number,
  toWorld: (stamp: number) => number = (stamp) => stamp,
): T | undefined {
  let best: T | undefined;
  let bestDistance = Infinity;
  for (const point of points) {
    const distance = Math.abs(toWorld(point.stamp) - worldStamp);
    if (distance <= KEY_STAMP_TOLERANCE_MS && distance < bestDistance) {
      best = point;
      bestDistance = distance;
    }
  }
  return best;
}

/** Every point within the tolerance of `worldStamp`, as `findKeyAtStamp` measures. */
export function keysNearStamp<T extends { stamp: number }>(
  points: readonly T[],
  worldStamp: number,
  toWorld: (stamp: number) => number = (stamp) => stamp,
): T[] {
  return points.filter((point) => isSameKeyStamp(toWorld(point.stamp), worldStamp));
}

/** A function taking an instance's local stamps to world time. */
export function localToWorld(timing: {
  timescale: number;
  offset: number;
}): (stamp: number) => number {
  return (stamp) => computeWorldStamp(stamp, timing.timescale, timing.offset);
}

/**
 * How near the pointer must be to a key, in pixels, for the playhead to snap
 * to the key rather than to the nearest frame. In pixels so it feels the same
 * at every zoom.
 */
export const KEY_SNAP_RADIUS_PX = 6;

/** Every key's time across the timeline's rows, in world time. */
export function keyWorldStamps(state: Pick<AnimationData, "derivedSnapshot">): number[] {
  const stamps: number[] = [];
  for (const row of Object.values(state.derivedSnapshot?.rows ?? {})) {
    const computed = row?.computed;
    if (!computed) continue;
    for (const frame of computed.virtualFrames) {
      stamps.push(computed.time ? worldStampOf(computed.time, frame.stamp) : frame.stamp);
    }
  }
  return stamps;
}

/**
 * Where a playhead gesture at `position` puts the playhead, in world time.
 *
 * - `precise` (Alt held): exactly at `position`.
 * - Within `KEY_SNAP_RADIUS_PX` of a key: at that key's exact time, the
 *   nearest key winning. A key may sit between frames, and a playhead placed
 *   on the frame beside it would key a second pose there instead of editing
 *   it.
 * - Otherwise: the nearest frame.
 */
export function snapPlayheadStamp(
  position: number,
  options: {
    framerate: number;
    /** World ms per screen pixel at the canvas's current zoom. */
    msPerPixel: number;
    keyStamps: readonly number[];
    precise?: boolean;
  },
): number {
  if (options.precise) return position;
  const radius = KEY_SNAP_RADIUS_PX * options.msPerPixel;
  let nearest: number | undefined;
  for (const stamp of options.keyStamps) {
    const distance = Math.abs(stamp - position);
    if (distance <= radius && (nearest === undefined || distance < Math.abs(nearest - position))) {
      nearest = stamp;
    }
  }
  if (nearest !== undefined) return nearest;
  return options.framerate > 0 ? closestFrame(position, options.framerate) : position;
}
