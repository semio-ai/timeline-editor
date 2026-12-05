import { memo, useMemo } from "react";
import { TimelineLine as Line } from "../_internal/timeline-line";

import { useAnimationStore } from "../../hooks";
import { TrackRender, type LayerBand, type MetaCurve, type VerticalAxisRange } from "../../types";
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

/** A dashed curve's dash and gap, in the row's world units. */
const DASH = { dashSize: 6, gapSize: 4 };

/**
 * Draws the host's meta curves for one track (`metaCurves[trackId]`, one or
 * several) over the track's spline row: their times through the row's
 * instance transform, their values on the row's value axis, as the track's
 * own curve is drawn, a dashed one dashed. Draws nothing for a track with no
 * meta curve, and skips a curve of fewer than two points.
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
  const entry = useAnimationStore((state: AnimationData) => state.metaCurves?.[trackId]);
  const z = getLayerZ(layer) - ROW_DEPTH_EPSILON * 0.1;

  const lines = useMemo(() => {
    const curves: readonly MetaCurve[] =
      entry === undefined ? [] : "timesMs" in entry ? [entry] : entry;
    const { renderScaleY } = computeRenderScale({
      trackRender: TrackRender.Spline,
      height,
      verticalBounds,
      verticalAxisRange,
    });
    return curves
      .filter((curve) => curve.timesMs.length >= 2)
      .map((curve) => ({
        dashed: curve.dashed === true,
        points: Array.from(curve.timesMs, (timeMs, i): [number, number, number] => [
          xTransform(timeMs),
          renderScaleY(curve.values[i]),
          z,
        ]),
      }));
  }, [entry, xTransform, height, verticalBounds, verticalAxisRange, z]);

  if (lines.length === 0) return null;
  return (
    <>
      {lines.map(({ dashed, points }, index) => (
        <Line
          key={index}
          points={points}
          color={color}
          lineWidth={1.5}
          opacity={0.55}
          transparent
          depthWrite={false}
          depthTest
          dashed={dashed}
          {...(dashed ? DASH : {})}
        />
      ))}
    </>
  );
});
