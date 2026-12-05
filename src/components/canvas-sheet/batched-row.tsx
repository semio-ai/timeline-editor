import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import type { MotionValue } from "motion";
import * as THREE from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { isOrthographicCamera } from "@semio/utils";
import { Theme } from "@semio/ui";
import { TimelineLine as Line } from "../_internal/timeline-line";
import {
  LayerBand,
  TrackRender,
  type RenderMarker,
  type RenderSampleCache,
  type RenderSegment,
  type SelectionFrame,
  VerticalAxis,
  type VerticalAxisRange,
} from "../../types";
import { computeOklabMix, materializeSegmentSample } from "../../functions";
import {
  batchedKeys,
  curveRuns,
  nearestWithin,
  segmentNear,
  spansNear,
  type BatchedKey,
  type BatchedSegment,
} from "../../functions/batched-row-data";
import { ROW_DEPTH_EPSILON, Z } from "../../constants";
import { colorOfTracks, useColorLookup, useInvariantScaleX, useInvariantScaleY } from "../../hooks";
import { useCanvasMotionValueEvent } from "./shared/redraw";
import { computeRenderScale } from "./utils/render-scale";
import { getLayerZ } from "./utils/layers";
import { mapSampleToRowPoints, resolveSample } from "./utils/segment-points";
import {
  bufferSegmentColor,
  KEY_BACKDROP_SCALE,
  KEY_HEXAGON_ARGS,
  KEY_SELECTED_BACKDROP_SCALE,
} from "./utils/key-look";

/**
 * A row with many keys, drawn as a few batches instead of a component per key
 * and per segment, and looking exactly as it would drawn one by one.
 *
 * A key of its own (`DataPoint`) is a component with its pointer handling,
 * drag gestures, menu and stamp line, and a segment (`TransitionSegment`) two
 * lines and a fill. A row keyed at every frame of a recorded clip has hundreds
 * of each, and mounting them all stalls the page for seconds. What a key or a
 * segment draws at rest needs none of that, so the batch draws it: the
 * hexagons as one instanced mesh, the stamp lines as one line set per colour,
 * the curve as one line per unbroken run and the area under it as one mesh.
 *
 * What only one key at a time needs (hover, drag, menu, the click that selects
 * it) belongs to the real components, so the keys and segments near the
 * pointer are mounted as those. A key's hexagon leaves the batch while it is
 * mounted, since hover recolours it; a promoted segment draws only its hit
 * line, since the batch's curve and fill already match it in every state the
 * row can be in. Promotion is by distance along the row, so a key is mounted
 * before the pointer reaches it, and it holds while a drag is under way so the
 * key being dragged, and the menu of a key, are never unmounted under the
 * pointer.
 */

/** How far from the pointer, in pixels, keys and segments are mounted as components of their own. */
export const PROMOTE_RADIUS_PX = 12;

/** The probe's depth: behind the row's data, which reaches down to the background band. */
const PROBE_Z = Z.BackgroundData - 1;

/** How far from a key's centre, in pixels, a press is on it: the selected backdrop's radius. */
const KEY_HIT_RADIUS_PX = KEY_HEXAGON_ARGS[0] * KEY_SELECTED_BACKDROP_SCALE;

/** How far from a curve, in pixels, a press is on it: half `TransitionSegment`'s hit line. */
const SEGMENT_HIT_RADIUS_PX = 4;

/** The most keys, and the most segments, mounted at once near the pointer. */
export const PROMOTE_CAP = 24;

/** The hexagons lie in the view plane, as `DataPoint`'s do. */
const FACING = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));

/** `DataPoint`'s backdrop spring, for a key that is selected or deselected while batched. */
const BACKDROP_SPRING = { stiffness: 300, damping: 20, mass: 0.5 };

const NO_IDS: ReadonlySet<string> = new Set();

interface Promoted {
  keys: ReadonlySet<string>;
  segments: ReadonlySet<string>;
}

const sameIds = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((id) => b.has(id));

export interface BatchedRowProps {
  rowId: string;
  frames: readonly SelectionFrame[];
  markerLookup: ReadonlyMap<string, RenderMarker>;
  xTransform: (stamp: number) => number;
  segments: readonly RenderSegment[];
  renderSampleCache?: RenderSampleCache;
  trackRender: TrackRender;
  /** Whether the row draws keys in this view: a group row has none on a spline. */
  drawsKeys: boolean;
  height: number;
  verticalBounds: { min: number; max: number };
  verticalAxisRange?: VerticalAxisRange;
  /** The view's vertical-axis setting: a change to it eases the spline's curve as a view switch does. */
  verticalAxis?: VerticalAxis;
  theme: Theme.Light | Theme.Dark;
  /** A colour every key takes instead of its tracks' (a muted row's grey). */
  colorOverride?: string;
  /** The curve's colour, and the layer the curve is drawn in. */
  segmentColor: string;
  layer: LayerBand;
  /** Whether the row shows as emphasized, which recolours its curve. */
  emphasized: boolean;
  selectedInstanceId?: string | null;
  selectedKeypoints: ReadonlyMap<string, ReadonlySet<string>>;
  reference?: { rowId: string; markerId: string } | null;
  unused?: [number, number][];
  renderMorphProgress: MotionValue<number>;
  /** The key a drag on this row moves, kept mounted wherever it goes. */
  draggedFrameId?: string;
  dragging: boolean;
  /** Draws `frames` as keys of their own. */
  renderKeys: (frames: SelectionFrame[]) => ReactNode;
  /** Draws `segments` as segments of their own that only take the pointer. */
  renderSegments: (segments: RenderSegment[]) => ReactNode;
}

export const BatchedRow = memo(function BatchedRow({
  rowId,
  frames,
  markerLookup,
  xTransform,
  segments,
  renderSampleCache,
  trackRender,
  drawsKeys,
  height,
  verticalBounds,
  verticalAxisRange,
  verticalAxis = VerticalAxis.Normalized,
  theme,
  colorOverride,
  segmentColor,
  layer,
  emphasized,
  selectedInstanceId,
  selectedKeypoints,
  reference,
  unused,
  renderMorphProgress,
  draggedFrameId,
  dragging,
  renderKeys,
  renderSegments,
}: BatchedRowProps) {
  const lookup = useColorLookup();
  const keys = useMemo(
    () =>
      drawsKeys
        ? batchedKeys(frames, {
            markerLookup,
            xTransform,
            trackRender,
            theme,
            colorOf: (ids) => colorOfTracks(lookup, ids),
            colorOverride,
            selectedInstanceId,
            selectedKeypoints,
            reference,
            rowId,
            unused,
          })
        : [],
    [
      drawsKeys,
      frames,
      markerLookup,
      xTransform,
      trackRender,
      theme,
      lookup,
      colorOverride,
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

  const batchedSegments = useMemo<BatchedSegment[]>(
    () =>
      segments.map((segment) => {
        const sample = resolveSample(segment, trackRender);
        const materialized = sample ? materializeSegmentSample(sample, renderSampleCache) : null;
        const points =
          materialized && materialized.points.length > 0
            ? mapSampleToRowPoints(materialized, renderScaleY)
            : new Float32Array(0);
        return { id: segment.id, points, buffer: Boolean(segment.buffer) };
      }),
    [segments, trackRender, renderSampleCache, renderScaleY],
  );

  const interactiveLayer =
    layer === LayerBand.ForegroundSelected || layer === LayerBand.ForegroundUnselected;

  // What the pointer is near, by world x: keys in x order, and the stretch of
  // each segment that takes the pointer.
  const keyOrder = useMemo(() => {
    const order = keys.map((key, index) => index).sort((a, b) => keys[a].x - keys[b].x);
    return {
      positions: Float64Array.from(order, (index) => keys[index].x),
      ids: order.map((index) => keys[index].id),
      indices: order,
    };
  }, [keys]);
  const segmentSpans = useMemo(
    () =>
      batchedSegments.map((segment) => {
        // A buffer segment, or one outside the foreground, takes no pointer.
        if (!interactiveLayer || segment.buffer || segment.points.length < 4) return undefined;
        const last = segment.points.length - 2;
        return [
          Math.min(segment.points[0], segment.points[last]),
          Math.max(segment.points[0], segment.points[last]),
        ] as const;
      }),
    [batchedSegments, interactiveLayer],
  );

  const [promoted, setPromoted] = useState<Promoted>({ keys: NO_IDS, segments: NO_IDS });
  const scaleX = useInvariantScaleX();
  const scaleY = useInvariantScaleY();
  // Mounts the keys and segments near `x`, in place of those mounted before,
  // along with one that a press landed on. A press replaces the set as a move
  // does, so taps with no move between them never add up past the cap the
  // row's instanced keys are sized for.
  const promoteNear = useCallback(
    (x: number, pressed?: { keyId?: string; segmentId?: string }) => {
      const radius = PROMOTE_RADIUS_PX * scaleX.get();
      const nearKeys = nearestWithin(
        keyOrder.positions,
        x,
        radius,
        PROMOTE_CAP - (pressed?.keyId ? 1 : 0),
      ).map((index) => keyOrder.ids[index]);
      const nearSegments = spansNear(
        segmentSpans,
        x,
        radius,
        PROMOTE_CAP - (pressed?.segmentId ? 1 : 0),
      ).map((index) => segments[index].id);
      const nextKeys = new Set(nearKeys);
      if (pressed?.keyId) nextKeys.add(pressed.keyId);
      const nextSegments = new Set(nearSegments);
      if (pressed?.segmentId) nextSegments.add(pressed.segmentId);
      setPromoted((previous) => {
        const keysSame = sameIds(previous.keys, nextKeys);
        const segmentsSame = sameIds(previous.segments, nextSegments);
        if (keysSame && segmentsSame) return previous;
        return {
          keys: keysSame ? previous.keys : nextKeys,
          segments: segmentsSame ? previous.segments : nextSegments,
        };
      });
    },
    [keyOrder, scaleX, segmentSpans, segments],
  );
  // Whether the promoted set last changed for a pointer hovering over the row,
  // rather than for a press: only a hovering pointer can rest on a key.
  const hovering = useRef(false);
  const handlePointerMove = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      // Held while a button is down and through a drag, so the key under a
      // press, and the one being dragged, stay mounted until it ends.
      if (dragging || event.buttons !== 0) return;
      hovering.current = event.nativeEvent.pointerType !== "touch";
      promoteNear(event.point.x);
    },
    [dragging, promoteNear],
  );

  const connected = useThree(
    (state) => (state.events.connected as HTMLElement | undefined) ?? state.gl.domElement,
  );
  const invalidate = useThree((state) => state.invalidate);
  const replay = useRef<(() => void) | null>(null);
  useEffect(() => () => replay.current?.(), []);

  // A move that lands straight on a batched key is hit-tested before that key
  // is mounted, and a pointer resting there sends no further move, so the key
  // would show no hover until the pointer moved again. Once the newly mounted
  // keys have drawn, the last pointer event is hit-tested again. A press's
  // replay already hands the press to them, and a touch has no hover to show,
  // so those are left alone.
  const updatePointer = useThree((state) => state.events.update);
  useEffect(() => {
    if (promoted.keys.size === 0 && promoted.segments.size === 0) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (hovering.current && !replay.current) updatePointer?.();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [promoted, updatePointer]);

  // A press the real keys and segments did not take reaches the probe. When
  // it lands on a key's hexagon or on the curve, what it landed on was still
  // in the batch, or was mounted too late in the same frame to take it: a tap
  // with no move before it, or a pointer that jumped and pressed at once.
  // Either way it is mounted and the press replayed to it.
  const handleProbeDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      // The replayed press goes on to whatever lies under the row, as it
      // would past a key or segment of its own on a short row.
      if (replay.current) return;
      const probe = event.eventObject;
      const local = probe.parent ? probe.parent.worldToLocal(event.point.clone()) : event.point;
      const sx = scaleX.get();
      const sy = scaleY.get();
      let keyId: string | undefined;
      if (drawsKeys) {
        const radiusX = KEY_HIT_RADIUS_PX * sx;
        const radiusY = KEY_HIT_RADIUS_PX * sy;
        let nearest = Infinity;
        // Every key within reach along x: one nearer in x can be far off in y.
        for (const index of nearestWithin(keyOrder.positions, local.x, radiusX, Infinity)) {
          const key = keys[keyOrder.indices[index]];
          if (!key.hexagon) continue;
          const dx = (key.x - local.x) / radiusX;
          const dy = ((isSpline ? renderScaleY(key.value) : 0) - local.y) / radiusY;
          const distance = dx * dx + dy * dy;
          if (distance <= 1 && distance < nearest) {
            nearest = distance;
            keyId = key.id;
          }
        }
      }
      let segmentId: string | undefined;
      if (keyId === undefined) {
        const index = segmentNear(
          batchedSegments,
          segmentSpans,
          local.x,
          local.y,
          sx,
          sy,
          SEGMENT_HIT_RADIUS_PX,
        );
        if (index !== undefined) segmentId = segments[index].id;
      }
      if (keyId === undefined && segmentId === undefined) return;
      event.stopPropagation();
      hovering.current = false;
      promoteNear(local.x, { keyId, segmentId });
      replay.current = replayPress(connected, event.nativeEvent, invalidate, () => {
        replay.current = null;
      });
    },
    [
      drawsKeys,
      keyOrder,
      keys,
      scaleX,
      scaleY,
      isSpline,
      renderScaleY,
      batchedSegments,
      segmentSpans,
      segments,
      promoteNear,
      connected,
      invalidate,
    ],
  );

  const shownKeys = useMemo(() => {
    if (!draggedFrameId || promoted.keys.has(draggedFrameId)) return promoted.keys;
    return new Set([...promoted.keys, draggedFrameId]);
  }, [promoted.keys, draggedFrameId]);
  // A promoted key is mounted by id, as a key of its own on a short row is:
  // the row's frames can briefly leave one out while a drag previews, and a
  // key that unmounted then would take the gesture's pointer capture with it.
  // `DataPoint` looks its frame up by id and draws nothing while it is gone.
  const lastFrames = useRef(new Map<string, SelectionFrame>());
  const promotedFrames = useMemo(() => {
    if (!drawsKeys) return [];
    const shown = frames.filter((frame) => shownKeys.has(frame.id));
    const present = new Set(shown.map((frame) => frame.id));
    for (const id of shownKeys) {
      const last = lastFrames.current.get(id);
      if (!present.has(id) && last) shown.push(last);
    }
    lastFrames.current = new Map(shown.map((frame) => [frame.id, frame]));
    return shown;
  }, [drawsKeys, frames, shownKeys]);
  const promotedSegments = useMemo(
    () => segments.filter((segment) => promoted.segments.has(segment.id)),
    [segments, promoted.segments],
  );

  return (
    <>
      <RowProbe height={height} onPointerMove={handlePointerMove} onPointerDown={handleProbeDown} />
      {drawsKeys && (
        <BatchedKeys
          keys={keys}
          hidden={shownKeys}
          trackRender={trackRender}
          isSpline={isSpline}
          renderScaleY={renderScaleY}
          renderMorphProgress={renderMorphProgress}
        />
      )}
      {drawsKeys && <StampLines keys={keys} height={height} />}
      <BatchedCurve
        segments={batchedSegments}
        trackRender={trackRender}
        verticalAxis={verticalAxis}
        height={height}
        color={segmentColor}
        theme={theme}
        layer={layer}
        emphasized={emphasized && interactiveLayer}
        renderMorphProgress={renderMorphProgress}
      />
      {/* Mounted while the row draws keys, so its mesh outlives the keys in it. */}
      {drawsKeys && renderKeys(promotedFrames)}
      {promotedSegments.length > 0 && renderSegments(promotedSegments)}
    </>
  );
});

const REPLAYED_TYPES = [
  "pointermove",
  "pointerup",
  "pointercancel",
  "click",
  "contextmenu",
  "lostpointercapture",
] as const;

/** A copy of `event` to dispatch again: the same pointer, place, buttons and keys. */
function copyEvent(event: MouseEvent, type = event.type): MouseEvent {
  const init: PointerEventInit = {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: event.clientX,
    clientY: event.clientY,
    screenX: event.screenX,
    screenY: event.screenY,
    button: event.button,
    buttons: event.buttons,
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    metaKey: event.metaKey,
  };
  if (event instanceof PointerEvent) {
    return new PointerEvent(type, {
      ...init,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      isPrimary: event.isPrimary,
      width: event.width,
      height: event.height,
      pressure: event.pressure,
    });
  }
  return new MouseEvent(type, init);
}

/**
 * Hands a press that landed on a batched key or curve to the key or segment
 * of its own mounted for it. A press with no pointer move before it (a tap on
 * a touch screen or with a pen) reaches the row before it is mounted, and a
 * newly mounted key or segment takes the pointer only from the next frame. So the press is held, the
 * events that follow it are held behind it, and once the key has been drawn
 * the press and those events are dispatched again in order, where the key
 * takes them as it would have taken the originals. The events are held from
 * the whole window, since a mouse that leaves the canvas before the replay
 * sends its release elsewhere, and a press replayed without its release would
 * leave the key tracking a press that has ended. Returns a function that
 * drops whatever is still held.
 */
function replayPress(
  target: HTMLElement,
  press: PointerEvent,
  invalidate: () => void,
  done: () => void,
): () => void {
  const held: MouseEvent[] = [];
  let replaying = false;
  let finished = false;
  const hold = (event: Event) => {
    if (replaying) return;
    if (event instanceof PointerEvent && event.pointerId !== press.pointerId) return;
    event.stopImmediatePropagation();
    // The browser's own menu is decided by the original event; cancelling
    // the copy when it is replayed would be too late.
    if (event.type === "contextmenu") event.preventDefault();
    held.push(event as MouseEvent);
  };
  for (const type of REPLAYED_TYPES) window.addEventListener(type, hold, { capture: true });
  const finish = () => {
    if (finished) return;
    finished = true;
    for (const type of REPLAYED_TYPES) window.removeEventListener(type, hold, { capture: true });
    done();
  };
  // The key mounts on the next render; its instance takes the pointer once a
  // frame has drawn it, so wait for that frame and one more.
  invalidate();
  requestAnimationFrame(() => {
    invalidate();
    requestAnimationFrame(() => {
      if (finished) return;
      replaying = true;
      // A pointer already lifted (a tap held behind its press) cannot be
      // captured; the held events that follow carry the rest of the gesture.
      const capture = target.setPointerCapture;
      target.setPointerCapture = (pointerId: number) => {
        try {
          capture.call(target, pointerId);
        } catch {
          // The pointer is no longer active.
        }
      };
      try {
        target.dispatchEvent(copyEvent(press, "pointerdown"));
        for (const event of held) target.dispatchEvent(copyEvent(event));
      } finally {
        target.setPointerCapture = capture;
        replaying = false;
        finish();
      }
    });
  });
  return finish;
}

/**
 * An invisible plane across the row that reports where the pointer is along
 * it, and the presses no key of its own took. It stops only a press it hands
 * to a key, so whatever lies under it gets every other event as though the
 * plane were not there.
 */
const RowProbe = memo(function RowProbe({
  height,
  onPointerMove,
  onPointerDown,
}: {
  height: number;
  onPointerMove: (event: ThreeEvent<PointerEvent>) => void;
  onPointerDown: (event: ThreeEvent<PointerEvent>) => void;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    if (!meshRef.current || !isOrthographicCamera(camera)) return;
    const width = camera.right - camera.left;
    if (width <= 0) return;
    meshRef.current.position.x = (camera.left + camera.right) / 2;
    meshRef.current.scale.x = width;
  });
  return (
    // Behind every layer of the row's data, so a key or segment of its own
    // takes a press before the probe does, and in front of the background.
    <mesh
      ref={meshRef}
      position={[0, 0, PROBE_Z]}
      onPointerMove={onPointerMove}
      onPointerDown={onPointerDown}
    >
      <planeGeometry args={[1, height]} />
      {/* Not drawn; a mesh whose material is not visible still takes the pointer. */}
      <meshBasicMaterial visible={false} />
    </mesh>
  );
});

interface KeyMotion {
  /** The key's y, eased from the previous view's while the view switch morphs. */
  fromY: number;
  toY: number;
  /** The backdrop's scale and its speed, sprung toward the scale its selection gives it. */
  scale: number;
  velocity: number;
  target: number;
}

/** The hexagons of the batch's keys: a backdrop and a fill per key, as `DataPoint` draws them. */
const BatchedKeys = memo(function BatchedKeys({
  keys,
  hidden,
  trackRender,
  isSpline,
  renderScaleY,
  renderMorphProgress,
}: {
  keys: readonly BatchedKey[];
  /** Keys drawn as keys of their own, left out of the batch. */
  hidden: ReadonlySet<string>;
  trackRender: TrackRender;
  isSpline: boolean;
  renderScaleY: (value: number) => number;
  renderMorphProgress: MotionValue<number>;
}) {
  const geometry = useMemo(() => new THREE.CylinderGeometry(...KEY_HEXAGON_ARGS), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  const capacity = Math.max(keys.length * 2, 2);
  const mesh = useMemo(() => {
    const instanced = new THREE.InstancedMesh(geometry, material, capacity);
    // Its instances span the row; the shared geometry's bounds do not.
    instanced.frustumCulled = false;
    // Presses on its keys are found by the row's probe (`BatchedRow`).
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

  const colors = useRef(new Map<string, THREE.Color>());
  const colorOf = (css: string) => {
    let color = colors.current.get(css);
    if (!color) {
      color = new THREE.Color(css);
      colors.current.set(css, color);
    }
    return color;
  };

  // Each key's motion by id, carried from one list of keys to the next.
  const motion = useRef(new Map<string, KeyMotion>());
  const progress = useRef(1);
  const springing = useRef(false);
  const previousRender = useRef(trackRender);

  const place = useCallback(() => {
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const sx = scaleX.get();
    const sy = scaleY.get();
    const p = progress.current;
    let index = 0;
    for (const key of keys) {
      if (!key.hexagon || hidden.has(key.id)) continue;
      const state = motion.current.get(key.id);
      const y = state ? state.fromY + (state.toY - state.fromY) * p : 0;
      const backdrop = state?.scale ?? KEY_BACKDROP_SCALE;
      // Fill before backdrop, as `DataPoint` registers its instances, so
      // overlapping keys cover one another as they do drawn one by one.
      matrix.compose(position.set(key.x, y, key.fillZ), FACING, scale.set(sx, 1, sy));
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, colorOf(key.fill));
      matrix.compose(
        position.set(key.x, y, key.backdropZ),
        FACING,
        scale.set(sx * backdrop, 1, sy * backdrop),
      );
      mesh.setMatrixAt(index + 1, matrix);
      mesh.setColorAt(index + 1, colorOf(key.backdrop));
      index += 2;
    }
    mesh.count = index;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    invalidate();
  }, [keys, hidden, mesh, scaleX, scaleY, invalidate]);

  // A view switch eases each key from where it was to where the new view
  // places it, on the row's morph; any other change moves it at once.
  useLayoutEffect(() => {
    const renderChanged = previousRender.current !== trackRender;
    previousRender.current = trackRender;
    const p = progress.current;
    const next = new Map<string, KeyMotion>();
    for (const key of keys) {
      const toY = isSpline ? renderScaleY(key.value) : 0;
      const target = key.selected ? KEY_SELECTED_BACKDROP_SCALE : KEY_BACKDROP_SCALE;
      const was = motion.current.get(key.id);
      const shownY = was ? was.fromY + (was.toY - was.fromY) * p : toY;
      // A rerun that is not a view switch (the set of keys mounted on their
      // own changed, say) keeps a running morph for a key whose place is
      // unchanged, so the batch does not snap while the promoted keys ease.
      let fromY = toY;
      if (renderChanged) fromY = shownY;
      else if (was && was.toY === toY) fromY = was.fromY;
      next.set(key.id, {
        fromY,
        toY,
        scale: was ? was.scale : target,
        velocity: was ? was.velocity : 0,
        target,
      });
      if (was && was.scale !== target) springing.current = true;
    }
    motion.current = next;
    if (renderChanged) progress.current = renderMorphProgress.get();
    place();
  }, [keys, trackRender, isSpline, renderScaleY, renderMorphProgress, place]);

  useCanvasMotionValueEvent(renderMorphProgress, "change", (value) => {
    progress.current = value;
    place();
  });
  useCanvasMotionValueEvent(scaleX, "change", place);
  useCanvasMotionValueEvent(scaleY, "change", place);

  useFrame((_, delta) => {
    if (!springing.current) return;
    const { stiffness, damping, mass } = BACKDROP_SPRING;
    // Small fixed steps keep the spring stable however long the frame was.
    const steps = Math.max(1, Math.ceil(Math.min(delta, 0.1) / 0.002));
    const dt = Math.min(delta, 0.1) / steps;
    let moving = false;
    for (const state of motion.current.values()) {
      if (state.scale === state.target && state.velocity === 0) continue;
      for (let step = 0; step < steps; step += 1) {
        const force = -stiffness * (state.scale - state.target) - damping * state.velocity;
        state.velocity += (force / mass) * dt;
        state.scale += state.velocity * dt;
      }
      if (Math.abs(state.scale - state.target) < 1e-3 && Math.abs(state.velocity) < 1e-2) {
        state.scale = state.target;
        state.velocity = 0;
      } else {
        moving = true;
      }
    }
    springing.current = moving;
    place();
  });

  return <primitive object={mesh} />;
});

/** One line set per colour and depth: the lines at the batch's keys' stamps. */
const StampLines = memo(function StampLines({
  keys,
  height,
}: {
  keys: readonly BatchedKey[];
  height: number;
}) {
  // A key drawn as a key of its own draws its stamp line too. The batch's
  // copy stays: the two are the same opaque line, so drawing it twice looks
  // the same, and rebuilding the set as the pointer moves would not be free.
  const groups = useMemo(() => {
    const byLook = new Map<string, { color: string; positions: number[] }>();
    const top = height / 2 - 1;
    const bottom = height / -2 + 1;
    for (const key of keys) {
      if (!key.line) continue;
      const look = `${key.line.color}|${key.line.z}`;
      let group = byLook.get(look);
      if (!group) {
        group = { color: key.line.color, positions: [] };
        byLook.set(look, group);
      }
      group.positions.push(key.x, bottom, key.line.z, key.x, top, key.line.z);
    }
    return [...byLook.entries()].map(([look, group]) => ({
      look,
      color: group.color,
      positions: Float32Array.from(group.positions),
    }));
  }, [keys, height]);
  return (
    <>
      {groups.map((group) => (
        <LineSet key={group.look} positions={group.positions} color={group.color} lineWidth={2.5} />
      ))}
    </>
  );
});

/** Disconnected line segments sharing one material, drawn as `TimelineLine` draws a line. */
const LineSet = memo(function LineSet({
  positions,
  color,
  lineWidth,
}: {
  positions: Float32Array;
  color: string;
  lineWidth: number;
}) {
  const geometry = useMemo(() => {
    const next = new LineSegmentsGeometry();
    next.setPositions(positions);
    return next;
  }, [positions]);
  // eslint-disable-next-line react/hook-use-state -- Mounted GPU resources have no setter.
  const [material] = useState(() => new LineMaterial());
  // eslint-disable-next-line react/hook-use-state -- The line keeps its identity across geometry edits.
  const [line] = useState(() => {
    const created = new LineSegments2(geometry, material);
    created.raycast = () => {};
    return created;
  });
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    line.geometry = geometry;
    invalidate();
  }, [line, geometry, invalidate]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <primitive object={line}>
      <primitive
        object={material}
        attach="material"
        color={color}
        resolution={[size.width, size.height]}
        linewidth={lineWidth}
      />
    </primitive>
  );
});

/** A run's points, its segments' joined end to start, as `x, y, z` triples. */
function runPositions(
  segments: readonly Float32Array[],
  z: number,
  into?: Float32Array,
): Float32Array {
  let count = 0;
  segments.forEach((points, index) => {
    count += points.length / 2 - (index > 0 ? 1 : 0);
  });
  const positions = into?.length === count * 3 ? into : new Float32Array(count * 3);
  let offset = 0;
  segments.forEach((points, index) => {
    for (let i = index > 0 ? 2 : 0; i < points.length; i += 2) {
      positions[offset] = points[i];
      positions[offset + 1] = points[i + 1];
      positions[offset + 2] = z;
      offset += 3;
    }
  });
  return positions;
}

interface LineRef {
  geometry: { setPositions: (positions: Float32Array) => void };
}

/**
 * The batch's curve and the area under it: `TransitionSegment`'s line and
 * fill for every segment, joined into one line per run and one mesh.
 */
const BatchedCurve = memo(function BatchedCurve({
  segments,
  trackRender,
  verticalAxis,
  height,
  color,
  theme,
  layer,
  emphasized,
  renderMorphProgress,
}: {
  segments: readonly BatchedSegment[];
  trackRender: TrackRender;
  verticalAxis: VerticalAxis;
  height: number;
  color: string;
  theme: Theme.Light | Theme.Dark;
  layer: LayerBand;
  /** Whether the curve shows its row's emphasis: never on buffer segments. */
  emphasized: boolean;
  renderMorphProgress: MotionValue<number>;
}) {
  const runs = useMemo(() => curveRuns(segments, trackRender), [segments, trackRender]);
  const z = getLayerZ(layer);
  const lineDepth = z - ROW_DEPTH_EPSILON * 0.2;
  const fillDepth = z - ROW_DEPTH_EPSILON * 0.4;
  const bufferColor = useMemo(() => bufferSegmentColor(color, theme), [color, theme]);
  const hoverColor = useMemo(
    () => computeOklabMix(color, theme === Theme.Dark ? "#FFFFFF" : "#000000", 0.4),
    [color, theme],
  );
  const lineWidth = trackRender === TrackRender.Key ? 2.5 : 2;
  const fills = trackRender === TrackRender.Preview || trackRender === TrackRender.Transition;

  // Each segment's points as the previous view drew them, so a view switch,
  // or a change of the spline's vertical axis, eases them as
  // `TransitionSegment` does: only where the point counts match. The row's
  // promoted segments ease their hit lines on the same morph, so the curve
  // must too, or the two part while it runs.
  const previous = useRef<{
    render: TrackRender;
    axis: VerticalAxis;
    points: Map<string, Float32Array>;
  } | null>(null);
  const morph = useRef<Map<string, Float32Array> | null>(null);
  useLayoutEffect(() => {
    const was = previous.current;
    const eases =
      was !== null &&
      (was.render !== trackRender ||
        (trackRender === TrackRender.Spline && was.axis !== verticalAxis));
    morph.current = eases ? was.points : null;
    const points = new Map<string, Float32Array>();
    for (const segment of segments) {
      if (segment.points.length > 0) points.set(segment.id, segment.points);
    }
    previous.current = { render: trackRender, axis: verticalAxis, points };
  }, [segments, trackRender, verticalAxis]);

  const lineRefs = useRef<(LineRef | null)[]>([]);
  const invalidate = useThree((state) => state.invalidate);

  const pointsAt = useCallback(
    (segment: BatchedSegment, progress: number, scratch: Map<string, Float32Array>) => {
      const from = morph.current?.get(segment.id);
      if (!from || from.length !== segment.points.length || progress >= 1) return segment.points;
      let buffer = scratch.get(segment.id);
      if (buffer?.length !== from.length) {
        buffer = new Float32Array(from.length);
        scratch.set(segment.id, buffer);
      }
      for (let i = 0; i < from.length; i += 1) {
        buffer[i] = from[i] + (segment.points[i] - from[i]) * progress;
      }
      return buffer;
    },
    [],
  );
  const scratch = useRef(new Map<string, Float32Array>());

  const runPoints = useMemo(
    () =>
      runs.map((run) => {
        const depth = run.buffer ? fillDepth : lineDepth;
        const positions = runPositions(
          run.segments.map((index) => segments[index].points),
          depth,
        );
        const points: [number, number, number][] = [];
        for (let i = 0; i < positions.length; i += 3) {
          points.push([positions[i], positions[i + 1], positions[i + 2]]);
        }
        return points;
      }),
    [runs, segments, fillDepth, lineDepth],
  );

  const fillGeometry = useMemo(() => {
    if (!fills) return null;
    let vertexCount = 0;
    let quadCount = 0;
    for (const segment of segments) {
      const count = segment.points.length / 2;
      if (segment.buffer || count < 2) continue;
      vertexCount += count * 2;
      quadCount += count - 1;
    }
    if (quadCount === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(new Float32Array(vertexCount * 3), 3),
    );
    const indices = new Uint32Array(quadCount * 6);
    let vertex = 0;
    let offset = 0;
    for (const segment of segments) {
      const count = segment.points.length / 2;
      if (segment.buffer || count < 2) continue;
      for (let i = 0; i < count - 1; i += 1) {
        const top = vertex + i * 2;
        indices.set([top, top + 1, top + 2, top + 1, top + 3, top + 2], offset);
        offset += 6;
      }
      vertex += count * 2;
    }
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    return geometry;
  }, [fills, segments]);
  useEffect(() => () => fillGeometry?.dispose(), [fillGeometry]);

  const update = useCallback(
    (progress: number) => {
      const baseline = -height * 0.4 - Math.abs(height * 0.1);
      runs.forEach((run, index) => {
        const ref = lineRefs.current[index];
        if (!ref) return;
        const depth = run.buffer ? fillDepth : lineDepth;
        ref.geometry.setPositions(
          runPositions(
            run.segments.map((segmentIndex) =>
              pointsAt(segments[segmentIndex], progress, scratch.current),
            ),
            depth,
          ),
        );
      });
      const position = fillGeometry?.getAttribute("position") as THREE.BufferAttribute | undefined;
      if (position) {
        const array = position.array as Float32Array;
        let offset = 0;
        for (const segment of segments) {
          const count = segment.points.length / 2;
          if (segment.buffer || count < 2) continue;
          const points = pointsAt(segment, progress, scratch.current);
          for (let i = 0; i < count; i += 1) {
            array.set(
              [points[i * 2], points[i * 2 + 1], fillDepth, points[i * 2], baseline, fillDepth],
              offset,
            );
            offset += 6;
          }
        }
        position.needsUpdate = true;
      }
      invalidate();
    },
    [runs, segments, fillGeometry, height, fillDepth, lineDepth, pointsAt, invalidate],
  );

  useLayoutEffect(() => {
    update(morph.current ? renderMorphProgress.get() : 1);
  }, [update, renderMorphProgress]);
  useCanvasMotionValueEvent(renderMorphProgress, "change", (progress) => {
    if (!morph.current) return;
    update(progress);
    if (progress >= 1) morph.current = null;
  });

  const runColor = (buffer: boolean) => {
    if (buffer) return bufferColor;
    return emphasized ? hoverColor : color;
  };
  return (
    <>
      {fillGeometry && (
        <mesh geometry={fillGeometry} raycast={() => null}>
          <meshBasicMaterial color={color} transparent opacity={0.5} side={THREE.DoubleSide} />
        </mesh>
      )}
      {runs.map((run, index) => (
        <Line
          key={`${run.buffer ? "buffer" : "line"}:${index}`}
          ref={(ref) => {
            lineRefs.current[index] = ref as unknown as LineRef | null;
          }}
          points={runPoints[index]}
          color={runColor(run.buffer)}
          lineWidth={lineWidth + (!run.buffer && emphasized ? 0.5 : 0)}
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
