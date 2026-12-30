import { memo, useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { useMotionValueEvent } from "motion/react";
import { isOrthographicCamera } from "@semio/utils";
import { calculatePaddedFrustum } from "../../viewport-utils";
import { getContentRange, viewportMotion } from "../../viewport-state";
import { useAnimationStore } from "../../hooks/use-animation-store";
import { useMotionCanvas } from "./shared/motion-canvas-context";

/**
 * Imperatively manages camera bounds for a per-canvas region in the split
 * canvas-sheet layout. Replaces the old `<Hud>` + `HudCamera` machinery —
 * each canvas owns its own camera; this component keeps it in sync with
 * the shared viewport state.
 *
 * - `mode="moving"`: X subscribes to `viewportMotion` (panned/zoomed window).
 *   Used by the top canvas (ruler + timeline).
 * - `mode="fixed"`: X is `getContentRange`, whatever the viewport. Used by the
 *   bottom canvas (minimap + bottom ruler). It keeps its range while a pointer
 *   is held on the canvas: dragging a bound outward widens the range, and
 *   rescaling under the drag would carry the handle away from the pointer.
 *
 * Y is pixel-locked: `camera.top = h/2`, `camera.bottom = -h/2`. The main
 * tracks canvas does NOT use this component — its Y is mode-aware (driven
 * by `splineCameraYMotion` / `trackScrollMotion` via TracksRenderer) and
 * its X is driven by `PanZoomControls` (which already subscribes to
 * `viewportMotion` and handles user gestures).
 */
export const CanvasCamera = memo(function CanvasCamera({
  mode,
}: {
  mode: "moving" | "fixed";
}) {
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const playerStore = useAnimationStore((state) => state.playerStore);
  const { size: motionSize } = useMotionCanvas();
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const fixedRangeRef = useRef(getContentRange(playerStore.getState().player));
  // The range holds while this is true. Both are kept outside the effect, which
  // React can replay while a pointer is held.
  const rangeHeldRef = useRef(false);
  const heldPointersRef = useRef(new Set<number>());

  useEffect(() => {
    if (!isOrthographicCamera(camera)) return;

    const updateCam = () => {
      const width = motionSize.width.get();
      const height = motionSize.height.get();
      if (width <= 0) return;
      let dataVp: [number, number];
      if (modeRef.current === "fixed") {
        dataVp = fixedRangeRef.current;
      } else {
        dataVp = viewportMotion.get();
      }
      const { left, right } = calculatePaddedFrustum(dataVp, width);
      camera.left = left;
      camera.right = right;
      if (height > 0) {
        camera.top = height / 2;
        camera.bottom = -height / 2;
      }
      camera.updateProjectionMatrix();
    };

    const updateFixedRange = () => {
      if (!rangeHeldRef.current) {
        fixedRangeRef.current = getContentRange(playerStore.getState().player);
      }
      updateCam();
    };
    let release: ReturnType<typeof setTimeout> | undefined;
    const holdRange = (event: PointerEvent) => {
      heldPointersRef.current.add(event.pointerId);
      clearTimeout(release);
      release = undefined;
      rangeHeldRef.current = true;
    };
    // The release is a drag's last move too, and the drag measures it with this
    // camera: rescaling before its handlers ran would move the bound again.
    // A pointer pressed elsewhere, such as a second finger, does not release it.
    const releaseRange = (event: PointerEvent) => {
      const held = heldPointersRef.current;
      if (!held.delete(event.pointerId) || held.size > 0) return;
      clearTimeout(release);
      release = setTimeout(() => {
        release = undefined;
        rangeHeldRef.current = false;
        updateFixedRange();
      });
    };

    updateFixedRange();

    const unsubViewport = viewportMotion.on("change", () => {
      if (modeRef.current === "moving") updateCam();
    });
    const unsubDuration = playerStore.subscribe((s) => s.player.duration, updateFixedRange);
    const unsubBounds = playerStore.subscribe((s) => s.player.bounds, updateFixedRange);
    // A drag can end outside the canvas, and the canvas's own handlers stop
    // propagation, so the release is caught on the window, in the capture phase.
    canvas.addEventListener("pointerdown", holdRange, true);
    window.addEventListener("pointerup", releaseRange, true);
    window.addEventListener("pointercancel", releaseRange, true);
    return () => {
      // A release still waiting is over: the next run of the effect catches up.
      if (release !== undefined) rangeHeldRef.current = false;
      clearTimeout(release);
      unsubViewport();
      unsubDuration();
      unsubBounds();
      canvas.removeEventListener("pointerdown", holdRange, true);
      window.removeEventListener("pointerup", releaseRange, true);
      window.removeEventListener("pointercancel", releaseRange, true);
    };
  }, [camera, canvas, motionSize, playerStore]);

  // Resize handlers — re-derive camera bounds when the canvas DOM element
  // changes size. Width drives X-frustum padding; height drives pixel-lock.
  useMotionValueEvent(motionSize.width, "change", (width) => {
    if (!isOrthographicCamera(camera) || width <= 0) return;
    const dataVp = modeRef.current === "fixed" ? fixedRangeRef.current : viewportMotion.get();
    const { left, right } = calculatePaddedFrustum(dataVp, width);
    camera.left = left;
    camera.right = right;
    camera.updateProjectionMatrix();
  });

  useMotionValueEvent(motionSize.height, "change", (height) => {
    if (!isOrthographicCamera(camera) || height <= 0) return;
    camera.top = height / 2;
    camera.bottom = -height / 2;
    camera.updateProjectionMatrix();
  });

  return null;
});
