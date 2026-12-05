import { memo, useContext, useMemo } from "react";
import { Button, Icon, Popover, Size, Tooltip } from "@semio/ui";
import { useShallow } from "zustand/shallow";
import { AnimationContext } from "../../context";
import { useAnimationStore } from "../../hooks";
import type { ViolationSegment } from "../../types";
import { ViolationPopover } from "../violation-panel";
import { ViolationVisibility } from "../../store-types";
import {
  VIOLATION_TYPE_LABELS,
  inViolationSelection,
  violationSelection,
} from "../../functions/violation-types";
import type { ViolationType } from "../../types";
import type { RowStatusEntry } from "./label-with-notice";

/**
 * A track row's one status marker: the violations the timeline shows on its
 * tracks, and what the host says about them (`items`, from
 * `RowNoticeContext`). A violation counts when it is of a kind Types keeps,
 * on a row Visibility shows bands on (every row for Always, a row with a
 * selected track for Selected Tracks, none for Never); under Selected Tracks
 * an entity's own violation counts only while its entity's row is selected
 * (`violationSelection`).
 *
 * It takes the row's colour. Its glyph is the weightiest entry's: the
 * triangle for a violation or a warning, the circle for notes alone. Its
 * tooltip counts each kind of entry; pressing it opens the violation popover,
 * listing every violation, then the warnings, then the notes. Nothing for a
 * row with neither.
 */
const NO_ITEMS: readonly RowStatusEntry[] = [];
const NO_VIOLATIONS = {};

export const ViolationMarker = memo(function ViolationMarker({
  sourceRowId,
  trackIds,
  color,
  items = NO_ITEMS,
}: {
  sourceRowId: string;
  /** The row's tracks, for Selected Tracks. */
  trackIds: readonly string[];
  color: string;
  /** The host's statements about the row's tracks. */
  items?: readonly RowStatusEntry[];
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
      (violation) => violation.trackId !== undefined || inViolationSelection(violation, selection),
    );
  }, [violations, visibility, trackIds, selectionState, hiddenTypes]);

  // Every violation the marker counts, as one segment over their span: the
  // popover a band opens on the canvas, for this row's whole timeline.
  const segment = useMemo<ViolationSegment | undefined>(() => {
    if (shown.length === 0 && items.length === 0) return undefined;
    return {
      id: `row:${sourceRowId}`,
      stampRange:
        shown.length === 0
          ? { start: 0, end: 0 }
          : {
              start: Math.min(...shown.map((violation) => violation.stampRange.start)),
              end: Math.max(...shown.map((violation) => violation.stampRange.end)),
            },
      violations: shown.map((violation) => violation.id),
    };
  }, [shown, items.length, sourceRowId]);
  const store = useContext(AnimationContext);

  if (!segment) return null;
  const warnings = items.filter((item) => item.severity === "warning").length;
  const notes = items.length - warnings;
  const kinds = [...new Set(shown.map((violation) => violation.type))]
    .map((type: ViolationType) => VIOLATION_TYPE_LABELS[type])
    .join(", ");
  const count = (n: number, one: string, many: string) => `${n.toString()} ${n === 1 ? one : many}`;
  const summary = [
    ...(shown.length > 0 ? [`${count(shown.length, "violation", "violations")}: ${kinds}`] : []),
    ...(warnings > 0 ? [count(warnings, "warning", "warnings")] : []),
    ...(notes > 0 ? [count(notes, "note", "notes")] : []),
  ].join("; ");
  const glyph = shown.length > 0 || warnings > 0 ? "alert" : "danger-circle";
  return (
    <Popover
      trigger={
        <Button
          data-testid="violation-marker"
          altText={summary}
          size={Size.Xs}
          visuals="inverted"
          color={color}
          className="flex items-center justify-center"
          // The row selects on press; opening the list leaves the selection
          // alone. Taking no focus on press keeps the row's roving focus from
          // moving onto the row, which would close the popover as it opens.
          onPointerDown={(event) => {
            event.stopPropagation();
            event.preventDefault();
          }}
          onClick={(event) => event.stopPropagation()}
          // The tooltip sits inside the button because the popover's trigger
          // must be the button itself: `Tooltip` passes on no ref or handlers.
          // Its trigger fills the button's glyph box, so hovering anywhere on
          // the button shows it, and the glyph inside takes the button's size.
          leftIcon={
            <Tooltip content={summary} invert>
              <span className="grid size-full place-items-center">
                <Icon name={glyph} />
              </span>
            </Tooltip>
          }
        />
      }
    >
      {store && (
        <ViolationPopover
          store={store}
          segment={segment}
          violations={violations ?? NO_VIOLATIONS}
          notices={items}
          everyOccurrence
        />
      )}
    </Popover>
  );
});
