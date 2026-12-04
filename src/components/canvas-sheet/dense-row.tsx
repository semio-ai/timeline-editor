import { memo, useCallback, useEffect, useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { useMotionValueEvent } from "motion/react";
import * as THREE from "three";
import { Theme } from "@semio/ui";
import { TimelineLine as Line } from "../_internal/timeline-line";
import {
  LayerBand,
  TrackRender,
  type RenderMarker,
  type RenderSampleCache,
  type RenderSegment,
  type SelectionFrame,
  type VerticalAxisRange,
} from "../../types";
import { materializeSegmentSample } from "../../functions";
import { curveRuns, denseKeys, type DenseKey } from "../../functions/dense-row-data";
import { DEFAULT_COLOR, LAYER_BAND_OFFSETS, ROW_DEPTH_EPSILON } from "../../constants";
import { useInvariantScaleX, useInvariantScaleY } from "../../hooks";
import { fadeColor } from "./host-curve";
import { computeRenderScale } from "./utils/render-scale";
import { getLayerZ } from "./utils/layers";
import { mapSampleToRowPoints, resolveSample } from "./utils/segment-points";
import {
  bufferSegmentColor,
  KEY_BACKDROP_SCALE,
  KEY_HEXAGON_ARGS,
  KEY_SELECTED_BACKDROP_SCALE,
  keyBackdropColor,
  keySelectionColor,
} from "./utils/key-look";

/**
 * A dense row (see `row-key-window`): its keys drawn as one instanced mesh and
 * its curve as one line per unbroken run of segments, none of it taking the
 * pointer.
 *
 * The keys take a key's look at rest (`key-look`): fill and backdrop, the
 * selection's backdrop, the reference key's fill, and the fade of keys in the
 * row's unused spans. What a dense row does not draw is what only makes sense
 * one key at a time: hover, drag and menus; the per-key stamp lines of the
 * Preview and Transition views; and the area fill under each segment in those
 * views. Selection still reaches its keys through the row and box selection,
 * which work from the row's data.
 */

/** The hexagons lie in the view plane, as `DataPoint`'s do. */
const FACING = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));

interface KeyColors {
  fill: THREE.Color;
  backdrop: THREE.Color;
  selection: THREE.Color;
}

interface Palette {
  normal: KeyColors;
  faded: KeyColors;
  grey: THREE.Color;
}

function keyColors(base: string, theme: Theme.Light | Theme.Dark): KeyColors {
  return {
    fill: new THREE.Color(base),
    backdrop: new THREE.Color(keyBackdropColor(base, theme)),
    selection: new THREE.Color(keySelectionColor(base, theme)),
  };
}

/** The hexagon's colour: `DataPoint`'s fill at rest, by its fill index. */
function fillOf(key: DenseKey, colors: KeyColors): THREE.Color {
  return key.reference ? colors.selection : colors.fill;
}

/** The backdrop's colour: `DataPoint`'s backdrop at rest, by its backdrop index. */
function backdropOf(key: DenseKey, colors: KeyColors): THREE.Color {
  if (key.reference) return colors.fill;
  if (key.selected) return colors.selection;
  return colors.backdrop;
}

export interface DenseRowKeysProps {
  frames: readonly SelectionFrame[];
  markerLookup: ReadonlyMap<string, RenderMarker>;
  xTransform: (stamp: number) => number;
  trackRender: TrackRender;
  height: number;
  verticalBounds: { min: number; max: number };
  verticalAxisRange?: VerticalAxisRange;
  color: string;
  theme: Theme.Light | Theme.Dark;
  selectedInstanceId?: string | null;
  selectedKeypoints: ReadonlyMap<string, ReadonlySet<string>>;
  /** The selection's reference key, as the row and frame it is in. */
  reference?: { rowId: string; markerId: string } | null;
  rowId: string;
  /** Spans where the row's keys are not what plays; keys in them are drawn faded. */
  unused?: [number, number][];
}

export const DenseRowKeys = memo(function DenseRowKeys({
  frames,
  markerLookup,
  xTransform,
  trackRender,
  height,
  verticalBounds,
  verticalAxisRange,
  color,
  theme,
  selectedInstanceId,
  selectedKeypoints,
  reference,
  rowId,
  unused,
}: DenseRowKeysProps) {
  const keys = useMemo(
    () =>
      denseKeys(frames, {
        markerLookup,
        xTransform,
        selectedInstanceId,
        selectedKeypoints,
        reference,
        rowId,
        unused,
      }),
    [
      frames,
      markerLookup,
      xTransform,
      selectedInstanceId,
      selectedKeypoints,
      reference,
      rowId,
      unused,
    ],
  );

  const { renderScaleY, isSpline } = useMemo(
    () => computeRenderScale({ trackRender, height, verticalBounds, verticalAxisRange }),
    [trackRender, height, verticalBounds, verticalAxisRange],
  );

  const palette = useMemo<Palette>(
    () => ({
      normal: keyColors(color, theme),
      faded: keyColors(fadeColor(color, theme), theme),
      grey: new THREE.Color(DEFAULT_COLOR),
    }),
    [color, theme],
  );

  const geometry = useMemo(() => new THREE.CylinderGeometry(...KEY_HEXAGON_ARGS), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  // Two instances per key, backdrop then fill, as `DataPoint` draws them.
  const capacity = Math.max(keys.length * 2, 2);
  const mesh = useMemo(() => {
    const instanced = new THREE.InstancedMesh(geometry, material, capacity);
    // Its instances span the row; the shared geometry's bounds do not.
    instanced.frustumCulled = false;
    instanced.raycast = () => {};
    return instanced;
  }, [geometry, material, capacity]);
  useEffect(
    () => () => {
      mesh.dispose();
    },
    [mesh],
  );

  const scaleX = useInvariantScaleX();
  const scaleY = useInvariantScaleY();
  const invalidate = useThree((state) => state.invalidate);

  const place = useCallback(() => {
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const sx = scaleX.get();
    const sy = scaleY.get();
    keys.forEach((key, index) => {
      const y = isSpline ? renderScaleY(key.value) : 0;
      const z = LAYER_BAND_OFFSETS[key.band];
      const backdrop = key.selected ? KEY_SELECTED_BACKDROP_SCALE : KEY_BACKDROP_SCALE;
      matrix.compose(
        position.set(key.x, y, z - ROW_DEPTH_EPSILON * 0.2),
        FACING,
        scale.set(sx * backdrop, 1, sy * backdrop),
      );
      mesh.setMatrixAt(index * 2, matrix);
      matrix.compose(
        position.set(key.x, y, z + ROW_DEPTH_EPSILON * 0.2),
        FACING,
        scale.set(sx, 1, sy),
      );
      mesh.setMatrixAt(index * 2 + 1, matrix);
    });
    mesh.count = keys.length * 2;
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [keys, isSpline, renderScaleY, mesh, scaleX, scaleY, invalidate]);

  useLayoutEffect(() => {
    keys.forEach((key, index) => {
      if (!key.foreground) {
        mesh.setColorAt(index * 2, palette.grey);
        mesh.setColorAt(index * 2 + 1, palette.grey);
        return;
      }
      const colors = key.faded ? palette.faded : palette.normal;
      mesh.setColorAt(index * 2, backdropOf(key, colors));
      mesh.setColorAt(index * 2 + 1, fillOf(key, colors));
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    place();
  }, [keys, palette, mesh, place]);

  useMotionValueEvent(scaleX, "change", place);
  useMotionValueEvent(scaleY, "change", place);

  return <primitive object={mesh} />;
});

export interface DenseRowCurveProps {
  segments: readonly RenderSegment[];
  trackRender: TrackRender;
  height: number;
  verticalBounds: { min: number; max: number };
  verticalAxisRange?: VerticalAxisRange;
  renderSampleCache?: RenderSampleCache;
  color: string;
  theme: Theme.Light | Theme.Dark;
  layer: LayerBand;
}

/** The row's curve: one line per run of its segments (`curveRuns`), buffer runs muted. */
export const DenseRowCurve = memo(function DenseRowCurve({
  segments,
  trackRender,
  height,
  verticalBounds,
  verticalAxisRange,
  renderSampleCache,
  color,
  theme,
  layer,
}: DenseRowCurveProps) {
  const { renderScaleY } = useMemo(
    () => computeRenderScale({ trackRender, height, verticalBounds, verticalAxisRange }),
    [trackRender, height, verticalBounds, verticalAxisRange],
  );
  const z = getLayerZ(layer) - ROW_DEPTH_EPSILON * 0.2;

  const runs = useMemo(
    () =>
      curveRuns(segments, trackRender, (segment) => {
        const sample = resolveSample(segment, trackRender);
        const materialized = sample ? materializeSegmentSample(sample, renderSampleCache) : null;
        return materialized ? mapSampleToRowPoints(materialized, renderScaleY) : null;
      }).map((run) => ({
        buffer: run.buffer,
        points: Array.from({ length: run.points.length / 2 }, (_, index) => [
          run.points[index * 2],
          run.points[index * 2 + 1],
          z,
        ]) as [number, number, number][],
      })),
    [segments, trackRender, renderSampleCache, renderScaleY, z],
  );

  const bufferColor = useMemo(() => bufferSegmentColor(color, theme), [color, theme]);
  const lineWidth = trackRender === TrackRender.Key ? 2.5 : 2;
  return (
    <>
      {runs.map((run, index) => (
        <Line
          key={index}
          points={run.points}
          color={run.buffer ? bufferColor : color}
          lineWidth={lineWidth}
          transparent
          dashed={false}
          depthWrite={false}
          depthTest
          raycast={() => null}
        />
      ))}
    </>
  );
});
