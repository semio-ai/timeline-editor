import { shallow } from "zustand/shallow";
import type {
  AnimationApi,
  AnimationData,
  AnimationStoreGetter,
  AnimationStoreSetter,
} from "../store-types";
import { runLockOf } from "../player/player-store";
import { computeWorldStamp } from "../functions";
import { resolveAnimationDuration } from "../functions/compute-animation-extent";

/**
 * Keeps the duration of the player and the store at the end of the longest
 * animation instance.
 *
 * While the player's run is locked (`runLockOf`) the duration stays as it is,
 * because it is the length the locked run plays: a change to the animations in
 * the meantime counts once the run ends.
 */
export function updateOverallDuration(
  api: AnimationApi,
  _set: AnimationStoreSetter,
  get: AnimationStoreGetter,
): () => void {
  const { playerStore } = get();
  const { updateDuration } = playerStore.getState();
  const locked = () => runLockOf(playerStore.getState()) !== undefined;
  let held = false;
  let stopped = false;
  const update = ({
    animations,
    namespaces,
    tracks,
  }: Pick<AnimationData, "animations" | "namespaces" | "tracks">) => {
    held = locked();
    if (held) return;
    const instances = Object.values(namespaces).flatMap((ns) =>
      Object.values(ns.animationInstances),
    );
    const durations = instances
      .map((instance) => {
        const animation = animations[instance.animationId];
        if (!animation) return undefined;
        const duration = resolveAnimationDuration(animation, tracks);
        const timescale = instance.settings.timescale ?? 1;
        const offset = instance.settings.offset ?? 0;
        // Convert animation's end time to world time
        const worldDuration = computeWorldStamp(duration, timescale, offset);
        return Number.isFinite(worldDuration) ? worldDuration : undefined;
      })
      .filter((value): value is number => typeof value === "number");

    const maxDuration = Math.max(
      // Require that the player duration is at least 1000ms
      1000,
      ...durations,
    );

    updateDuration(maxDuration);
    api.setState({ duration: maxDuration });
  };
  const stopWatchingAnimations = api.subscribe(
    (state: AnimationData) => ({
      animations: state.animations,
      namespaces: state.namespaces,
      tracks: state.tracks,
    }),
    update,
    { equalityFn: shallow, fireImmediately: true },
  );
  // After the write that ended the run, so that every listener of the player
  // hears that write before the duration this one sets.
  const stopWatchingRun = playerStore.subscribe(runLockOf, (runLock) => {
    if (runLock !== undefined || !held) return;
    queueMicrotask(() => {
      if (held && !stopped) update(api.getState());
    });
  });
  return () => {
    stopped = true;
    stopWatchingAnimations();
    stopWatchingRun();
  };
}
