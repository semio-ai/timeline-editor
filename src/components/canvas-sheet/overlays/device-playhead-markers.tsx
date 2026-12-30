import { memo, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { useMotionValueEvent } from "motion/react";
import { useDevicePlayheads, useInvariantScaleX } from "../../../hooks";
import { useDevicePlayheadsStore } from "../../../player/device-playheads-store";
import { Z } from "../../../constants";

export interface DevicePlayheadMarkersProps {
  height?: number;
  width?: number;
}

const stampOf = (id: string) =>
  useDevicePlayheadsStore.getState().playheads.find((playhead) => playhead.id === id)?.stamp;

const DevicePlayheadMarker = memo(function DevicePlayheadMarker({
  id,
  color,
  height,
  width,
}: {
  id: string;
  color: string;
  height: number;
  width: number;
}) {
  const markerRef = useRef<THREE.Mesh>(null);
  const invalidate = useThree((state) => state.invalidate);
  const scaleX = useInvariantScaleX();

  useMotionValueEvent(scaleX, "change", (s) => {
    if (markerRef.current) {
      markerRef.current.scale.x = s;
    }
  });

  // The line moves without a render, which a stamp changing each frame would cost.
  useLayoutEffect(
    () =>
      useDevicePlayheadsStore.subscribe(
        () => stampOf(id),
        (stamp) => {
          if (markerRef.current && stamp !== undefined) {
            markerRef.current.position.x = stamp;
            invalidate();
          }
        },
        { fireImmediately: true },
      ),
    [id, invalidate],
  );

  return (
    <mesh
      ref={markerRef}
      scale={[scaleX.get(), 1, 1]}
      position={[stampOf(id) ?? 0, 0, Z.DevicePlayhead]}
      raycast={() => {}}
    >
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial toneMapped={false} color={color} />
    </mesh>
  );
});

/** A vertical line in each device's colour, at the device's time (`useDevicePlayheadsStore`). */
export const DevicePlayheadMarkers = memo(function DevicePlayheadMarkers({
  height = 36,
  width = 1.5,
}: DevicePlayheadMarkersProps) {
  return useDevicePlayheads().map(({ id, color }) => (
    <DevicePlayheadMarker key={id} id={id} color={color} height={height} width={width} />
  ));
});
