import type { AnimationApi, AnimationStoreGetter, AnimationStoreSetter } from "../store-types";
import { runLockOf } from "../player/player-store";

/**
 * Ends a drag without its change when the player's run becomes locked
 * (`runLockOf`).
 *
 * The pointer's release cannot be relied on for it: a control that is off while
 * the player runs hears no release, so the drag would show its preview through
 * the run, and a release after Pause would commit it.
 */
export function endDragOnLock(
  _api: AnimationApi,
  _set: AnimationStoreSetter,
  get: AnimationStoreGetter,
): () => void {
  return get().playerStore.subscribe(runLockOf, (runLock) => {
    if (runLock !== undefined && get().dragState) get().cancelValueDrag();
  });
}
