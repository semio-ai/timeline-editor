import { memo, useContext, useState, useEffect, useMemo } from "react";
import { useShallow } from "zustand/shallow";
import { Theme, useTooltipAnchor } from "@semio/ui";
import { MotionValue, useSpring } from "motion/react";
import { useAnimationStore, useColors, useDiagonalMaterial } from "../../hooks";
import { LayerBand, Violation, ViolationSet } from "../../types";
import { ViolationPopover } from "../violation-panel";
import { AnimationContext } from "../../context";
import {
  VIOLATION_BAND_NAME,
  inViolationSelection,
  shownViolationSegments,
  type ViolationSelection,
} from "../../functions/violation-types";
import {
  BAND_FILL_OPACITY,
  BAND_STRIPE_OPACITY,
  salientColor,
  salientOpacity,
} from "../../functions/violation-salience";
import { ViolationSalience } from "../../store-types";
import { Z } from "../../constants";

// Renders a single violation segment as a mesh
const ViolationSegment = memo(function ViolationSegment({
  segment,
  violations,
  height = 36,
  theme = Theme.Light,
  yOffset = new MotionValue(0),
  measureFromBottom = false,
  trackY = false,
  activeAnimationId,
  layer = LayerBand.Background,
  globalOpacityMV,
  xTransform,
  sourceRowId,
  selection,
  salience = ViolationSalience.Medium,
}: {
  segment: {
    id: string;
    stampRange: { start: number; end: number };
    violations: string[];
  };
  yOffset: MotionValue<number>;
  violations: Record<string, Violation>;
  height?: number;
  theme?: Theme.Light | Theme.Dark;
  measureFromBottom?: boolean;
  trackY?: boolean;
  activeAnimationId?: string;
  layer?: LayerBand;
  globalOpacityMV?: MotionValue<number>;
  xTransform?: (stamp: number) => number;
  sourceRowId: string;
  selection?: ViolationSelection;
  salience?: ViolationSalience;
}) {
  const [hovered, setHovered] = useState(false);

  // Unique per source row + segment, so the same violation in different rows gets separate anchors
  const tooltipId = `violation-${sourceRowId}-${segment.id}`;

  // The tooltip host can draw the popover outside the store's provider, so
  // the popover is handed the store this band reads (`ViolationPopover`).
  const store = useContext(AnimationContext);
  // Memoize panel JSX so unrelated re-renders (hover toggles) don't churn
  // useTooltipAnchor's content-update effect.
  const tooltipContent = useMemo(
    () =>
      store ? (
        <ViolationPopover
          store={store}
          segment={segment}
          violations={violations}
          selection={selection}
        />
      ) : null,
    [store, segment, violations, selection],
  );

  // 3D overlay setup — click to reveal violation details.
  // Group all violations together so overlapping segments (e.g. tracks vs timeline)
  // only show the highest-priority one.
  const {
    ref: meshRef,
    anchorId: _anchorId,
    onClick: toggleViolation,
    onPointerMove,
    onPointerLeave,
  } = useTooltipAnchor({
    id: tooltipId,
    content: tooltipContent,
    side: "top",
    axis: trackY ? "both" : "x",
    mode: "click",
    group: `violation-${segment.id}`,
    priority:
      layer === LayerBand.ForegroundSelected ? 2 : layer === LayerBand.ForegroundUnselected ? 1 : 0,
  });

  // Get all track IDs involved in this segment. In Selection mode the
  // surfaced color matches the popover — restricted to the selection — so the
  // stripe and the popover header agree. An entity's own violation has no
  // track, and its band takes the default colour.
  const trackIds = useMemo(
    () =>
      Array.from(
        new Set(
          segment.violations
            .map((id) => violations[id])
            .filter((violation) => violation.instanceId === activeAnimationId)
            .filter((violation) => !selection || inViolationSelection(violation, selection))
            .flatMap((violation) => (violation.trackId === undefined ? [] : [violation.trackId])),
        ),
      ),
    [segment.violations, violations, activeAnimationId, selection],
  );
  const trackColor = useColors(trackIds);
  // Salience scales the band's opacities and, for High, keeps its colour
  // clear of the background (`violation-salience.ts`).
  const color = useMemo(
    () => salientColor(trackColor, salience, theme),
    [trackColor, salience, theme],
  );
  const stripeOpacity = salientOpacity(BAND_STRIPE_OPACITY[layer], salience);

  // Create diagonal material using the hook with theme-aware properties
  const diagonalMaterial = useDiagonalMaterial({
    color,
    opacity: Math.min(1, stripeOpacity + (hovered ? 0.2 : 0.0)),
    baselineOpacity: salientOpacity(BAND_FILL_OPACITY[layer], salience),
    stripeWidth: 8.0,
    stripeSpacing: 16.0,
    theme,
    yOffset,
    useHighlight: theme === Theme.Dark, // Keep your existing logic
    measureFromBottom,
    globalOpacityMV,
  });

  const bandData = useMemo(
    () => ({
      violationTypes: [...new Set(segment.violations.map((id) => violations[id]?.type))].filter(
        Boolean,
      ),
    }),
    [segment.violations, violations],
  );

  // Geometry: width = end - start, centered at (start + end)/2
  const start = segment.stampRange.start;
  const end = segment.stampRange.end;
  const xStart = typeof xTransform === "function" ? xTransform(start) : start;
  const xEnd = typeof xTransform === "function" ? xTransform(end) : end;
  const width = Math.abs(xEnd - xStart);
  const x = (xStart + xEnd) / 2;
  const y = 0;

  return (
    <>
      <mesh
        ref={meshRef as any}
        name={VIOLATION_BAND_NAME}
        userData={bandData}
        position={[x, y, Z.Violations]}
        material={diagonalMaterial as any}
        onClick={(e) => {
          e.stopPropagation();
          toggleViolation?.(e);
        }}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => {
          setHovered(false);
          onPointerLeave?.();
        }}
        onPointerMove={onPointerMove}
      >
        <planeGeometry args={[width, height]} />
      </mesh>
      {/* A High band's 1 px solid edge along its top and bottom; it takes no clicks. */}
      {salience === ViolationSalience.High &&
        [height / 2 - 0.5, -height / 2 + 0.5].map((edgeY) => (
          <mesh key={edgeY} position={[x, y + edgeY, Z.Violations + 1]} raycast={() => null}>
            <planeGeometry args={[width, 1]} />
            <meshBasicMaterial
              color={color}
              transparent
              opacity={stripeOpacity}
              depthWrite={false}
            />
          </mesh>
        ))}
    </>
  );
});

export interface ViolationRendererProps {
  violationSet: ViolationSet;
  height?: number;
  theme?: Theme.Light | Theme.Dark;
  yOffset?: MotionValue<number>;
  measureFromBottom?: boolean;
  trackY?: boolean;
  layer?: LayerBand;
  xTransform?: (stamp: number) => number;
  /** Source row ID that owns this renderer — used to generate unique overlay anchor IDs. */
  sourceRowId: string;
  /**
   * When provided, only segments with a violation the selection covers are
   * rendered (`inViolationSelection`). Leave undefined to render every
   * segment.
   */
  selection?: ViolationSelection;
}

export const ViolationRenderer = memo(function ViolationRenderer({
  violationSet,
  height = 36,
  theme = Theme.Light,
  yOffset = new MotionValue(0),
  measureFromBottom = false,
  trackY = false,
  layer = LayerBand.Background,
  xTransform,
  sourceRowId,
  selection,
}: ViolationRendererProps) {
  const activeAnimationId = useAnimationStore(
    useShallow((state) => state.selectionState.instanceId),
  );

  const globalOpacityMV = useSpring(0, { visualDuration: 0.3, damping: 30 });

  useEffect(() => {
    const t = setTimeout(() => globalOpacityMV.set(1), 50);
    return () => clearTimeout(t);
  }, [globalOpacityMV]);

  const hiddenTypes = useAnimationStore(
    useShallow((state) => state.preferences.hiddenViolationTypes),
  );

  const visibleSegments = useMemo(
    () => shownViolationSegments(violationSet, new Set(hiddenTypes ?? []), selection),
    [violationSet, selection, hiddenTypes],
  );
  const salience = useAnimationStore(
    useShallow((state) => state.preferences.violationSalience ?? ViolationSalience.Medium),
  );

  return (
    <>
      {visibleSegments.map((segment) => (
        <ViolationSegment
          key={segment.id}
          segment={segment}
          violations={violationSet.violations}
          height={height}
          theme={theme}
          yOffset={yOffset}
          measureFromBottom={measureFromBottom}
          trackY={trackY}
          activeAnimationId={activeAnimationId ?? undefined}
          layer={layer}
          globalOpacityMV={globalOpacityMV}
          xTransform={xTransform}
          sourceRowId={sourceRowId}
          selection={selection}
          salience={salience}
        />
      ))}
    </>
  );
});
