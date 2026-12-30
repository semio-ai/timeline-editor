import { shallow } from "zustand/shallow";
import type { PlayerData } from "../player/player-store";
import { viewportMotion } from "../viewport-state";
import type { AnimationApi, AnimationStoreGetter, AnimationStoreSetter } from "../store-types";

/** The viewport snaps, rather than eases, to a target within this many ms. */
const SNAP_THRESHOLD_MS = 10;

/** Share of the remaining distance the viewport covers per tick while easing. */
const EASE_FACTOR = 0.4;

/**
 * The left edge the viewport should have to follow `stamp`, at its present width.
 *
 * The viewport heads toward centering the stamp, but stops once the playback
 * bound on that side is in view: past it there is nothing left to play, so
 * scrolling further would only move content the person can already see. With
 * both bounds in view it does not move at all.
 *
 * A stamp can start outside the bounds and play toward them, so the bounds are
 * widened to include it; otherwise holding at a bound could leave it off screen.
 */
function followTargetLeft(
  stamp: number,
  viewport: [number, number],
  bounds: [number, number],
): number {
  const [left, right] = viewport;
  const width = right - left;
  const centered = stamp - width / 2;
  if (centered < left) {
    const start = Math.min(bounds[0], stamp);
    return Math.max(centered, Math.min(left, start));
  }
  const end = Math.max(bounds[1], stamp);
  return Math.min(centered, Math.max(left, end - width));
}

/**
 * Follow-playhead policy. Subscribes to player stamp/running and, while
 * running, moves the viewport MotionValue toward `followTargetLeft`:
 *
 * - If the viewport was already where the previous stamp wanted it, or is
 *   within SNAP_THRESHOLD_MS of the new target, it goes straight there. This
 *   keeps the playhead steady during continuous playback, and makes a loop's
 *   wrap a single jump.
 * - Otherwise it eases there, which recovers smoothly from a manual pan.
 *
 * Also handles the duration-rescale heuristic from the old player store:
 * if the viewport's right edge sat exactly at the old duration, rescale
 * it to the new duration (used to keep "show full timeline" intact when
 * project length changes).
 */
export function viewportFollow(
  _api: AnimationApi,
  _set: AnimationStoreSetter,
  get: AnimationStoreGetter,
): () => void {
  const player = get().playerStore;
  let prevStamp = player.getState().player.stamp;
  let prevDuration = player.getState().player.duration;

  const unsubFollow = player.subscribe(
    (state: PlayerData) => ({
      stamp: state.player.stamp,
      running: state.player.running,
    }),
    ({ stamp, running }) => {
      const oldStamp = prevStamp;
      prevStamp = stamp;

      if (!running) return;

      const viewport = viewportMotion.get();
      const [left, right] = viewport;
      const { bounds } = player.getState().player;
      const target = followTargetLeft(stamp, viewport, bounds);
      // Every write notifies the cameras and the toolbar, so a held viewport
      // must not be written again.
      if (target === left) return;

      const wasOnTarget =
        Math.abs(followTargetLeft(oldStamp, viewport, bounds) - left) < SNAP_THRESHOLD_MS;
      const nearTarget = Math.abs(target - left) < SNAP_THRESHOLD_MS;
      const newLeft = wasOnTarget || nearTarget ? target : left + (target - left) * EASE_FACTOR;
      viewportMotion.set([newLeft, newLeft + (right - left)]);
    },
    { equalityFn: shallow },
  );

  const unsubDuration = player.subscribe(
    (state: PlayerData) => state.player.duration,
    (newDuration) => {
      const oldDuration = prevDuration;
      prevDuration = newDuration;
      if (oldDuration <= 0 || newDuration <= 0) return;
      const v = viewportMotion.get();
      if (Math.abs(v[1] - oldDuration) < 1) {
        // Pin the right edge to the new duration. Normally the left edge
        // is preserved (grow case extends the viewport rightward) — but
        // if the user had panned the left edge past the new duration
        // (e.g. panned to [6000, 8000] in an 8000ms animation, then
        // duration shrinks to 5000), preserving left gives [6000, 5000],
        // an INVERTED viewport (left > right). That sign-flip propagates
        // through `getDataViewportFromFrustum` into every drag in
        // `useDragGestures`, making the cart track in the opposite
        // direction of the cursor. In that case shift the left edge back
        // so width is preserved when possible.
        let newLeft = v[0];
        if (newLeft > newDuration) {
          const width = v[1] - v[0];
          newLeft = Math.max(0, newDuration - width);
        }
        viewportMotion.set([newLeft, newDuration]);
      }
    },
  );

  return () => {
    unsubFollow();
    unsubDuration();
  };
}
