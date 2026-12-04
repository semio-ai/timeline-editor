import type { ReactNode } from "react";
import { TreeRow } from "@semio/ui";
import {
  EDITOR_COLUMN_WIDTH,
  SCROLLBAR_GUTTER,
  SLOT_COUNT,
  SLOT_GAP,
  SLOT_SIZE,
} from "../../constants/layout";

export interface ControlRowProps {
  /** Nesting depth (0 = top-level); drives the indent and its guide lines. */
  depth?: number;
  /** The indent column's own slot: a group's expand toggle or a leaf's type icon. */
  icon?: ReactNode;
  /** Track label — TextField for name editing. Used for groups and leaf tracks. */
  label?: ReactNode;
  /** Slider + value + unit for leaf tracks, in the fixed-width editor column. */
  editor?: ReactNode;
  /** Options dropdown (⋮ button) — slot A. */
  options?: ReactNode;
  /** Control strip — 3 buttons (key/skip or vis/mute/lock) — slots B-D. */
  controls?: ReactNode;
  /**
   * What the row reports about itself — a violation, a host's notice about its
   * input — in slot E, the last before the scrollbar gutter. The slot is kept
   * when empty, so every row's strip sits in the same place.
   */
  status?: ReactNode;
  /** Whether this row is a group row (its label runs on over the editor column). */
  isGroup?: boolean;
  /** Left-edge indicator colour: the row has a track in the selection. */
  bar?: string;
  /** Full-row background tint (selection, emphasis). */
  background?: string;
  /** Additional CSS class for the outer container. */
  className?: string;
}

/**
 * One row of the track list and of a control list, on the shared tree row:
 *
 *   [bar 3px] [indent + icon] [label 1fr] [editor 120px]
 *   [slot A] [slot B] [slot C] [slot D] [slot E] [scrollbar gutter]
 *
 * The label takes the room the fixed columns leave, so the editor and slots
 * line up across rows whatever their depth; a group row has no editor and
 * its label runs on to the slots. Slots A-E match `LEFT_COLUMN_GRID`, which
 * the rows above and below the track list place their own buttons on. The
 * trailing gutter is left empty so the vertical scrollbar (an overlay) never
 * covers a control; see `SCROLLBAR_GUTTER`.
 */
export function ControlRow({
  depth = 0,
  icon,
  label,
  editor,
  options,
  controls,
  status,
  isGroup = false,
  bar,
  background,
  className,
}: ControlRowProps) {
  return (
    <TreeRow
      className={className}
      depth={depth}
      icon={icon}
      visual={{ bar, background }}
      label={<div style={{ paddingLeft: SLOT_GAP }}>{label ?? <div />}</div>}
      editor={
        isGroup ? undefined : (
          <div className="min-w-0" style={{ width: EDITOR_COLUMN_WIDTH, marginLeft: SLOT_GAP }}>
            {editor ?? <div />}
          </div>
        )
      }
      actions={
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${String(SLOT_COUNT)}, ${String(SLOT_SIZE)}px)`,
            gap: `${String(SLOT_GAP)}px`,
            alignItems: "center",
            marginLeft: SLOT_GAP,
            marginRight: SLOT_GAP + SCROLLBAR_GUTTER,
          }}
        >
          {/* Slot A: options (⋮ dropdown) */}
          <div className="flex items-center justify-center">{options}</div>
          {/* Slots B-D: control strip (3 buttons rendered as fragment) */}
          {controls}
          {/* Slot E: status */}
          <div
            className="flex items-center justify-center gap-0.5 overflow-visible"
            data-testid="row-status"
          >
            {status}
          </div>
        </div>
      }
    />
  );
}
