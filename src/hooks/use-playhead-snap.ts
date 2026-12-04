import { useCallback, useContext } from "react";
import { useThree } from "@react-three/fiber";
import { isOrthographicCamera } from "@semio/utils";
import { AnimationContext } from "../context";
import { currentDerivedSnapshot } from "../subscriptions/init-derived-orchestrator";
import { keyWorldStamps, snapPlayheadStamp } from "../functions/key-at-stamp";

/**
 * Where a playhead gesture in this canvas puts the playhead: on a key within a
 * few pixels of the pointer, else on the nearest frame, or exactly at the
 * pointer when `precise` (Alt). Double-clicking to seek, its hover preview and
 * dragging the playhead all place it this way, so a key reached by any of them
 * is the key the value controls then edit.
 */
export function usePlayheadSnap(): (position: number, precise: boolean) => number {
  const store = useContext(AnimationContext);
  const { camera, size } = useThree();
  return useCallback(
    (position: number, precise: boolean) => {
      if (!store) return position;
      const state = store.getState();
      const msPerPixel =
        isOrthographicCamera(camera) && size.width > 0
          ? (camera.right - camera.left) / size.width
          : 0;
      return snapPlayheadStamp(position, {
        framerate: state.framerate,
        msPerPixel,
        keyStamps: keyWorldStamps({ derivedSnapshot: currentDerivedSnapshot(state) }),
        precise,
      });
    },
    [store, camera, size.width],
  );
}
