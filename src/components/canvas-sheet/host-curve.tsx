import { memo, useMemo } from "react";
import { Line } from "@react-three/drei";
import { Theme } from "@semio/ui";
import {
  LayerBand,
  RenderSampleCache,
  RenderSegment,
  TrackRender,
  VerticalAxisRange,
} from "../../types";
import { ROW_DEPTH_EPSILON } from "../../constants";
import { computeOklabMix, materializeSegmentSample } from "../../functions";
import type { HostCurve } from "../../host-curves";
import { computeRenderScale } from "./utils/render-scale";
import { getLayerZ } from "./utils/layers";

/** Views that draw values on the vertical axis; the others draw each segment's shape. */
const showsValues = (render: TrackRender) =>
  render === TrackRender.Preview || render === TrackRender.Spline;

/** A track colour faded toward the row's ground, as a row's unused spans are drawn. */
export const fadeColor = (color: string, theme?: Theme.Light | Theme.Dark, amount = 0.7) =>
  computeOklabMix(color, theme === Theme.Dark ? "#202020" : "#EFEFEF", amount);

interface ScaleProps {
  trackRender: TrackRender;
  height: number;
  verticalBounds: { min: number; max: number };
  verticalAxisRange?: VerticalAxisRange;
  layer: LayerBand;
  color: string;
}

/**
 * A row's trace: the values a host computed for it, drawn as its curve. In
 * the value views it shares the row's vertical scale; in the key and
 * transition views, which draw shapes rather than values, it is drawn across
 * its own range.
 */
export const TraceLine = memo(function TraceLine({
  trace,
  xTransform,
  trackRender,
  height,
  verticalBounds,
  verticalAxisRange,
  layer,
  color,
}: ScaleProps & { trace: [number, number][]; xTransform: (stamp: number) => number }) {
  const { renderScaleY } = useMemo(
    () => computeRenderScale({ trackRender, height, verticalBounds, verticalAxisRange }),
    [trackRender, height, verticalBounds, verticalAxisRange],
  );
  const z = getLayerZ(layer) - ROW_DEPTH_EPSILON * 0.2;
  const points = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const [, v] of trace) {
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    const toAxis = showsValues(trackRender)
      ? (v: number) => v
      : (v: number) => (max > min ? (v - min) / (max - min) : 0.5);
    return trace.map(
      ([stamp, v]) => [xTransform(stamp), renderScaleY(toAxis(v)), z] as [number, number, number],
    );
  }, [trace, trackRender, xTransform, renderScaleY, z]);
  if (points.length < 2) return null;
  return <Line points={points} color={color} lineWidth={2} raycast={() => null} />;
});

/**
 * Redraws a row's own curve, faded, across the spans where its keys are not
 * what plays, over the curve the row already draws. Given `follow`, the
 * values that do play there, the row's own curve is all but hidden in those
 * spans and `follow` is drawn over it, faded, in the value views.
 */
export const FadedSpans = memo(function FadedSpans({
  unused,
  segments,
  renderSampleCache,
  xTransform,
  trackRender,
  height,
  verticalBounds,
  verticalAxisRange,
  layer,
  color,
  theme,
  follow,
}: ScaleProps & {
  unused: [number, number][];
  follow?: [number, number][];
  segments: RenderSegment[];
  renderSampleCache?: RenderSampleCache;
  xTransform: (stamp: number) => number;
  theme?: Theme.Light | Theme.Dark;
}) {
  const { renderScaleY } = useMemo(
    () => computeRenderScale({ trackRender, height, verticalBounds, verticalAxisRange }),
    [trackRender, height, verticalBounds, verticalAxisRange],
  );
  const z = getLayerZ(layer) - ROW_DEPTH_EPSILON * 0.1;
  const runs = useMemo(() => {
    const spans = unused.map(([from, to]) => [xTransform(from), xTransform(to)] as const);
    const out: [number, number, number][][] = [];
    for (const segment of segments) {
      const sample =
        segment.samples[trackRender] ??
        segment.samples[TrackRender.Preview] ??
        segment.samples[TrackRender.Spline];
      if (!sample) continue;
      const m = materializeSegmentSample(sample, renderSampleCache);
      if (!m) continue;
      // Clip each piece of the curve to each span, interpolating at the span's
      // edges, so a hold drawn as one long piece fades across part of it.
      const px = (k: number) => m.points[k * m.stride];
      const py = (k: number) => m.points[k * m.stride + 1];
      const count = Math.floor(m.points.length / m.stride);
      for (const [a, b] of spans) {
        const run: [number, number, number][] = [];
        for (let k = 0; k + 1 < count; k++) {
          const x0 = px(k);
          const x1 = px(k + 1);
          const lo = Math.max(Math.min(x0, x1), a);
          const hi = Math.min(Math.max(x0, x1), b);
          if (!(hi > lo)) continue;
          const at = (x: number) =>
            x1 === x0 ? py(k) : py(k) + ((py(k + 1) - py(k)) * (x - x0)) / (x1 - x0);
          const last = run[run.length - 1];
          if (!last || last[0] !== lo) run.push([lo, renderScaleY(at(lo)), z]);
          run.push([hi, renderScaleY(at(hi)), z]);
        }
        if (run.length) out.push(run);
      }
    }
    return out.filter((r) => r.length > 1);
  }, [unused, segments, renderSampleCache, trackRender, xTransform, renderScaleY, z]);
  const followRuns = useMemo(() => {
    if (!follow || !showsValues(trackRender)) return [];
    return unused
      .map(([from, to]) =>
        follow
          .filter(([stamp]) => stamp >= from && stamp <= to)
          .map(([stamp, v]) => [xTransform(stamp), renderScaleY(v), z + ROW_DEPTH_EPSILON * 0.05] as [number, number, number]),
      )
      .filter((r) => r.length > 1);
  }, [follow, unused, trackRender, xTransform, renderScaleY, z]);
  const shown = followRuns.length > 0;
  const faded = fadeColor(color, theme, shown ? 0.9 : 0.7);
  const following = fadeColor(color, theme, 0.45);
  return (
    <>
      {runs.map((points, i) => (
        <Line key={i} points={points} color={faded} lineWidth={3} raycast={() => null} />
      ))}
      {followRuns.map((points, i) => (
        <Line key={`f${i}`} points={points} color={following} lineWidth={2} raycast={() => null} />
      ))}
    </>
  );
});
