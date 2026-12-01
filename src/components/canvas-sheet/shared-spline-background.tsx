import { memo, useMemo } from "react";
import { useShallow } from "zustand/shallow";
import { Theme } from "@semio/ui";
import { uniq } from "lodash";
import { useAnimationStore, useColors } from "../../hooks";
import { Z } from "../../constants";
import { violationSelection, type ViolationSelection } from "../../functions/violation-types";
import { AnimationData, ViolationVisibility } from "../../store-types";
import { worldStampOf } from "../../functions/compute-instance-time";
import { FrustumBackground } from "./frustum-background";
import { ViolationRenderer } from "./violation-renderer";

export interface SharedSplineBackgroundProps {
  sourceRowId: string; // Settings for the animation instance
  height?: number;
  yOffset?: number;
  baseZ?: number;
  theme?: Theme.Light | Theme.Dark;
}

export const SharedSplineBackground = memo(function SharedSplineBackground({
  sourceRowId,
  height = 36,
  yOffset = 0,
  baseZ = 0,
  theme = Theme.Light,
}: SharedSplineBackgroundProps) {
  const sourceRow = useAnimationStore(
    useShallow((state: AnimationData) => state.instancedTrackSources[sourceRowId]),
  );
  const computedData = useAnimationStore(
    useShallow((state: AnimationData) => state.derivedSnapshot?.rows?.[sourceRowId]?.computed),
  );
  const violationVisibility = useAnimationStore(
    useShallow(
      (state: AnimationData) =>
        state.preferences.violationVisibility ?? ViolationVisibility.Visible,
    ),
  );
  const selectionState = useAnimationStore(
    useShallow((state: AnimationData) => state.selectionState),
  );
  const violationSelectionShown = useMemo<ViolationSelection | undefined>(
    () =>
      violationVisibility === ViolationVisibility.Selection
        ? violationSelection(selectionState)
        : undefined,
    [violationVisibility, selectionState],
  );
  const trackIds = uniq(sourceRow?.data.map((d) => d.trackId) || []);
  // The row's stamps are in the time it was built in.
  const rowTime = computedData?.time;
  const xTransform = useMemo(() => (stamp: number) => worldStampOf(rowTime, stamp), [rowTime]);

  const color = useColors(trackIds);

  if (!sourceRow || !computedData) return null;

  return (
    <group position={[0, yOffset, baseZ]}>
      {/* Render violations */}
      {violationVisibility !== ViolationVisibility.Hidden && (
        <ViolationRenderer
          violationSet={computedData.violationSet}
          theme={theme}
          height={height - 1}
          trackY
          xTransform={xTransform}
          sourceRowId={sourceRowId}
          selection={violationSelectionShown}
        />
      )}

      {/* Render a background for the Active region, and the General Background */}
      {trackIds.length > 0 && (
        <FrustumBackground color={color} height={height - 1} z={Z.Background} emphasis={false} />
      )}
    </group>
  );
});
