import { memo, useMemo } from "react";
import { Line } from "@react-three/drei";
import { useAnimationStore } from "../../hooks";
import { TrackRender, type LayerBand, type VerticalAxisRange } from "../../types";
import type { AnimationData } from "../../store-types";
import { ROW_DEPTH_EPSILON } from "../../constants";
import { computeRenderScale } from "./utils/render-scale";
import { getLayerZ } from "./utils/layers";

export interface MetaCurveLineProps {
  trackId: string;
  /** The row's local-to-world time mapping: the instance's offset and timescale. */
  xTransform: (stamp: number) => number;
  height: number;
  verticalBounds: { min: number; max: number };
  verticalAxisRange?: VerticalAxisRange;
  color: string;
  layer: LayerBand;
}

/**
 * Draws the host's meta curve for one track (`metaCurves[trackId]`) over the
 * track's spline row: its times through the row's instance transform, its
 * values on the row's value axis, as the track's own curve is drawn. Draws
 * nothing for a track with no meta curve or fewer than two points.
 */
export const MetaCurveLine = memo(function MetaCurveLine({
  trackId,
  xTransform,
  height,
  verticalBounds,
  verticalAxisRange,
  color,
  layer,
}: MetaCurveLineProps) {
  const curve = useAnimationStore((state: AnimationData) => state.metaCurves?.[trackId]);
  const z = getLayerZ(layer) - ROW_DEPTH_EPSILON * 0.1;

  const points = useMemo(() => {
    if (!curve || curve.timesMs.length < 2) return undefined;
    const { renderScaleY } = computeRenderScale({
      trackRender: TrackRender.Spline,
      height,
      verticalBounds,
      verticalAxisRange,
    });
    return Array.from(
      curve.timesMs,
      (timeMs, i): [number, number, number] => [
        xTransform(timeMs),
        renderScaleY(curve.values[i]),
        z,
      ],
    );
  }, [curve, xTransform, height, verticalBounds, verticalAxisRange, z]);

  if (!points) return null;
  return (
    <Line
      points={points}
      color={color}
      lineWidth={1.5}
      opacity={0.55}
      transparent
      depthWrite={false}
      depthTest
    />
  );
});
