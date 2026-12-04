import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMotionValueEvent } from "motion/react";
import { useMotionCanvas } from "../components/canvas-sheet/shared/motion-canvas-context";
import { nextRowKeyWindow, type RowKeyWindow } from "../functions/row-key-window";

/**
 * The window a row's keys are drawn through ({@link nextRowKeyWindow}), kept
 * current as the view pans and zooms. `positions` are the keys' world x in
 * stamp order; `undefined` (keys out of stamp order) draws every key one by
 * one.
 *
 * New keys take their window in the render that brings them, so a window's
 * indices never address a list they were not computed for. A pan or zoom
 * moves the window in a transition: mounting the keys it gains is the costly
 * part, and as a transition React builds them between frames while the view
 * keeps moving, drawing the keys already there until they are ready.
 *
 * While `frozen` (a drag) the window holds, and the caller keeps the dragged
 * key drawn whatever its index becomes (`framesInWindow`); keys a pan or zoom
 * brings into view mid-drag are drawn once it ends.
 */
export function useRowKeyWindow(
  positions: ArrayLike<number> | undefined,
  count: number,
  frozen: boolean,
): RowKeyWindow {
  const { frustum, invariantScaleX } = useMotionCanvas();

  const compute = useCallback(
    (previous: RowKeyWindow | undefined): RowKeyWindow => {
      if (!positions) {
        return previous && !previous.dense && previous.from === 0 && previous.to === count
          ? previous
          : { dense: false, from: 0, to: count };
      }
      return nextRowKeyWindow(previous, positions, {
        left: frustum.left.get(),
        right: frustum.right.get(),
        worldPerPixel: invariantScaleX.get(),
      });
    },
    [positions, count, frustum.left, frustum.right, invariantScaleX],
  );

  // The window, and the keys it was computed for.
  const [held, setHeld] = useState(() => ({ window: compute(undefined), compute }));
  let window = held.window;
  if (held.compute !== compute && !frozen) {
    // New keys: their window, adopted in this render.
    window = compute(held.window);
    setHeld({ window, compute });
  }

  // The window most recently asked for, which a transition may not have drawn yet.
  const latest = useRef(window);
  useLayoutEffect(() => {
    latest.current = window;
  }, [window]);
  const frozenRef = useRef(frozen);
  frozenRef.current = frozen;

  const update = useCallback(() => {
    if (frozenRef.current) return;
    const next = compute(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    startTransition(() => setHeld({ window: next, compute }));
  }, [compute]);

  // A drag that has ended.
  useEffect(update, [update, frozen]);
  useMotionValueEvent(frustum.left, "change", update);
  useMotionValueEvent(frustum.right, "change", update);
  useMotionValueEvent(invariantScaleX, "change", update);

  return window;
}
