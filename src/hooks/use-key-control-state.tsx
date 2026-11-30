import { useCallback, useContext, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { uniq } from "lodash";
import {
  SAME_STAMP_MS,
  computeLocalStamp,
  computeNextTime,
  computePreviousTime,
  computeWorldStamp,
} from "../functions";
import { type AnimationActions, type AnimationData } from "../store-types";
import { buildTrackKey } from "../utils/track-key";
import { SemanticTime, SourceRow, InstancedFrameInfo, LayerBand } from "../types";
import { AnimationContext } from "../context";
import { currentDerivedSnapshot } from "../subscriptions/init-derived-orchestrator";
import type { ComputedRowData } from "../types";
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
}

/** The keys a row holds at one local stamp, and which of its tracks lack one. */
export interface KeysAtStamp {
  keyState: "none" | "partial" | "full";
  /**
   * Whether the row's values here are computed from another level of control
   * rather than keyed by the row itself, so its glyph is the follower circle
   * rather than the hexagon.
   *
   * At a key: every key the row holds at the stamp is a follower (`mapped`).
   * One leader key among them makes it the hexagon, as a key of the row's
   * own. Followers still count as keys for `keyState`, so `partial` means
   * only that some of the row's tracks hold no key here at all.
   *
   * Between keys, or before the first or after the last: every key the row
   * holds at the nearest keyed stamp on each side that has one is a follower.
   * Those are the keys the row's value here is judged from, so a leader key
   * on either side makes it the hexagon.
   */
  follows: boolean;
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

/** The one instance every entry of a row plays, if there is exactly one. */
function uniqueInstanceOf(data: SourceRow["data"]): InstanceRef | undefined {
  const refs = uniq(
    data
      .filter((entry) => entry.instanceId)
      // A namespace id may be empty, and still names a namespace.
      .map((entry) => JSON.stringify([entry.namespaceId ?? "", entry.instanceId])),
  );
  if (refs.length !== 1) return undefined;
  const [namespaceId, instanceId] = JSON.parse(refs[0]) as [string, string];
  return { namespaceId, instanceId };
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

/** The keys `computed` holds at `localStamp`, among `targetEntries`. */
export function keysAtStamp(
  computed: ComputedRowData | undefined,
  localStamp: number,
  targetEntries: SourceRow["data"],
): KeysAtStamp {
  const currentFrame = frameAt(computed?.virtualFrames ?? [], localStamp);
  const targetKeys = new Set(targetEntries.map(entryKey));
  const targetPoints =
    currentFrame && targetKeys.size > 0
      ? currentFrame.points.filter((point) => targetKeys.has(entryKey(point)))
      : [];
  const keyedKeys = new Set(targetPoints.map(entryKey));
  const missingEntries =
    !currentFrame || keyedKeys.size === 0
      ? targetEntries.slice()
      : targetEntries.filter((datum) => !keyedKeys.has(entryKey(datum)));
  const keyState =
    !currentFrame || keyedKeys.size === 0
      ? "none"
      : missingEntries.length === 0
        ? "full"
        : "partial";
  const follows =
    targetPoints.length > 0
      ? targetPoints.every((point) => point.mapped)
      : neighboursFollow(computed?.virtualFrames ?? [], localStamp, targetKeys);
  return { keyState, follows, currentFrame, targetPoints, missingEntries };
}

/** The frame at `localStamp`, within `SAME_STAMP_MS`; the nearest when several are. */
function frameAt(
  frames: readonly InstancedFrameInfo[],
  localStamp: number,
): InstancedFrameInfo | undefined {
  let best: InstancedFrameInfo | undefined;
  for (const frame of frames) {
    const off = Math.abs(frame.stamp - localStamp);
    if (off <= SAME_STAMP_MS && (!best || off < Math.abs(best.stamp - localStamp))) best = frame;
  }
  return best;
}

/**
 * Whether the row's keys at the nearest keyed stamp before `localStamp` and
 * after it, each where one exists, are all followers. False when the row
 * holds no keys at all.
 */
function neighboursFollow(
  frames: readonly InstancedFrameInfo[],
  localStamp: number,
  targetKeys: ReadonlySet<string>,
): boolean {
  let before: InstancedFrameInfo["points"] | undefined;
  let beforeStamp = -Infinity;
  let after: InstancedFrameInfo["points"] | undefined;
  let afterStamp = Infinity;
  for (const frame of frames) {
    const points = frame.points.filter((point) => targetKeys.has(entryKey(point)));
    if (points.length === 0) continue;
    if (frame.stamp < localStamp - SAME_STAMP_MS && frame.stamp > beforeStamp) {
      before = points;
      beforeStamp = frame.stamp;
    } else if (frame.stamp > localStamp + SAME_STAMP_MS && frame.stamp < afterStamp) {
      after = points;
      afterStamp = frame.stamp;
    }
  }
  const sides = [before, after].filter((side) => side !== undefined);
  return sides.length > 0 && sides.every((side) => side.every((point) => point.mapped));
}

export function useKeyControlState(source: SourceRow): KeyControlState {
  const computedData = useAnimationStore(
    useShallow((state: AnimationData) => state.derivedSnapshot?.rows?.[source.id]?.computed),
  );

  const bounds = usePlayer(useShallow((state) => state.player.bounds));
  const running = usePlayer(useShallow((state) => state.player.running));
  const playerStore = useAnimationStore((state) => state.playerStore);
  // Subscribing to `state.player.stamp` directly fires a React re-render
  // 40Hz during playback for every TrackControl/TimelineControl using this
  // hook — which then cascades into ControlRow + the radix menu plumbing
  // wrapped around each row. The stamp-derived outputs of this hook
  // (prev/next time, currentFrame, keyState) are gated on `!running`
  // anyway: prev/next return undefined during play, and currentFrame /
  // keyState are only meaningful when paused so the user can act on them.
  // Returning `null` from the selector while running keeps the hook (and
  // all its callers) stable per tick.
  const stamp = usePlayer(
    useShallow((state) => (state.player.running ? null : state.player.stamp)),
  );
  // Fall back to the *current* store stamp (read at render time, not
  // subscribed) rather than 0 — otherwise starting playback at e.g. stamp
  // 5000 would make `currentFrame`/`missingEntries`/`keyState` snap to the
  // state at time 0 until the user pauses. The render-time read still
  // doesn't trigger per-tick re-renders (selector still returns `null`
  // during play); it just gives a sensible last-known value.
  const stampSafe = stamp ?? playerStore.getState().player.stamp;

  const uniqueInstance = useMemo(() => uniqueInstanceOf(source.data), [source.data]);

  // The instance's time transform, from the store: the same one an event
  // handler reads when it acts (`keyStateNow`), so what the strip shows and
  // what a click does agree, with or without a transform provider above.
  const instanceSettings = useAnimationStore(
    useShallow((state: AnimationData) =>
      uniqueInstance ? instanceIn(state.namespaces, uniqueInstance)?.settings : undefined,
    ),
  );
  const toLocal = useMemo(
    () =>
      instanceSettings
        ? (world: number) =>
            computeLocalStamp(world, instanceSettings.timescale, instanceSettings.offset)
        : undefined,
    [instanceSettings],
  );
  const toWorld = useMemo(
    () =>
      instanceSettings
        ? (local: number) =>
            computeWorldStamp(local, instanceSettings.timescale, instanceSettings.offset)
        : undefined,
    [instanceSettings],
  );

  const localStamp = useMemo(
    () => (typeof toLocal === "function" ? toLocal(stampSafe) : stampSafe),
    [stampSafe, toLocal],
  );
  const localBounds = useMemo<[number, number]>(() => {
    if (typeof toLocal !== "function") return bounds;
    const start = toLocal(bounds[0]);
    const end = toLocal(bounds[1]);
    return start <= end ? [start, end] : [end, start];
  }, [bounds, toLocal]);

  const prevTime = useMemo(() => {
    if (running || computedData === undefined) return undefined;
    const localPrev = computePreviousTime(
      computedData.virtualFrames,
      localStamp,
      localBounds,
      true,
    );
    if (localPrev === undefined) return undefined;
    return typeof toWorld === "function" ? toWorld(localPrev) : localPrev;
  }, [computedData, localBounds, localStamp, running, toWorld]);

  const nextTime = useMemo(() => {
    if (running || computedData === undefined) return undefined;
    const localNext = computeNextTime(computedData.virtualFrames, localStamp, localBounds, true);
    if (localNext === undefined) return undefined;
    return typeof toWorld === "function" ? toWorld(localNext) : localNext;
  }, [computedData, localBounds, localStamp, running, toWorld]);

  const prevEnabled = prevTime !== undefined;
  const nextEnabled = nextTime !== undefined;
  const dashed = !prevEnabled || !nextEnabled;

  const targetEntries = useMemo(() => keyTargets(source.data), [source.data]);
  const { keyState, follows, currentFrame, targetPoints, missingEntries } = useMemo(
    () => keysAtStamp(computedData, localStamp, targetEntries),
    [computedData, localStamp, targetEntries],
  );

  const store = useContext(AnimationContext);
  // Everything from the state at the call: the row, its instance's time
  // transform and its derived frames can all have changed since the render.
  const keyStateNow = useCallback((): KeysNow => {
    if (!store) {
      return {
        ...keysAtStamp(undefined, 0, targetEntries),
        entries: source.data,
        playheadIn: () => 0,
      };
    }
    const state = store.getState();
    // A row that no longer exists has nothing to act on: its rendered
    // entries may name tracks or instances that are gone.
    const row = state.instancedTrackSources[source.id] ?? { ...source, data: [] };
    const stampNow = state.playerStore.getState().player.stamp;
    const playheadIn = (entry: InstanceRef) => {
      const instance = instanceIn(state.namespaces, entry);
      return instance
        ? computeLocalStamp(stampNow, instance.settings.timescale, instance.settings.offset)
        : stampNow;
    };
    const instance = uniqueInstanceOf(row.data);
    const localNow = instance ? playheadIn(instance) : stampNow;
    const computedNow = currentDerivedSnapshot(state)?.rows?.[source.id]?.computed;
    const keys = keysAtStamp(computedNow, localNow, keyTargets(row.data));
    const settings = instance ? instanceIn(state.namespaces, instance)?.settings : undefined;
    const keyedStamp =
      keys.currentFrame === undefined
        ? undefined
        : settings
          ? computeWorldStamp(keys.currentFrame.stamp, settings.timescale, settings.offset)
          : keys.currentFrame.stamp;
    return { ...keys, entries: row.data, playheadIn, keyedStamp };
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
