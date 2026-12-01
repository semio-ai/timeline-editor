import { memo, useMemo } from "react";
import { Icon, StaticIcon, Size, Tooltip } from "@semio/ui";
import { useShallow } from "zustand/shallow";
import { useAnimationStore } from "../../hooks";
import { ViolationVisibility } from "../../store-types";
import {
  VIOLATION_TYPE_LABELS,
  inViolationSelection,
  violationSelection,
} from "../../functions/violation-types";
import type { ViolationType } from "../../types";

/**
 * The marker a track row carries when its tracks have a violation the
 * timeline shows: of a kind Types keeps, on a row Visibility shows bands on
 * (every row for Always, a row with a selected track for Selected Tracks, none
 * for Never). Under Selected Tracks an entity's own violation counts only
 * while its entity's row is selected (`violationSelection`). It takes the row's colour; every violation is a hard limit's,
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
  const { violations, hiddenTypes, visibility, selectionState } = useAnimationStore(
    useShallow((state) => ({
      violations: state.derivedSnapshot?.rows[sourceRowId]?.computed.violationSet.violations,
      hiddenTypes: state.preferences.hiddenViolationTypes,
      visibility: state.preferences.violationVisibility ?? ViolationVisibility.Visible,
      selectionState: state.selectionState,
    })),
  );

  const shown = useMemo(() => {
    if (!violations || visibility === ViolationVisibility.Hidden) return [];
    const hidden = new Set(hiddenTypes ?? []);
    const kept = Object.values(violations).filter((violation) => !hidden.has(violation.type));
    if (visibility !== ViolationVisibility.Selection) return kept;
    const selection = violationSelection(selectionState);
    if (!trackIds.some((trackId) => selection.trackIds.has(trackId))) return [];
    return kept.filter(
      (violation) =>
        violation.trackId !== undefined || inViolationSelection(violation, selection),
    );
  }, [violations, visibility, trackIds, selectionState, hiddenTypes]);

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
