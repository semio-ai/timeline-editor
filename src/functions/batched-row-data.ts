import { Theme } from "@semio/ui";
import {
  LayerBand,
  TrackRender,
  type RenderMarker,
  type RenderSegment,
  type SelectionFrame,
} from "../types";
import {
  DEFAULT_COLOR,
  LAYER_BAND_OFFSETS,
  LAYER_BAND_PRIORITY,
  ROW_DEPTH_EPSILON,
} from "../constants";
import { inSpans } from "../host-curves";
import { fadeColor } from "../components/canvas-sheet/host-curve";
import { keyBackdropColor, keySelectionColor } from "../components/canvas-sheet/utils/key-look";
import { markerKey } from "./row-key-index";

/**
 * What a batched row draws (see `canvas-sheet/batched-row.tsx`), worked out
 * from the row's data. Every rule here is `DataPoint`'s and
 * `TransitionSegment`'s for a key or segment at rest, so a row drawn as a
 * batch looks exactly as it does drawn one component per key: change one and
 * the other changes with it.
 */

/**
 * `look(base, theme)` remembered by its arguments. A row's keys share a few
 * base colours, and the colour mixes are the costliest part of working out a
 * key, which happens for every key on every preview of a drag.
 */
function remembered(look: (base: string, theme: Theme.Light | Theme.Dark) => string) {
  const seen = new Map<string, string>();
  return (base: string, theme: Theme.Light | Theme.Dark) => {
    const key = `${theme}|${base}`;
    let value = seen.get(key);
    if (value === undefined) {
      value = look(base, theme);
      seen.set(key, value);
    }
    return value;
  };
}
const fadedOf = remembered((base, theme) => fadeColor(base, theme));
const backdropOf = remembered(keyBackdropColor);
const selectionOf = remembered(keySelectionColor);

/** The views where every key draws a line at its stamp. */
const RENDERS_WITH_LINES: readonly TrackRender[] = [TrackRender.Preview, TrackRender.Transition];

/** A key as the batch draws it at rest. */
export interface BatchedKey {
  /** The selection frame's id, which a key of its own is keyed by. */
  id: string;
  /** World x of the key. */
  x: number;
  /** The value a spline places it at: its one numeric point's, else 0. */
  value: number;
  /** Whether a hexagon is drawn: only a key with a point in a foreground band has one. */
  hexagon: boolean;
  /** Depth of the hexagon's fill, and of the backdrop behind it. */
  fillZ: number;
  backdropZ: number;
  /** Whether a point of the selection's instance at this key is selected. */
  selected: boolean;
  /** The hexagon's and the backdrop's colours at rest. */
  fill: string;
  backdrop: string;
  /** The line at the key's stamp, where the view or the key's points draw one. */
  line?: { color: string; z: number };
}

export interface BatchedKeyContext {
  markerLookup: ReadonlyMap<string, RenderMarker>;
  xTransform: (stamp: number) => number;
  trackRender: TrackRender;
  theme: Theme.Light | Theme.Dark;
  /** The colour a set of tracks shares, as `useColors` resolves it. */
  colorOf: (trackIds: readonly string[]) => string;
  /** A colour every key takes instead of its tracks' (a muted row's grey). */
  colorOverride?: string;
  selectedInstanceId?: string | null;
  selectedKeypoints: ReadonlyMap<string, ReadonlySet<string>>;
  /** The selection's reference key, as the row and frame it is in. */
  reference?: { rowId: string; markerId: string } | null;
  rowId: string;
  /** Spans where the row's keys are not what plays; keys in them are drawn faded. */
  unused?: [number, number][];
}

interface KeyPoint {
  id: string;
  trackId: string;
  instanceId?: string;
  layerBand: LayerBand;
  muted: boolean;
  value: unknown;
  type: string;
}

/** The ids of the highest-priority unmuted points' tracks, as `DataPoint` colours a key by. */
function colourTrackIds(selected: KeyPoint[], unselected: KeyPoint[]): string[] {
  for (const tier of [selected, unselected]) {
    const unmuted = tier.filter((point) => !point.muted);
    if (unmuted.length > 0) return unmuted.map((point) => point.trackId);
  }
  for (const tier of [selected, unselected]) {
    if (tier.length > 0) return tier.map((point) => point.trackId);
  }
  return [];
}

/** Each frame as the batch draws it at rest, by `DataPoint`'s rules. */
export function batchedKeys(
  frames: readonly SelectionFrame[],
  context: BatchedKeyContext,
): BatchedKey[] {
  const { markerLookup, trackRender, theme, colorOf, selectedInstanceId, selectedKeypoints } =
    context;
  const keys: BatchedKey[] = [];
  for (const frame of frames) {
    const points: KeyPoint[] = [];
    for (const point of frame.points) {
      const marker = markerLookup.get(markerKey(point.trackKey, point.markerId));
      if (!marker) continue;
      points.push({
        id: marker.id,
        trackId: marker.trackId,
        instanceId: marker.instanceId,
        layerBand: marker.layerBand ?? LayerBand.Background,
        muted: marker.muted ?? false,
        value: marker.value,
        type: marker.valueType ?? typeof marker.value,
      });
    }

    const unselectedFg = points.filter((p) => p.layerBand === LayerBand.ForegroundUnselected);
    const selectedFg = points.filter((p) => p.layerBand === LayerBand.ForegroundSelected);
    const background = points.filter((p) => p.layerBand === LayerBand.Background);
    const locked = points.filter((p) => p.layerBand === LayerBand.ForegroundLocked);
    const foreground = [...unselectedFg, ...selectedFg];

    const selected =
      Boolean(selectedInstanceId) &&
      foreground.some(
        (point) =>
          point.instanceId === selectedInstanceId &&
          (selectedKeypoints.get(point.trackId)?.has(point.id) ?? false),
      );
    const reference =
      context.reference?.rowId === context.rowId && context.reference.markerId === frame.id;

    const allForegroundMuted = foreground.length > 0 && foreground.every((p) => p.muted);
    const tracksColor = colorOf(colourTrackIds(selectedFg, unselectedFg));
    const override =
      context.colorOverride ??
      (inSpans(context.unused, frame.stamp)
        ? fadedOf(allForegroundMuted ? DEFAULT_COLOR : tracksColor, theme)
        : undefined);
    const base = override ?? (allForegroundMuted ? DEFAULT_COLOR : tracksColor);
    const selection = selectionOf(base, theme);

    // Fill: the selection colour on the reference key, else the base colour
    // (hover, the third, belongs to a key of its own). Backdrop: the base
    // colour on the reference key, the selection colour on a selected one.
    let backdrop = backdropOf(base, theme);
    if (reference) backdrop = base;
    else if (selected) backdrop = selection;
    const fill = reference ? selection : base;

    let resolved: LayerBand = LayerBand.Background;
    for (const point of [...foreground, ...background]) {
      if (LAYER_BAND_PRIORITY[point.layerBand] > LAYER_BAND_PRIORITY[resolved]) {
        resolved = point.layerBand;
      }
    }
    const foregroundBand =
      resolved === LayerBand.Background ? LayerBand.ForegroundUnselected : resolved;
    const foregroundZ = LAYER_BAND_OFFSETS[foregroundBand];

    let line: BatchedKey["line"];
    const showsLine =
      RENDERS_WITH_LINES.includes(trackRender) ||
      (trackRender === TrackRender.Key && (background.length > 0 || locked.length > 0));
    if (showsLine) {
      let lineBand: LayerBand = foregroundBand;
      if (locked.length > 0) lineBand = LayerBand.ForegroundLocked;
      else if (background.length > 0) lineBand = LayerBand.Background;
      line = {
        color: stampLineColor({
          override,
          trackRender,
          allForegroundMuted,
          tracksColor,
          locked,
          lockedColor: () => {
            const unmuted = locked.filter((p) => !p.muted);
            return colorOf((unmuted.length > 0 ? unmuted : locked).map((p) => p.trackId));
          },
        }),
        z: LAYER_BAND_OFFSETS[lineBand] + ROW_DEPTH_EPSILON * 0.1,
      };
    }

    const only = points.length === 1 ? points[0] : undefined;
    const value =
      only && (only.type === "number" || only.type === "boolean") && typeof only.value === "number"
        ? only.value
        : 0;

    keys.push({
      id: frame.id,
      x: context.xTransform(frame.stamp),
      value,
      hexagon: foreground.length > 0,
      fillZ: foregroundZ + ROW_DEPTH_EPSILON * 0.2,
      backdropZ: foregroundZ - ROW_DEPTH_EPSILON * 0.2,
      selected,
      fill,
      backdrop,
      line,
    });
  }
  return keys;
}

/** The colour of a key's stamp line, by `DataPoint`'s rules. */
function stampLineColor(options: {
  override?: string;
  trackRender: TrackRender;
  allForegroundMuted: boolean;
  tracksColor: string;
  locked: KeyPoint[];
  lockedColor: () => string;
}): string {
  if (options.override) return options.override;
  if (RENDERS_WITH_LINES.includes(options.trackRender)) {
    return options.allForegroundMuted ? DEFAULT_COLOR : options.tracksColor;
  }
  if (options.locked.length > 0) {
    return options.locked.every((p) => p.muted) ? DEFAULT_COLOR : options.lockedColor();
  }
  return DEFAULT_COLOR;
}

/** A segment of a batched row's curve, as `TransitionSegment` draws it at rest. */
export interface BatchedSegment {
  id: string;
  /** Row-space `x, y` pairs. */
  points: Float32Array;
  /** A buffer segment: drawn muted, takes no pointer and no emphasis, has no fill. */
  buffer: boolean;
}

/** A polyline of the curve: its segments' points joined end to start, all of one kind. */
export interface CurveRun {
  buffer: boolean;
  /** Indices into the segment list the run was made from, in order. */
  segments: number[];
}

/**
 * The curve's segments joined into one run per stretch that meets end to
 * start and is all buffer or all not. A buffer segment is left out in the
 * Transition view, where `TransitionSegment` draws it fully transparent.
 * A group row's segments chain from frame to frame whichever track each
 * starts on, so runs follow the points, not the tracks.
 */
export function curveRuns(
  segments: readonly BatchedSegment[],
  trackRender: TrackRender,
): CurveRun[] {
  const runs: CurveRun[] = [];
  let current: CurveRun | undefined;
  let lastX = NaN;
  let lastY = NaN;
  segments.forEach((segment, index) => {
    if (segment.buffer && trackRender === TrackRender.Transition) {
      current = undefined;
      return;
    }
    const { points } = segment;
    if (points.length < 4) return;
    const continues =
      current !== undefined &&
      current.buffer === segment.buffer &&
      Math.abs(lastX - points[0]) < 1e-6 &&
      Math.abs(lastY - points[1]) < 1e-6;
    if (!continues || current === undefined) {
      current = { buffer: segment.buffer, segments: [] };
      runs.push(current);
    }
    current.segments.push(index);
    lastX = points[points.length - 2];
    lastY = points[points.length - 1];
  });
  return runs;
}

/** The segments a render draws from, by `TransitionSegment`'s fallback between Preview and Spline. */
export function segmentSample(segment: RenderSegment, render: TrackRender) {
  if (render === TrackRender.Preview) {
    return segment.samples[TrackRender.Preview] ?? segment.samples[TrackRender.Spline];
  }
  if (render === TrackRender.Spline) {
    return segment.samples[TrackRender.Spline] ?? segment.samples[TrackRender.Preview];
  }
  return segment.samples[render];
}

/** The first index whose value is at least `value`, in a non-decreasing list. */
export function lowerBound(sorted: ArrayLike<number>, value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sorted[mid] < value) low = mid + 1;
    else high = mid;
  }
  return low;
}

/**
 * The indices of the `cap` positions nearest `x` within `radius` of it, in
 * ascending order. `positions` must not decrease.
 */
export function nearestWithin(
  positions: ArrayLike<number>,
  x: number,
  radius: number,
  cap: number,
): number[] {
  let left = lowerBound(positions, x) - 1;
  let right = left + 1;
  const picked: number[] = [];
  while (picked.length < cap) {
    const leftGap = left >= 0 ? x - positions[left] : Infinity;
    const rightGap = right < positions.length ? positions[right] - x : Infinity;
    const gap = Math.min(leftGap, rightGap);
    if (!(gap <= radius)) break;
    if (leftGap <= rightGap) {
      picked.push(left);
      left -= 1;
    } else {
      picked.push(right);
      right += 1;
    }
  }
  return picked.sort((a, b) => a - b);
}

/**
 * The indices of the `cap` spans nearest `x` that reach within `radius` of
 * it, in ascending order. Spans are `[from, to]` in world x, in any order.
 */
export function spansNear(
  spans: readonly (readonly [number, number] | undefined)[],
  x: number,
  radius: number,
  cap: number,
): number[] {
  const near: { index: number; gap: number }[] = [];
  spans.forEach((span, index) => {
    if (!span) return;
    const gap = Math.max(span[0] - x, x - span[1], 0);
    if (gap <= radius) near.push({ index, gap });
  });
  return near
    .sort((a, b) => a.gap - b.gap)
    .slice(0, cap)
    .map((entry) => entry.index)
    .sort((a, b) => a - b);
}

/**
 * The index of the segment whose curve passes nearest `(x, y)`, within
 * `radiusPx` pixels of it, or `undefined`. Each segment's `points` are
 * `x, y` pairs in the row's space, and `spans` are its stretches along x as
 * `spansNear` takes them (a segment with none takes no pointer). `scaleX` and
 * `scaleY` are world units per pixel, so the distance is measured as the
 * pointer sees it whatever the zoom.
 */
export function segmentNear(
  segments: readonly { points: ArrayLike<number> }[],
  spans: readonly (readonly [number, number] | undefined)[],
  x: number,
  y: number,
  scaleX: number,
  scaleY: number,
  radiusPx: number,
): number | undefined {
  let hit: number | undefined;
  let nearest = radiusPx * radiusPx;
  for (const index of spansNear(spans, x, radiusPx * scaleX, Infinity)) {
    const points = segments[index].points;
    for (let i = 0; i + 3 < points.length; i += 2) {
      const ax = (points[i] - x) / scaleX;
      const ay = (points[i + 1] - y) / scaleY;
      const bx = (points[i + 2] - x) / scaleX;
      const by = (points[i + 3] - y) / scaleY;
      const dx = bx - ax;
      const dy = by - ay;
      const length = dx * dx + dy * dy;
      const t = length > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length)) : 0;
      const px = ax + dx * t;
      const py = ay + dy * t;
      const distance = px * px + py * py;
      if (distance <= nearest) {
        nearest = distance;
        hit = index;
      }
    }
  }
  return hit;
}
