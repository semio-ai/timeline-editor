import { memo, useMemo } from "react";
import { Icon, StaticIcon, Size, Tooltip } from "@semio/ui";
import { useShallow } from "zustand/shallow";
import { useAnimationStore } from "../../hooks";
import { ViolationVisibility } from "../../store-types";
import { VIOLATION_TYPE_LABELS } from "../../functions/violation-types";
import type { ViolationType } from "../../types";

/**
 * The marker a track row carries when its tracks have a violation the
 * timeline shows: of a kind Types keeps, on a row Visibility shows bands on
 * (every row for Always, a row with a selected track for Selected Tracks, none
 * for Never). It takes the row's colour; every violation is a hard limit's,
 * so all draw one glyph. Its tooltip names how many violations and of which
 * kinds. Nothing for a row without one.
 */
export const ViolationMarker = memo(function ViolationMarker({
  sourceRowId,
  trackIds,
  color,
}: {
  sourceRowId: string;
  /** The row's tracks, for Selected Tracks. */
  trackIds: readonly string[];
  color: string;
}) {
  const { violations, hiddenTypes, visibility, keypointSelection } = useAnimationStore(
    useShallow((state) => ({
      violations: state.derivedSnapshot?.rows[sourceRowId]?.computed.violationSet.violations,
      hiddenTypes: state.preferences.hiddenViolationTypes,
      visibility: state.preferences.violationVisibility ?? ViolationVisibility.Visible,
      keypointSelection: state.selectionState.keypoints,
    })),
  );

  const shown = useMemo(() => {
    if (!violations || visibility === ViolationVisibility.Hidden) return [];
    if (
      visibility === ViolationVisibility.Selection &&
      !trackIds.some((trackId) => keypointSelection.has(trackId))
    ) {
      return [];
    }
    const hidden = new Set(hiddenTypes ?? []);
    return Object.values(violations).filter((violation) => !hidden.has(violation.type));
  }, [violations, visibility, trackIds, keypointSelection, hiddenTypes]);

  if (shown.length === 0) return null;
  const kinds = [...new Set(shown.map((violation) => violation.type))]
    .map((type: ViolationType) => VIOLATION_TYPE_LABELS[type])
    .join(", ");
  const summary = `${shown.length.toString()} ${shown.length === 1 ? "violation" : "violations"}: ${kinds}`;
  return (
    <Tooltip content={summary} invert>
      <div data-testid="violation-marker" aria-label={summary} role="img">
        <StaticIcon size={Size.Sm} color={color}>
          <Icon name="status-error" />
        </StaticIcon>
      </div>
    </Tooltip>
  );
});
