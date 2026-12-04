import { useCallback, useContext, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { uniq } from "lodash";
import {
  SAME_STAMP_MS,
  adjacentKeyTime,
  computeLocalStamp,
  keysNearStamp,
  rowStampOf,
  worldStampOf,
} from "../functions";
import { type AnimationActions, type AnimationData } from "../store-types";
import { buildTrackKey } from "../utils/track-key";
import { SemanticTime, SourceRow, InstancedFrameInfo, LayerBand } from "../types";
import { AnimationContext } from "../context";
import { currentDerivedSnapshot } from "../subscriptions/init-derived-orchestrator";
import type { ComputedRowData } from "../types";
import { followerKeyAt, hostCurveFor, inSpans, useHostCurve, type HostCurve } from "../host-curves";
import { useAnimationStore } from "./use-animation-store";
import { usePlayer } from "./use-player";

export interface KeyControlState {
  prevEnabled: boolean;
  nextEnabled: boolean;
  prevTime?: number;
  nextTime?: number;
  dashed: boolean;
  keyState: "none" | "partial" | "full";
  /** Whether the row's glyph is the follower circle; see `KeysAtStamp.follows`. */
  follows: boolean;
  currentFrame?: InstancedFrameInfo;
  targetEntries: SourceRow["data"];
  missingEntries: SourceRow["data"];
  targetPoints: InstancedFrameInfo["points"];
  onPrev: () => void;
  onNext: () => void;
  onPrevPreviewEnter: () => void;
  onPrevPreviewLeave: () => void;
  onNextPreviewEnter: () => void;
  onNextPreviewLeave: () => void;
  trackIds: string[];
  /**
   * The keys at the playhead as the store's state has them now, for an
   * event handler to act on. The fields above show the published snapshot,
   * which can trail the state (see `currentDerivedSnapshot`); a handler that
   * removes or adds keys from them could act on keys that have since moved.
   */
  keyStateNow: () => KeysNow;
}

/** The keys at the playhead now, with what an edit there needs from the state. */
export interface KeysNow extends KeysAtStamp {
  /** The row's tracks as the state has them. */
  entries: SourceRow["data"];
  /** The playhead in a track's instance's local time, by its time transform now. */
  playheadIn: (entry: InstanceRef) => number;
  /**
   * The world stamp of the keys the row holds at the playhead, when it holds
   * any: where keys added beside them belong. It can differ from the playhead
   * by up to `SAME_STAMP_MS`.
   */
  keyedStamp?: number;
  /** Where a key added for a track goes, in its instance's local time: `keyedStamp`, else the playhead. */
  addStampIn: (entry: InstanceRef) => number;
}

/** The keys a row holds at one local stamp, and which of its tracks lack one. */
export interface KeysAtStamp {
  keyState: "none" | "partial" | "full";
  /**
   * Whether the row's values here follow another level of control rather
   * than its own keys, so its glyph is the follower circle rather than the
   * hexagon. The host says where (`HostCurve.follows`); a row the host says
   * nothing of never follows.
   */
  follows: boolean;
  /**
   * Whether the host has a follower key for the row here
   * (`HostCurve.followerKeys`). It is no key the row holds, but the key
   * button shows it as a full key: the filled circle.
   */
  followerKey: boolean;
  currentFrame?: InstancedFrameInfo;
  targetPoints: InstancedFrameInfo["points"];
  missingEntries: SourceRow["data"];
}

/** Where an animation instance is: its namespace and its id within it. */
export interface InstanceRef {
  namespaceId: string;
  instanceId: string;
}

/**
 * An animation instance by its namespace and id: the instance a row's
 * entries play. Instance ids are unique only within a namespace, so the
 * namespace is part of finding one.
 */
function instanceIn(
  namespaces: AnimationData["namespaces"],
  { namespaceId, instanceId }: InstanceRef,
) {
  return namespaces[namespaceId]?.animationInstances[instanceId];
}

/** The tracks a row's key controls act on: its foreground tracks, or all of them. */
function keyTargets(data: SourceRow["data"]): SourceRow["data"] {
  if (data.length === 0) return [];
  const foreground = data.filter(
    (datum) =>
      datum.layerBand === LayerBand.ForegroundSelected ||
      datum.layerBand === LayerBand.ForegroundUnselected ||
      datum.layerBand === LayerBand.ForegroundLocked,
  );
  return foreground.length > 0 ? foreground : data;
}

const entryKey = (entry: { namespaceId?: string; instanceId?: string; trackId: string }) =>
  buildTrackKey(entry.namespaceId ?? "", entry.instanceId ?? "", entry.trackId);

/**
 * The keys `computed` holds at `localStamp`, among `targetEntries`, and what
 * the host says of the row there.
 */
export function keysAtStamp(
  computed: ComputedRowData | undefined,
  localStamp: number,
  targetEntries: SourceRow["data"],
  host?: HostCurve,
): KeysAtStamp {
  const frames = computed?.virtualFrames ?? [];
  const toWorld = (stamp: number) => worldStampOf(computed?.time, stamp);
  const worldStamp = toWorld(localStamp);
  return keysInFrame(
    frameAt(frames, worldStamp, toWorld),
    keysNearStamp(frames, worldStamp, toWorld),
    targetEntries,
    inSpans(host?.follows, localStamp, SAME_STAMP_MS),
    followerKeyAt(host?.followerKeys, localStamp, SAME_STAMP_MS),
  );
}

/**
 * The keys at the playhead: those of `nearFrames`, every frame within
 * `SAME_STAMP_MS` of it, since a row groups its keys into frames by exact
 * stamp and each track's own lookup counts a key within the tolerance as
 * there. The frames are measured from the playhead, not from the nearest
 * frame, so no key outside the tolerance counts; and in world time, as every
 * other key-at-playhead lookup measures.
 */
function keysInFrame(
  currentFrame: InstancedFrameInfo | undefined,
  nearFrames: readonly InstancedFrameInfo[],
  targetEntries: SourceRow["data"],
  follows: boolean,
  followerKey: boolean,
): KeysAtStamp {
  const targetKeys = new Set(targetEntries.map(entryKey));
  const targetPoints =
    currentFrame && targetKeys.size > 0
      ? nearFrames.flatMap((frame) =>
          frame.points.filter((point) => targetKeys.has(entryKey(point))),
        )
      : [];
  const keyedKeys = new Set(targetPoints.map(entryKey));
  const missingEntries =
    !currentFrame || keyedKeys.size === 0
      ? targetEntries.slice()
      : targetEntries.filter((datum) => !keyedKeys.has(entryKey(datum)));
  const keyState =
    !currentFrame || keyedKeys.size === 0
      ? followerKey
        ? "full"
        : "none"
      : missingEntries.length === 0
        ? "full"
        : "partial";
  return { keyState, follows, followerKey, currentFrame, targetPoints, missingEntries };
}

/**
 * The frame at `worldStamp`, within `SAME_STAMP_MS` in world time; the nearest
 * when several are. `toWorld` takes a frame's row stamp to world time.
 */
function frameAt(
  frames: readonly InstancedFrameInfo[],
  worldStamp: number,
  toWorld: (stamp: number) => number,
): InstancedFrameInfo | undefined {
  let best: InstancedFrameInfo | undefined;
  let bestOff = Infinity;
  for (const frame of frames) {
    const off = Math.abs(toWorld(frame.stamp) - worldStamp);
    if (off <= SAME_STAMP_MS && off < bestOff) {
      best = frame;
      bestOff = off;
    }
  }
  return best;
}

export function useKeyControlState(source: SourceRow): KeyControlState {
  const computedData = useAnimationStore(
    useShallow((state: AnimationData) => state.derivedSnapshot?.rows?.[source.id]?.computed),
  );

  const playerStore = useAnimationStore((state) => state.playerStore);
  const host = useHostCurve(source.id);
  // Subscribe to what the controls display, rather than the raw clock. Between
  // keys, scrubbing leaves the frame, follower state and navigation unchanged.
  // Their scalar values / frame identity keep every unaffected strip stable.
  const positionAt = useCallback(
    (stamp: number, bounds: [number, number], running: boolean) => {
      const local = rowStampOf(computedData?.time, stamp);
      const frames = computedData?.virtualFrames ?? [];
      const toWorld = (frameStamp: number) => worldStampOf(computedData?.time, frameStamp);
      return {
        prevTime:
          !running && computedData
            ? adjacentKeyTime(computedData, "previous", stamp, bounds, true)
            : undefined,
        nextTime:
          !running && computedData
            ? adjacentKeyTime(computedData, "next", stamp, bounds, true)
            : undefined,
        currentFrame: frameAt(frames, stamp, toWorld),
        // The frames within the tolerance of the playhead, as one string so
        // the strip re-renders only when they change, not on every tick.
        nearStamps: keysNearStamp(frames, stamp, toWorld)
          .map((frame) => frame.stamp)
          .join(","),
        follows: inSpans(host?.follows, local, SAME_STAMP_MS),
        followerKey: followerKeyAt(host?.followerKeys, local, SAME_STAMP_MS),
      };
    },
    [computedData, host],
  );
  const pausedPosition = usePlayer(
    useShallow((state) =>
      state.player.running ? null : positionAt(state.player.stamp, state.player.bounds, false),
    ),
  );
  // Disabled playback controls retain a sensible render-time state without
  // subscribing to running ticks. Event handlers below always read live time.
  const playerNow = playerStore.getState().player;
  const { prevTime, nextTime, currentFrame, nearStamps, follows, followerKey } =
    pausedPosition ?? positionAt(playerNow.stamp, playerNow.bounds, true);

  const prevEnabled = prevTime !== undefined;
  const nextEnabled = nextTime !== undefined;
  const dashed = !prevEnabled || !nextEnabled;

  const targetEntries = useMemo(() => keyTargets(source.data), [source.data]);
  const { keyState, targetPoints, missingEntries } = useMemo(() => {
    const near = new Set(nearStamps ? nearStamps.split(",").map(Number) : []);
    return keysInFrame(
      currentFrame,
      (computedData?.virtualFrames ?? []).filter((frame) => near.has(frame.stamp)),
      targetEntries,
      follows,
      followerKey,
    );
  }, [currentFrame, nearStamps, computedData, targetEntries, follows, followerKey]);

  const store = useContext(AnimationContext);
  // Everything from the state at the call: the row, its instance's time
  // transform and its derived frames can all have changed since the render.
  const keyStateNow = useCallback((): KeysNow => {
    if (!store) {
      return {
        ...keysAtStamp(undefined, 0, targetEntries),
        entries: source.data,
        playheadIn: () => 0,
        addStampIn: () => 0,
      };
    }
    const state = store.getState();
    // A row that no longer exists has nothing to act on: its rendered
    // entries may name tracks or instances that are gone.
    const row = state.instancedTrackSources[source.id] ?? { ...source, data: [] };
    const stampNow = state.playerStore.getState().player.stamp;
    const localIn = (entry: InstanceRef, worldStamp: number) => {
      const instance = instanceIn(state.namespaces, entry);
      return instance
        ? computeLocalStamp(worldStamp, instance.settings.timescale, instance.settings.offset)
        : worldStamp;
    };
    const computedNow = currentDerivedSnapshot(state)?.rows?.[source.id]?.computed;
    const localNow = rowStampOf(computedNow?.time, stampNow);
    const keys = keysAtStamp(computedNow, localNow, keyTargets(row.data), hostCurveFor(source.id));
    const keyedStamp =
      keys.currentFrame === undefined
        ? undefined
        : worldStampOf(computedNow?.time, keys.currentFrame.stamp);
    return {
      ...keys,
      entries: row.data,
      playheadIn: (entry) => localIn(entry, stampNow),
      keyedStamp,
      addStampIn: (entry) => localIn(entry, keyedStamp ?? stampNow),
    };
  }, [source, store, targetEntries]);

  const [backFn, forwardFn, addPreview, removePreview] = useAnimationStore(
    useShallow((state: AnimationData & AnimationActions) => [
      state.skipToPrevKeyframe,
      state.skipToNextKeyframe,
      state.addPreview,
      state.removePreview,
    ]),
  );

  const onPrev = useCallback(() => {
    if (!prevEnabled) return;
    backFn(source, true);
  }, [backFn, prevEnabled, source]);

  const onNext = useCallback(() => {
    if (!nextEnabled) return;
    forwardFn(source, true);
  }, [forwardFn, nextEnabled, source]);

  const onPrevPreviewEnter = useCallback(() => {
    addPreview({
      stamp: prevTime ?? 0,
      semanticTime: SemanticTime.Backward,
    });
  }, [addPreview, prevTime]);

  const onPrevPreviewLeave = useCallback(() => {
    removePreview((p) => p.semanticTime === SemanticTime.Backward);
  }, [removePreview]);

  const onNextPreviewEnter = useCallback(() => {
    addPreview({
      stamp: nextTime ?? 0,
      semanticTime: SemanticTime.Forward,
    });
  }, [addPreview, nextTime]);

  const onNextPreviewLeave = useCallback(() => {
    removePreview((p) => p.semanticTime === SemanticTime.Forward);
  }, [removePreview]);

  const trackIds = useMemo(() => {
    return uniq(source.data.map((data) => data.trackId));
  }, [source.data]);

  return {
    prevEnabled,
    nextEnabled,
    prevTime,
    nextTime,
    dashed,
    keyState,
    follows,
    currentFrame,
    targetEntries,
    missingEntries,
    targetPoints,
    onPrev,
    onNext,
    onPrevPreviewEnter,
    onPrevPreviewLeave,
    onNextPreviewEnter,
    onNextPreviewLeave,
    trackIds,
    keyStateNow,
  };
}
