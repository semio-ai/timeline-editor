import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  memo,
  useState,
  useCallback,
  useContext,
} from "react";
import { useShallow } from "zustand/shallow";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { Instance, PositionMesh, useCursor } from "@react-three/drei";
import * as THREE from "three";
import { RawValue } from "@semio/data";
import { closestFrame } from "@semio/utils";
import { Theme, useCanvasContextMenu, useTooltipAnchor, useTooltipTrigger } from "@semio/ui";
import { useMotionValue, useSpring, useTransform } from "motion/react";
import type { MotionValue } from "motion";
import { TimelineLine as Line } from "../_internal/timeline-line";
import { TrackRender, LayerBand, VerticalAxisRange } from "../../types";
import {
  useAnimationStore,
  useColors,
  useInvariantScaleX,
  useInvariantScaleY,
  useAltKeyPressed,
  useDragGestures,
} from "../../hooks";
import { createLinearScale } from "../../functions";
import { markerKey, renderMarkersByKey, selectionFramesById } from "../../functions/row-key-index";
import {
  ROW_DEPTH_EPSILON,
  LAYER_BAND_OFFSETS,
  LAYER_BAND_PRIORITY,
  DEFAULT_COLOR,
} from "../../constants";
import { AnimationContext } from "../../context";
import { usePlayer } from "../../hooks/use-player";
import { inSpans, noteAt, useHostCurve } from "../../host-curves";
import { useCanvasMotionValueEvent } from "./shared/redraw";
import { buildKeyMenuItems } from "./context-menus";
import { fadeColor } from "./host-curve";
import {
  KEY_BACKDROP_SCALE,
  KEY_SELECTED_BACKDROP_SCALE,
  keyBackdropColor,
  keyHoverColor,
  keySelectionColor,
} from "./utils/key-look";

type PointerGestureEvent = ThreeEvent<MouseEvent>;

export interface DataPointProps {
  height?: number;
  // ID-based props for data lookup - eliminates stale data issues
  markerId: string;
  sourceRowId: string;
  // Visual props only
  theme?: Theme.Dark | Theme.Light;
  trackRender?: TrackRender;
  verticalBounds?: { min: number; max: number };
  verticalAxisRange?: VerticalAxisRange;
  renderMorphProgress?: MotionValue<number>;
  xTransform?: (stamp: number) => number;
  colorOverride?: string;
  /** Spans where the row's keys are not what plays; a key in one is drawn faded. */
  unused?: [number, number][];
}

export const DataPoint = memo(function DataPoint({
  markerId,
  sourceRowId,
  theme = Theme.Light,
  trackRender = TrackRender.Key,
  height = 36,
  verticalBounds = { min: -18, max: 18 },
  verticalAxisRange,
  renderMorphProgress,
  xTransform,
  colorOverride: colorOverrideProp,
  unused,
}: DataPointProps) {
  // Get fresh data from store, through the row's shared indexes: every key of
  // the row runs this selector on every store change.
  const data = useAnimationStore(
    useShallow((state) => {
      const computed = state.derivedSnapshot?.rows?.[sourceRowId]?.computed;
      return {
        selectionFrame: selectionFramesById(computed?.selection).get(markerId),
        markerLookup: renderMarkersByKey(computed?.render?.markers),
      };
    }),
  );
  const effectiveSelectionFrame = data?.selectionFrame;
  const markerLookup = data.markerLookup;
  const selectionPoints = useMemo(
    () =>
      (effectiveSelectionFrame?.points ?? []).filter(
        (point) =>
          (point.selectable ?? true) &&
          point.layerBand !== LayerBand.ForegroundLocked &&
          point.layerBand !== LayerBand.Background,
      ),
    [effectiveSelectionFrame],
  );
  const points = useMemo(() => {
    if (!effectiveSelectionFrame) return [];
    return effectiveSelectionFrame.points
      .map((point) => {
        const marker = markerLookup.get(markerKey(point.trackKey, point.markerId));
        if (!marker) return null;
        const valueType =
          marker.valueType ?? (typeof marker.value as "number" | "string" | "boolean");
        return {
          id: marker.id,
          trackId: marker.trackId,
          namespaceId: marker.namespaceId,
          instanceId: marker.instanceId,
          animationId: marker.animationId,
          animatableId: marker.animatableId,
          iconCode: marker.iconCode,
          editable: marker.editable,
          selectable: marker.selectable,
          layerBand: marker.layerBand ?? LayerBand.Background,
          muted: marker.muted ?? false,
          type: valueType,
          value: marker.value as RawValue,
        };
      })
      .filter((point): point is NonNullable<typeof point> => Boolean(point));
  }, [effectiveSelectionFrame, markerLookup]);

  const stamp = effectiveSelectionFrame?.stamp ?? 0;
  const renderStamp = useMemo(
    () => (typeof xTransform === "function" ? xTransform(stamp) : stamp),
    [stamp, xTransform],
  );

  const sourceCount = points.length;
  const instanceRefFg = useRef<PositionMesh>(null);
  const instanceRefBg = useRef<PositionMesh>(null);
  const groupRef = useRef<THREE.Group>(null);

  const clickMarker = useAnimationStore(useShallow((state) => state.clickMarker));
  const startDragAction = useAnimationStore(useShallow((state) => state.startDrag));
  const updateDragAction = useAnimationStore(useShallow((state) => state.updateDrag));
  const commitDrag = useAnimationStore(useShallow((state) => state.commitDrag));
  const cancelDrag = useAnimationStore(useShallow((state) => state.cancelDrag));
  const framerate = useAnimationStore(useShallow((state) => state.framerate));
  const playing = usePlayer(useShallow((state) => state.player.running));
  const selectionState = useAnimationStore(useShallow((state) => state.selectionState));

  const unselectedForegroundPoints = points.filter(
    (d) => d.layerBand === LayerBand.ForegroundUnselected,
  );
  const selectedForegroundPoints = points.filter(
    (d) => d.layerBand === LayerBand.ForegroundSelected,
  );
  const backgroundPoints = points.filter((d) => d.layerBand === LayerBand.Background);

  const lockedForegroundPoints = points.filter((d) => d.layerBand === LayerBand.ForegroundLocked);
  const combinedForegroundPoints = useMemo(
    () => [...unselectedForegroundPoints, ...selectedForegroundPoints],
    [unselectedForegroundPoints, selectedForegroundPoints],
  );

  // Track initial drag position to calculate proper delta

  const dragDidMoveRef = useRef<boolean>(false);
  const dragStartPointerRef = useRef<number | null>(null);
  const dragAnchorStampRef = useRef<number | null>(null);

  const selectedInstanceId = selectionState.instanceId;
  const selectedKeypoints = selectionState.keypoints;
  const selectedPoints = useMemo(() => {
    if (!selectedInstanceId) return [];
    return combinedForegroundPoints.filter((point) => {
      if (point.instanceId !== selectedInstanceId) return false;
      const trackSelections = selectedKeypoints.get(point.trackId);
      return trackSelections ? trackSelections.has(point.id) : false;
    });
  }, [combinedForegroundPoints, selectedInstanceId, selectedKeypoints]);

  const isSelected = selectedPoints.length > 0;

  const isReference = useMemo(() => {
    const reference = selectionState.reference;
    return reference?.rowId === sourceRowId && reference?.markerId === markerId;
  }, [selectionState.reference, sourceRowId, markerId]);

  const [isHovered, setIsHovered] = useState(false);
  const note = noteAt(useHostCurve(sourceRowId)?.notes, effectiveSelectionFrame?.stamp ?? NaN);
  const altPressed = useAltKeyPressed();

  const isSpline = trackRender === TrackRender.Spline;
  const visualScaleFactor = verticalAxisRange?.visualScale ?? 1;
  const visualOffset = verticalAxisRange?.visualOffset ?? 0;
  const valueRange = useMemo(() => {
    if (!isSpline) {
      return { min: 0, max: 0, span: 0 };
    }
    const span = Math.max(height * visualScaleFactor, 1);
    const halfSpan = span / 2;
    return {
      min: -halfSpan + visualOffset,
      max: halfSpan + visualOffset,
      span,
    };
  }, [height, isSpline, visualScaleFactor, visualOffset]);
  const valueRangeMin = valueRange.min;
  const valueRangeMax = valueRange.max;
  const valueRangeSpan = valueRange.span;
  const linearScale = useMemo(() => {
    if (!isSpline) {
      return () => 0;
    }
    const domainMin = verticalBounds.min;
    const domainMax = verticalBounds.max;
    const domainSpan = domainMax - domainMin;
    if (!Number.isFinite(domainSpan) || domainSpan === 0) {
      return () => (valueRangeMin + valueRangeMax) / 2;
    }
    return createLinearScale([domainMin, domainMax], [valueRangeMin, valueRangeMax]);
  }, [isSpline, verticalBounds.min, verticalBounds.max, valueRangeMin, valueRangeMax]);
  const pixelRangeY = isSpline ? Math.max(valueRangeSpan, 1) : undefined;
  const dragValueScale = useMemo(() => {
    if (!isSpline) return undefined;
    const domainMin = verticalBounds.min;
    const domainMax = verticalBounds.max;
    const domainSpan = domainMax - domainMin;
    if (!Number.isFinite(domainSpan) || domainSpan === 0) {
      return undefined;
    }
    return {
      domain: [domainMin, domainMax] as [number, number],
      clamp: true,
    };
  }, [isSpline, verticalBounds.min, verticalBounds.max]);

  const rawInitial: number = useMemo(() => {
    if (sourceCount !== 1) return 0;
    if (!points[0] || (points[0].type !== "number" && points[0].type !== "boolean")) return 0;
    if (points.length !== 1) return 0;
    const point = points[0];
    if (typeof point.value !== "number") return 0;

    return point.value;
  }, [sourceCount, points]);

  const initialValue = linearScale(rawInitial);

  const yPosition = useMotionValue(trackRender === TrackRender.Spline ? initialValue : 0);
  const fallbackMorphProgress = useMotionValue(1);
  const morphProgress = renderMorphProgress ?? fallbackMorphProgress;
  const prevRenderRef = useRef(trackRender);
  const fromRef = useRef(yPosition.get());
  const toRef = useRef(yPosition.get());

  const gl = useThree((s) => s.gl);
  // Only animate marker position when switching render modes; data changes update immediately.
  useLayoutEffect(() => {
    const target = trackRender === TrackRender.Spline ? initialValue : 0;
    const renderChanged = prevRenderRef.current !== trackRender;
    if (renderChanged) {
      fromRef.current = yPosition.get();
      toRef.current = target;
    } else {
      fromRef.current = target;
      toRef.current = target;
      yPosition.set(target);
    }
    prevRenderRef.current = trackRender;
  }, [initialValue, trackRender, yPosition]);

  useCanvasMotionValueEvent(morphProgress, "change", (progress) => {
    const from = fromRef.current;
    const to = toRef.current;
    yPosition.set(from + (to - from) * progress);
  });

  // Determine rendering behavior for TrackRender.Key based on point selectability
  const hasSelectedForegroundPoints = selectedPoints.length > 0;
  const hasUnselectedForegroundPoints = combinedForegroundPoints.length - selectedPoints.length > 0;
  const hasBackgroundPoints = backgroundPoints.length > 0;

  // Color resolution: exclude muted points so their color doesn't bleed into group markers.
  // Each tier (selected > unselected > locked > background) resolves color independently.
  const highestPriorityIds = useMemo(() => {
    const unmutedSelected = selectedForegroundPoints.filter((p) => !p.muted);
    if (unmutedSelected.length > 0) {
      return unmutedSelected.map((point) => point.trackId);
    }
    const unmutedUnselected = unselectedForegroundPoints.filter((p) => !p.muted);
    if (unmutedUnselected.length > 0) {
      return unmutedUnselected.map((point) => point.trackId);
    }
    // All foreground points are muted — fall back to all IDs (colorOverride will grey them)
    if (selectedForegroundPoints.length > 0) {
      return selectedForegroundPoints.map((point) => point.trackId);
    }
    if (unselectedForegroundPoints.length > 0) {
      return unselectedForegroundPoints.map((point) => point.trackId);
    }
    return [];
  }, [selectedForegroundPoints, unselectedForegroundPoints]);

  // Show line for: background points, locked foreground points, or non-Key render modes
  const hasLockedForegroundPoints = lockedForegroundPoints.length > 0;
  const shouldShowLineForKey =
    trackRender === TrackRender.Key && (hasBackgroundPoints || hasLockedForegroundPoints);

  const lockedLineIds = useMemo(() => {
    const unmuted = lockedForegroundPoints.filter((p) => !p.muted);
    return unmuted.length > 0
      ? unmuted.map((point) => point.trackId)
      : lockedForegroundPoints.map((point) => point.trackId);
  }, [lockedForegroundPoints]);

  const allForegroundMuted = useMemo(() => {
    const allFg = [...selectedForegroundPoints, ...unselectedForegroundPoints];
    return allFg.length > 0 && allFg.every((p) => p.muted);
  }, [selectedForegroundPoints, unselectedForegroundPoints]);

  const baseColorFromTracks = useColors(highestPriorityIds);
  const lockedLineColor = useColors(lockedLineIds);

  // A key where the row's keys are not what plays is drawn faded, as its curve is.
  const colorOverride =
    colorOverrideProp ??
    (inSpans(unused, stamp)
      ? fadeColor(allForegroundMuted ? DEFAULT_COLOR : baseColorFromTracks, theme)
      : undefined);
  const baseColor = colorOverride ?? (allForegroundMuted ? DEFAULT_COLOR : baseColorFromTracks);

  // Line color resolution:
  // - Preview/Transition modes: lines mirror the hexagon, use foreground color
  // - Key mode with locked foreground points: use locked track color (grey if all muted)
  // - Key mode with only background points: always grey (inactive instance)
  const lineColor = useMemo(() => {
    if (colorOverride) return colorOverride;
    if (RENDERS_WITH_LINES.includes(trackRender)) {
      // Preview/Transition: line mirrors hexagon color
      return allForegroundMuted ? DEFAULT_COLOR : baseColorFromTracks;
    }
    if (hasLockedForegroundPoints) {
      const allLockedMuted = lockedForegroundPoints.every((p) => p.muted);
      return allLockedMuted ? DEFAULT_COLOR : lockedLineColor;
    }
    // Background points → always grey
    return DEFAULT_COLOR;
  }, [
    colorOverride,
    trackRender,
    allForegroundMuted,
    baseColorFromTracks,
    hasLockedForegroundPoints,
    lockedForegroundPoints,
    lockedLineColor,
  ]);

  const baseBackdropColor = useMemo(() => keyBackdropColor(baseColor, theme), [baseColor, theme]);
  const hoverColor = useMemo(() => keyHoverColor(baseColor, theme), [baseColor, theme]);
  const selectionColor = useMemo(() => keySelectionColor(baseColor, theme), [baseColor, theme]);

  const showsLine = RENDERS_WITH_LINES.includes(trackRender) || shouldShowLineForKey;
  // Show hexagon only for unlocked foreground points
  const shouldShowHexagon = combinedForegroundPoints.length > 0;

  const fillIndex = useMotionValue(getFillIndex(isHovered, isSelected, isReference));
  const backdropIndex = useMotionValue(getBackdropIndex(isSelected, isReference));

  const fillColor = useTransform(fillIndex, [0, 0.5, 1], [baseColor, hoverColor, selectionColor]);

  const backdropColor = useTransform(
    backdropIndex,
    [0, 0.5, 1],
    [baseBackdropColor, baseColor, selectionColor],
  );

  useEffect(() => {
    fillIndex.set(getFillIndex(isHovered, isSelected, isReference));
  }, [fillIndex, isHovered, isSelected, isReference]);

  useEffect(() => {
    backdropIndex.set(getBackdropIndex(isSelected, isReference));
  }, [backdropIndex, isSelected, isReference]);

  useCursor(isHovered, "pointer", "auto", gl.domElement);

  // Key-specific context menu — pass this marker's track IDs for "Select All in Track"
  const animationStore = useContext(AnimationContext);
  const markerTrackKeys = useMemo(() => [...new Set(points.map((p) => p.trackId))], [points]);
  const { onContextMenu: keyContextMenu } = useCanvasContextMenu({
    items: (ctx) =>
      buildKeyMenuItems(
        ctx,
        animationStore,
        markerTrackKeys,
        animationStore && !playing && combinedForegroundPoints.length > 0
          ? {
              rowId: sourceRowId,
              entries: (
                animationStore.getState().instancedTrackSources[sourceRowId]?.data ?? []
              ).map(({ trackId, namespaceId, instanceId }) => ({
                trackId,
                namespaceId,
                instanceId,
              })),
              stamp: renderStamp,
              atKey: true,
            }
          : undefined,
      ),
  });

  const bgScale = useSpring(isSelected ? KEY_SELECTED_BACKDROP_SCALE : KEY_BACKDROP_SCALE, {
    stiffness: 300,
    damping: 20,
    mass: 0.5,
  });

  useEffect(() => {
    bgScale.set(isSelected ? KEY_SELECTED_BACKDROP_SCALE : KEY_BACKDROP_SCALE);
  }, [isSelected, bgScale]);

  const scaleX = useInvariantScaleX();
  const scaleY = useInvariantScaleY();

  // Update the fill color when it changes
  useCanvasMotionValueEvent(fillColor, "change", (c) => {
    if (instanceRefFg.current) {
      if ("color" in instanceRefFg.current) {
        instanceRefFg.current.color.set(c);
      }
    }
  });

  // Update the backdrop color when it changes
  useCanvasMotionValueEvent(backdropColor, "change", (c) => {
    if (instanceRefBg.current) {
      if ("color" in instanceRefBg.current) {
        instanceRefBg.current.color.set(c);
      }
    }
  });

  // Set the y position of the instances based on the yPosition spring
  useCanvasMotionValueEvent(yPosition, "change", (y) => {
    if (instanceRefFg.current && instanceRefBg.current) {
      instanceRefFg.current.position.y = y;
      instanceRefBg.current.position.y = y;
    }
  });

  // Update the scale to be invariant to zoom level (both X and Y axes)
  useCanvasMotionValueEvent(scaleX, "change", (s) => {
    if (instanceRefFg.current && instanceRefBg.current) {
      instanceRefFg.current.scale.x = s;
      instanceRefBg.current.scale.x = s * bgScale.get();
    }
  });

  useCanvasMotionValueEvent(scaleY, "change", (sy) => {
    if (instanceRefFg.current && instanceRefBg.current) {
      instanceRefFg.current.scale.z = sy;
      instanceRefBg.current.scale.z = bgScale.get() * sy;
    }
  });

  useCanvasMotionValueEvent(bgScale, "change", (s) => {
    if (instanceRefBg.current) {
      instanceRefBg.current.scale.x = scaleX.get() * s;
      instanceRefBg.current.scale.z = s * scaleY.get();
    }
  });

  const computeDragStamp = useCallback(
    (pointerX: number, modifierAlt: boolean) => {
      // pointerX is now in ms (unbounded)
      const timelinePointer = pointerX;
      const anchorTimeline = dragAnchorStampRef.current ?? renderStamp;
      const startPointer = dragStartPointerRef.current ?? timelinePointer;
      const raw = anchorTimeline + (timelinePointer - startPointer);
      if (modifierAlt || !framerate || framerate <= 0) {
        return { raw, snapped: undefined };
      }
      const snapped = closestFrame(raw, framerate);
      return { raw, snapped };
    },
    [framerate, renderStamp],
  );

  const dragHandlers = useDragGestures({
    disabled: playing,
    dragOptions: {
      preventScroll: true,
      filterTaps: true,
      pointer: { touch: false },
    },
    pixelRangeY,
    onDrag2D: ({ x, normalizedValueDelta, alt, shift, meta }) => {
      if (!isSpline) return;
      const resolved = computeDragStamp(x, alt || altPressed);
      updateDragAction({
        normalizedValueDelta,
        normalizedStamp: {
          current: resolved.raw,
          snapped: resolved.snapped,
        },
        modifiers: { alt, shift, meta },
      });
    },
    onDragStart: (_position) => {
      // Drag gesture has begun — start drag here, not on pointer down
      dragDidMoveRef.current = false;
      dragStartPointerRef.current = _position;
      dragAnchorStampRef.current = renderStamp;
      if (!isSelected && selectionPoints.length > 0) {
        clickMarker(selectionPoints, sourceRowId, markerId, false, false);
      }

      startDragAction({
        axis: isSpline ? "both" : "horizontal",
        markerId,
        rowId: sourceRowId,
        ...(dragValueScale ? { valueScale: dragValueScale } : {}),
      });
    },
    onDrag: (position, altKey) => {
      dragDidMoveRef.current = true;

      const resolved = computeDragStamp(position, altKey || altPressed);

      updateDragAction({
        normalizedStamp: {
          current: resolved.raw,
          snapped: resolved.snapped,
        },
        modifiers: {
          alt: altKey || altPressed,
          shift: false,
          meta: false,
        },
      });
    },
    onDragEnd: () => {
      if (!dragDidMoveRef.current) {
        cancelDrag();
        return;
      }

      commitDrag();
      dragDidMoveRef.current = false;
      dragStartPointerRef.current = null;
      dragAnchorStampRef.current = null;
    },
  });

  const handlePointerDown = useCallback(
    (event: PointerGestureEvent) => {
      event.stopPropagation();
      // Only start drag tracking for left-click; right-click opens context menu
      if (event.button !== 0) return;
      dragDidMoveRef.current = false;
      dragStartPointerRef.current = null;
      dragAnchorStampRef.current = null;

      // Allow pointer down even when no foreground points are present; drag start is handled in onDragStart
      dragHandlers.onPointerDown?.(event);
    },
    [dragHandlers],
  );

  const handlePointerMove = useCallback(
    (event: PointerGestureEvent) => {
      dragHandlers.onPointerMove?.(event);
    },
    [dragHandlers],
  );

  const handlePointerUp = useCallback(
    (event: PointerGestureEvent) => {
      const didDrag = dragDidMoveRef.current;
      dragHandlers.onPointerUp?.(event);
      // Handle selection here so drag gestures don't swallow clicks or fall through to row handlers.
      event.stopPropagation();
      // Right-click: only select if the clicked key isn't already in the selection
      // (preserves multi-selection when right-clicking a selected key)
      if (event.button !== 0) {
        if (!isSelected && selectionPoints.length > 0) {
          clickMarker(selectionPoints, sourceRowId, markerId, false, false);
        }
        return;
      }
      if (didDrag) return;
      if (playing) return;
      if (points.length === 0 || selectionPoints.length === 0) return;

      clickMarker(
        selectionPoints,
        sourceRowId,
        markerId,
        event.shiftKey,
        event.metaKey || event.ctrlKey,
      );
    },
    [
      clickMarker,
      dragHandlers,
      isSelected,
      markerId,
      playing,
      points.length,
      selectionPoints,
      sourceRowId,
    ],
  );

  const handlePointerCancel = useCallback(
    (event: PointerGestureEvent) => {
      dragHandlers.onPointerCancel?.(event);
      dragDidMoveRef.current = false;
      cancelDrag();
      dragStartPointerRef.current = null;
      dragAnchorStampRef.current = null;
    },
    [dragHandlers, cancelDrag],
  );

  // A key under the pointer emphasizes its row, as its line does. A key that
  // goes away under the pointer, deleted or merged, gets no pointer out, so it
  // releases the row's emphasis as it goes.
  const setEmphasis = useAnimationStore((state) => state.setEmphasis);
  const releaseEmphasis = useAnimationStore((state) => state.releaseEmphasis);
  const emphasizingRef = useRef(false);
  useEffect(
    () => () => {
      if (emphasizingRef.current) releaseEmphasis(sourceRowId);
    },
    [releaseEmphasis, sourceRowId],
  );
  const handlePointerOver = useCallback(
    (event: PointerGestureEvent) => {
      event.stopPropagation();
      if (!hasSelectedForegroundPoints && !hasUnselectedForegroundPoints) return;
      setIsHovered(true);
      emphasizingRef.current = true;
      setEmphasis(sourceRowId);
    },
    [hasSelectedForegroundPoints, hasUnselectedForegroundPoints, setEmphasis, sourceRowId],
  );

  const handlePointerOut = useCallback(
    (event: PointerGestureEvent) => {
      event.stopPropagation();
      setIsHovered(false);
      emphasizingRef.current = false;
      releaseEmphasis(sourceRowId);
    },
    [releaseEmphasis, sourceRowId],
  );

  // A key that stays mounted while its hexagon stops drawing (its frame drops
  // out of a drag's preview, say) loses the instance the pointer was over, so
  // it never hears the pointer leave. It lets go of the hover itself, as it
  // would by unmounting, or the hover shows again when the hexagon returns.
  useEffect(() => {
    if (shouldShowHexagon || !isHovered) return;
    setIsHovered(false);
    if (emphasizingRef.current) {
      emphasizingRef.current = false;
      releaseEmphasis(sourceRowId);
    }
  }, [shouldShowHexagon, isHovered, releaseEmphasis, sourceRowId]);

  const handleClick = useCallback((event: PointerGestureEvent) => {
    // Stop click bubbling to line/row handlers; selection is handled on pointer up.
    event.stopPropagation();
  }, []);

  const resolvedBand = useMemo(() => {
    const allPoints = hasBackgroundPoints
      ? [...combinedForegroundPoints, ...backgroundPoints]
      : combinedForegroundPoints;
    if (allPoints.length === 0) {
      return LayerBand.Background;
    }
    return allPoints.reduce((current, point) => {
      const band = point.layerBand ?? LayerBand.Background;
      return LAYER_BAND_PRIORITY[band] > LAYER_BAND_PRIORITY[current] ? band : current;
    }, LayerBand.Background);
  }, [combinedForegroundPoints, backgroundPoints, hasBackgroundPoints]);

  // Early return if data not found
  if (!effectiveSelectionFrame) return null;

  const foregroundBand =
    resolvedBand === LayerBand.Background ? LayerBand.ForegroundUnselected : resolvedBand;
  const foregroundZ = LAYER_BAND_OFFSETS[foregroundBand];

  const backplateDepth = foregroundZ - ROW_DEPTH_EPSILON * 0.2;
  const fillDepth = foregroundZ + ROW_DEPTH_EPSILON * 0.2;
  // Line depth: use the highest-priority band among the points that actually render as lines
  // (locked foreground or background), not the hexagon band.
  const lineBand = hasLockedForegroundPoints
    ? LayerBand.ForegroundLocked
    : hasBackgroundPoints
      ? LayerBand.Background
      : foregroundBand;
  const lineDepth = LAYER_BAND_OFFSETS[lineBand] + ROW_DEPTH_EPSILON * 0.1;
  let resolvedYPosition = 0;
  if (trackRender === TrackRender.Spline) {
    resolvedYPosition = yPosition.get();
  }

  return (
    <group
      ref={groupRef as any}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
      onClick={handleClick}
      onContextMenu={keyContextMenu}
    >
      {shouldShowHexagon && (
        <>
          <Instance
            ref={instanceRefFg}
            position={[renderStamp, resolvedYPosition, fillDepth]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[scaleX.get(), 1, scaleY.get()]}
            userData={{ selectionRole: "marker", markerId, sourceRowId }}
            // eslint-dissable-next-line
            color={fillColor.get()}
          />
          {/* Render a darker hexagon in the background */}
          <Instance
            ref={instanceRefBg}
            position={[renderStamp, resolvedYPosition, backplateDepth]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[scaleX.get() * bgScale.get(), 1, bgScale.get() * scaleY.get()]}
            userData={{ selectionRole: "marker", markerId, sourceRowId }}
            // eslint-dissable-next-line
            color={backdropColor.get()}
          />
        </>
      )}
      {note && shouldShowHexagon && (
        <KeyNote
          id={`key-note-${sourceRowId}-${markerId}`}
          text={note}
          position={[renderStamp, resolvedYPosition, fillDepth]}
          showing={isHovered && !playing}
        />
      )}
      {/* A vertical line at the stamp, created only where the view shows it:
          each is a line and material of its own, and a row can hold hundreds. */}
      {showsLine && (
        <Line
          points={[
            [renderStamp, height / -2 + 1, lineDepth],
            [renderStamp, height / 2 - 1, lineDepth],
          ]}
          color={lineColor}
          lineWidth={2.5}
          raycast={() => null}
          // Lines are non-interactive when showing unselectable points
        />
      )}
    </group>
  );
});

/**
 * The host's note on a key, shown above it while the pointer rests there. The
 * anchor is a small box at the key that takes no pointer, so the tooltip sits
 * on the key rather than on its row-high line.
 */
function KeyNote({
  id,
  text,
  position,
  showing,
}: {
  id: string;
  text: string;
  position: [number, number, number];
  showing: boolean;
}) {
  const content = useMemo(
    // Inline, with the padding the UI package's own tooltip has, so it holds
    // whatever stylesheet the host page builds.
    () => (
      <div data-key-note style={{ whiteSpace: "pre-line", maxWidth: "18rem", padding: "2px 8px" }}>
        {text}
      </div>
    ),
    [text],
  );
  const { ref, anchorId } = useTooltipAnchor({ id, content, side: "top" });
  const { show, hide } = useTooltipTrigger(anchorId, { showDelay: 350 });
  useEffect(() => {
    if (showing) show();
    else hide();
  }, [showing, show, hide]);
  return (
    <mesh ref={ref as any} position={position} visible={false} raycast={() => null}>
      <boxGeometry args={[8, 8, 0.01]} />
    </mesh>
  );
}

const RENDERS_WITH_LINES = [TrackRender.Preview, TrackRender.Transition];

function getFillIndex(isHovered: boolean, isSelected: boolean, isReference: boolean): number {
  if (isReference) return 1;
  if (isSelected) return 0;
  if (isHovered) return 0.5;
  return 0;
}

function getBackdropIndex(isSelected: boolean, isReference: boolean): number {
  if (isReference) return 0.5;
  if (isSelected) return 1;
  return 0;
}
