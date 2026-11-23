import { memo, useMemo } from "react";
import { Line } from "@react-three/drei";
import { Theme } from "@semio/ui";
import { LayerBand, TrackRender, VerticalAxisRange } from "../../types";
import { ROW_DEPTH_EPSILON } from "../../constants";
import type { GhostCurve } from "../../ghost-curves";
import { computeRenderScale } from "./utils/render-scale";
import { getLayerZ } from "./utils/layers";

export interface GhostCurveRendererProps {
  ghost: GhostCurve;
  trackRender: TrackRender;
  height: number;
  verticalBounds: { min: number; max: number };
  verticalAxisRange?: VerticalAxisRange;
  xTransform: (stamp: number) => number;
  color: string;
  layer: LayerBand;
  theme?: Theme.Light | Theme.Dark;
}

/**
 * Draws a host-computed curve as a dashed line above a row's own curve, and
 * dims the row's own curve and keys across the spans where they are not in
 * use. It uses the row's own vertical scale, so the dashed line meets the
 * solid one wherever the track's keys are what plays. Key and transition
 * views draw the shape between keys rather than values, so there only the
 * dimming is drawn. Spline view draws every track in one shared area, where
 * one track's dimming would cover the others, so there only the dashed line
 * is drawn.
 */
export const GhostCurveRenderer = memo(function GhostCurveRenderer({
  ghost,
  trackRender,
  height,
  verticalBounds,
  verticalAxisRange,
  xTransform,
  color,
  layer,
  theme,
}: GhostCurveRendererProps) {
  const { renderScaleY } = useMemo(
    () => computeRenderScale({ trackRender, height, verticalBounds, verticalAxisRange }),
    [trackRender, height, verticalBounds, verticalAxisRange],
  );
  const z = getLayerZ(layer);
  const points = useMemo(
    () =>
      ghost.points.map(
        ([stamp, value]) =>
          [xTransform(stamp), renderScaleY(value), z + ROW_DEPTH_EPSILON * 0.4] as [
            number,
            number,
            number,
          ],
      ),
    [ghost.points, xTransform, renderScaleY, z],
  );
  const veil = theme === Theme.Dark ? "#202020" : "#e6e6e6";
  const showsValues = trackRender === TrackRender.Preview || trackRender === TrackRender.Spline;
  return (
    <>
      {trackRender !== TrackRender.Spline &&
        ghost.inactive.map(([from, to]) => {
          const x0 = xTransform(from);
          const x1 = xTransform(to);
          return (
            <mesh
              key={`${from}:${to}`}
              position={[(x0 + x1) / 2, 0, z + ROW_DEPTH_EPSILON * 0.3]}
              raycast={() => null}
            >
              <planeGeometry args={[Math.max(x1 - x0, 0), height]} />
              <meshBasicMaterial color={veil} transparent opacity={0.65} toneMapped={false} />
            </mesh>
          );
        })}
      {showsValues && points.length > 1 && (
        <Line
          points={points}
          color={color}
          lineWidth={2}
          dashed
          dashSize={45}
          gapSize={30}
          raycast={() => null}
        />
      )}
    </>
  );
});
