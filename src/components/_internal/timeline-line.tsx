import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ForwardedRef,
} from "react";
import { useThree } from "@react-three/fiber";
import type { LineProps } from "@react-three/drei";
import { Vector2, Vector3 } from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

type TimelineLineProps = Omit<LineProps, "segments" | "vertexColors">;

/** Geometry may change on every edit; its material belongs to the mounted line. */
export function useLineResources(points: TimelineLineProps["points"]) {
  const geometry = useMemo(() => {
    const next = new LineGeometry();
    next.setPositions(
      points.flatMap((point) => {
        if (typeof point === "number") return [point];
        if (point instanceof Vector3) return [point.x, point.y, point.z];
        if (point instanceof Vector2) return [point.x, point.y, 0];
        return [point[0], point[1], point[2] ?? 0];
      }),
    );
    return next;
  }, [points]);
  // eslint-disable-next-line react/hook-use-state -- Mounted GPU resources have no setter.
  const [material] = useState(() => new LineMaterial());
  // eslint-disable-next-line react/hook-use-state -- The line keeps its identity across geometry edits.
  const [line] = useState(() => new Line2(geometry, material));
  useLayoutEffect(() => {
    line.geometry = geometry;
    line.computeLineDistances();
  }, [line, geometry]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  return { line, geometry, material };
}

/**
 * The timeline uses connected, single-colour lines. Keep their material alive
 * across edits: disposing it with a replaced geometry releases shared shader
 * programs, forcing the renderer to link them again on its next draw.
 */
export function TimelineLineRender(
  { points, color = 0xffffff, linewidth, lineWidth, dashed, ...rest }: TimelineLineProps,
  ref: ForwardedRef<Line2>,
) {
  const { line, geometry, material } = useLineResources(points);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => invalidate(), [geometry, invalidate]);
  useLayoutEffect(() => {
    if (dashed) material.defines.USE_DASH = "";
    else delete material.defines.USE_DASH;
    material.needsUpdate = true;
  }, [dashed, material]);
  return (
    <primitive object={line} ref={ref} {...rest}>
      <primitive
        object={material}
        attach="material"
        color={color}
        resolution={[size.width, size.height]}
        linewidth={linewidth ?? lineWidth ?? 1}
        dashed={dashed}
        {...rest}
      />
    </primitive>
  );
}

export const TimelineLine = forwardRef<Line2, TimelineLineProps>(TimelineLineRender);
