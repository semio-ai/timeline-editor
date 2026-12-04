import { useContext, useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { useMotionValueEvent, type MotionValue } from "motion/react";
import { create } from "zustand";
import { CanvasFrameloop, useCanvasFrameloop } from "@semio/utils";
import { AnimationContext } from "../../../context";
import {
  splineCameraYMotion,
  trackScrollMotion,
  verticalFitCounterMotion,
  viewportMotion,
} from "../../../viewport-state";

/**
 * The timeline's canvases draw a frame only when something they show has
 * changed. Under `frameloop="demand"` R3F draws when a three.js object's React
 * props change and otherwise not at all, so every change made outside React —
 * a motion value written into a mesh, a camera moved from a subscription, a
 * spring stepped in `useFrame` — has to ask for the frame itself. The sources
 * that do so:
 *
 * - The viewport's shared motion values (pan, zoom, vertical scroll, spline
 *   camera, edge scroll) redraw every mounted timeline canvas, since all three
 *   cameras follow them.
 * - Any change to the animation store or its player redraws that sheet's
 *   canvases, so playback, scrubbing and the host's own writes draw however
 *   they reach the timeline.
 * - A motion value written into a three.js object inside a canvas goes
 *   through {@link useCanvasMotionValueEvent}, which redraws that canvas on
 *   each change, so springs, tweens and morphs draw until they settle.
 * - A `useFrame` that animates by itself calls `invalidate()` while it moves.
 * - A canvas whose WebGL context the browser restores after losing it redraws
 *   at once: the lost context took the last frame with it, and nothing else
 *   would ask for a new one until the next change.
 *
 * A `useFrame` that only follows the camera needs nothing: it runs in every
 * frame something else asked for.
 *
 * Only the timeline's own canvases are asked: R3F's global `invalidate()`
 * would also draw any other canvas the host has on the page.
 */

interface TimelineFrameloopSetting {
  /** The timeline's own render loop, or `undefined` to follow `@semio/utils`. */
  frameloop: CanvasFrameloop | undefined;
}

const useTimelineFrameloopSetting = create<TimelineFrameloopSetting>(() => ({
  frameloop: CanvasFrameloop.Demand,
}));

/**
 * Sets the render loop of the timeline's canvases alone, leaving any other
 * canvas on the page to `@semio/utils`' shared setting. `undefined` makes the
 * timeline follow that shared setting too.
 */
export function setTimelineFrameloop(frameloop: CanvasFrameloop | undefined): void {
  useTimelineFrameloopSetting.setState({ frameloop });
}

/** The render loop the timeline's canvases run: their own, else the shared one. */
export function useTimelineFrameloop(): CanvasFrameloop {
  const own = useTimelineFrameloopSetting((state) => state.frameloop);
  const shared = useCanvasFrameloop();
  return own ?? shared;
}

type Invalidate = () => void;

const mountedCanvases = new Set<Invalidate>();
let stopSharedValues: (() => void) | undefined;

/**
 * Asks every mounted timeline canvas for a frame. For a host that changes
 * what the timeline draws by some path the timeline cannot observe.
 */
export function requestTimelineRedraw(): void {
  for (const invalidate of mountedCanvases) invalidate();
}

function addCanvas(invalidate: Invalidate): () => void {
  mountedCanvases.add(invalidate);
  if (!stopSharedValues) {
    const stops = [
      viewportMotion,
      trackScrollMotion,
      splineCameraYMotion,
      verticalFitCounterMotion,
    ].map((value) => (value as MotionValue<unknown>).on("change", requestTimelineRedraw));
    stopSharedValues = () => stops.forEach((stop) => stop());
  }
  invalidate();
  return () => {
    mountedCanvases.delete(invalidate);
    if (mountedCanvases.size === 0 && stopSharedValues) {
      stopSharedValues();
      stopSharedValues = undefined;
    }
  };
}

/**
 * Redraws the canvas it is mounted in whenever the viewport, the animation
 * store or its player changes, or its WebGL context is restored. One per
 * timeline canvas.
 */
export function RedrawOnChange(): null {
  const invalidate = useThree((state) => state.invalidate);
  const canvas = useThree((state) => state.gl.domElement);
  const store = useContext(AnimationContext);

  useEffect(() => addCanvas(invalidate), [invalidate]);

  useEffect(() => {
    const redraw = () => invalidate();
    canvas.addEventListener("webglcontextrestored", redraw);
    return () => canvas.removeEventListener("webglcontextrestored", redraw);
  }, [canvas, invalidate]);

  useEffect(() => {
    if (!store) return;
    let stopPlayer = store.getState().playerStore.subscribe(() => invalidate());
    let playerStore = store.getState().playerStore;
    const stopStore = store.subscribe((state) => {
      invalidate();
      if (state.playerStore !== playerStore) {
        stopPlayer();
        playerStore = state.playerStore;
        stopPlayer = playerStore.subscribe(() => invalidate());
      }
    });
    return () => {
      stopStore();
      stopPlayer();
    };
  }, [store, invalidate]);

  return null;
}

/**
 * `useMotionValueEvent(value, "change", callback)` for a callback that writes
 * the value into a three.js object: the canvas it runs in draws a frame after
 * each change. Motion's own hook is barred inside the canvases for this reason.
 */
export function useCanvasMotionValueEvent<V>(
  value: MotionValue<V>,
  event: "change",
  callback: (latest: V) => void,
): void {
  const invalidate = useThree((state) => state.invalidate);
  useMotionValueEvent(value, event, (latest) => {
    callback(latest);
    invalidate();
  });
}
