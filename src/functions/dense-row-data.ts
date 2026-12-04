import {
  LayerBand,
  TrackRender,
  type RenderMarker,
  type RenderSegment,
  type SelectionFrame,
} from "../types";
import { inSpans } from "../host-curves";
import { markerKey } from "./row-key-index";

/**
 * What a dense row draws (see `row-key-window`), worked out from the row's
 * data: each key's place and state, and the runs its curve is drawn in.
 * `DenseRowKeys` and `DenseRowCurve` draw these.
 */

/** A dense row's key, as its batch draws it. */
export interface DenseKey {
  /** World x of the key. */
  x: number;
  /** The value a spline places it at. */
  value: number;
  /** The layer band its depth comes from. */
  band: LayerBand;
  /** Whether a selected point is at it, of the selection's instance. */
  selected: boolean;
  /** Whether it is the selection's reference key. */
  reference: boolean;
  /** Whether it is in a span where the row's keys are not what plays. */
  faded: boolean;
  /** Whether a key of its own would draw it as a hexagon; otherwise it is drawn grey. */
  foreground: boolean;
}

export interface DenseKeyContext {
  markerLookup: ReadonlyMap<string, RenderMarker>;
  xTransform: (stamp: number) => number;
  selectedInstanceId?: string | null;
  selectedKeypoints: ReadonlyMap<string, ReadonlySet<string>>;
  /** The selection's reference key, as the row and frame it is in. */
  reference?: { rowId: string; markerId: string } | null;
  rowId: string;
  unused?: [number, number][];
}

/** The band a key is drawn in: its shown points' highest, or its own when none is shown. */
function keyBand(
  shown: readonly { layerBand?: LayerBand }[],
  own: LayerBand | undefined,
): LayerBand {
  if (shown.some((point) => point.layerBand === LayerBand.ForegroundSelected)) {
    return LayerBand.ForegroundSelected;
  }
  if (shown.length > 0) return LayerBand.ForegroundUnselected;
  return own ?? LayerBand.Background;
}

/**
 * Each frame as a dense row's key. A frame's shown points are those a key of
 * its own draws as a hexagon (selectable, neither locked nor background), and
 * its value is its first shown point's, or its first point's when none shows.
 */
export function denseKeys(frames: readonly SelectionFrame[], context: DenseKeyContext): DenseKey[] {
  const { markerLookup, xTransform, selectedInstanceId, selectedKeypoints, reference } = context;
  return frames.map((frame) => {
    const shown = frame.points.filter(
      (point) =>
        (point.selectable ?? true) &&
        point.layerBand !== LayerBand.ForegroundLocked &&
        point.layerBand !== LayerBand.Background,
    );
    const first = (shown.length > 0 ? shown : frame.points)[0];
    const marker = first ? markerLookup.get(markerKey(first.trackKey, first.markerId)) : undefined;
    return {
      x: xTransform(frame.stamp),
      value: marker?.value ?? 0,
      band: keyBand(shown, first?.layerBand),
      selected: shown.some(
        (point) =>
          point.instanceId === selectedInstanceId &&
          (selectedKeypoints.get(point.trackId)?.has(point.markerId) ?? false),
      ),
      reference: reference?.rowId === context.rowId && reference.markerId === frame.id,
      faded: inSpans(context.unused, frame.stamp),
      foreground: shown.length > 0,
    };
  });
}

/** A polyline of a dense row's curve: row-space `x, y` pairs, and whether it is buffer. */
export interface CurveRun {
  buffer: boolean;
  points: number[];
}

/**
 * The row's segments, as `pointsOf` gives them in row space (`x, y` pairs),
 * joined into one run per stretch of segments that meet end to start. A group
 * row's segments chain from frame to frame whichever track each starts on, so
 * runs follow the points, not the tracks. A buffer segment starts a run of its
 * own, and is left out in the Transition view, as a segment of its own draws
 * it.
 */
export function curveRuns(
  segments: readonly RenderSegment[],
  trackRender: TrackRender,
  pointsOf: (segment: RenderSegment) => ArrayLike<number> | null,
): CurveRun[] {
  const runs: CurveRun[] = [];
  let current: CurveRun | undefined;
  for (const segment of segments) {
    const buffer = Boolean(segment.buffer);
    if (buffer && trackRender === TrackRender.Transition) {
      current = undefined;
      continue;
    }
    const points = pointsOf(segment);
    if (!points || points.length < 2) continue;
    const continues =
      current !== undefined &&
      current.buffer === buffer &&
      Math.abs(current.points[current.points.length - 2] - points[0]) < 1e-6 &&
      Math.abs(current.points[current.points.length - 1] - points[1]) < 1e-6;
    if (!continues || current === undefined) {
      current = { buffer, points: [] };
      runs.push(current);
    }
    for (let i = continues ? 2 : 0; i < points.length; i += 1) current.points.push(points[i]);
  }
  return runs.filter((run) => run.points.length >= 4);
}
