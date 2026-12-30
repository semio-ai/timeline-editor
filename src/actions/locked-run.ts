import type { AnimationActions, AnimationStoreGetter } from "../store-types";
import { runLockOf } from "../player/player-store";

/** The actions that change an animation, and do nothing else. */
const EDITS = [
  "createNewDefaultAnimation",
  "removeAnimation",
  "updateKeypoint",
  "updateKeypoints",
  "createKeypoint",
  "createKeypoints",
  "removeKeypoint",
  "removeKeypoints",
  "insertKeypointAtWorldStamp",
  "insertKeypointsAtWorldStamp",
  "updateSelectedKeyTransitions",
  "flattenSelectedKeyHandles",
  "createTrack",
  "updateTrack",
  "updateTrackGroupName",
  "removeTrack",
  "updateControlColor",
  "updateDuration",
  "updateAnimationDuration",
  "updateFramerate",
  "cutSelection",
  "pasteAtStamp",
  "deleteSelection",
  "startDrag",
  "startValueDrag",
  "startHandleDrag",
  "updateDrag",
  "updateValueDrag",
  "updateHandleDrag",
] as const satisfies readonly (keyof AnimationActions)[];

type Edits = Pick<
  AnimationActions,
  (typeof EDITS)[number] | "editSource" | "commitDrag" | "commitValueDrag"
>;

/**
 * The store's edits, doing nothing while the run of its player is locked
 * (`runLockOf`), whoever calls them: a control, a shortcut, a menu or the host.
 *
 * A drag the lock overtakes ends without its change, so the animation stays as it
 * was when the run began: `endDragOnLock` cancels it, and so does its commit where
 * the store's subscriptions are not running.
 *
 * What loads an animation (`addAnimation`, `setAnimations`, `setTracks`) is not
 * an edit and is not held. Nor are the marks a person puts on tracks: hiding,
 * muting and locking change no animation.
 */
export function editsHeldWhileLocked(
  actions: Edits & Pick<AnimationActions, "cancelDrag" | "cancelValueDrag">,
  get: AnimationStoreGetter,
): Edits {
  const locked = () => runLockOf(get().playerStore.getState()) !== undefined;
  const held = Object.fromEntries(
    EDITS.map((name) => {
      const edit = actions[name] as (...args: unknown[]) => unknown;
      return [name, (...args: unknown[]) => (locked() ? undefined : edit(...args))];
    }),
  ) as unknown as Pick<AnimationActions, (typeof EDITS)[number]>;
  return {
    ...held,
    editSource: (ref, patch) => (locked() ? false : actions.editSource(ref, patch)),
    commitDrag: () => (locked() ? actions.cancelDrag() : actions.commitDrag()),
    commitValueDrag: () => (locked() ? actions.cancelValueDrag() : actions.commitValueDrag()),
  };
}
