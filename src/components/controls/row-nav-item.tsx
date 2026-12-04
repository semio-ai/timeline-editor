import { createContext, useCallback, useContext, type KeyboardEvent, type ReactNode } from "react";
import { TreeNavItem } from "@semio/ui";

/**
 * A list's roving cursor, for the keys a row answers by moving it (Left from a
 * leaf to its parent). Present only inside a list that renders a
 * `TreeNavRoot`; a row rendered anywhere else has no cursor and no keys.
 */
export const RowNavContext = createContext<{ highlight: (index: number) => void } | undefined>(
  undefined,
);

/**
 * The cursor setter a list hands `TreeNavRoot`, which moves the cursor only
 * when focus is on a row itself or the list (keys, type-ahead), never when it
 * comes from something a row holds. A row's focus handler hears every focus
 * that bubbles to it through React, a control's inside the row and a popover's
 * the row opened (portalled elsewhere in the page) alike; moving the cursor
 * then hands focus back to the row, so a value field would lose its focus
 * before a key is typed and a popover would close as it opens. Escape from a
 * control focuses the row, which moves the cursor there.
 */
export function cursorFollowingRows(setCursor: (index: number) => void): (index: number) => void {
  return (index) => {
    const active = document.activeElement;
    const role = active?.getAttribute("role");
    const onRowOrList =
      !active || active === document.body || role === "treeitem" || role === "tree";
    if (onRowOrList) setCursor(index);
  };
}

/** Where a row sits in its list's cursor order, as the list passes it to the row. */
export interface RowNavPosition {
  index: number;
  /** The nearest shallower row's index, for Left on a leaf or a collapsed group. */
  parentIndex?: number;
}

export interface RowNavItemProps {
  position?: RowNavPosition;
  depth: number;
  isGroup: boolean;
  expanded?: boolean;
  selected?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  /** Space selects the row as a click does: Ctrl/Cmd toggles, Shift extends. */
  onSelect?: (gesture: { toggle: boolean; range: boolean }) => void;
  className?: string;
  children: ReactNode;
}

const NAVIGATION_KEYS = new Set(["ArrowUp", "ArrowDown", "Home", "End"]);

/**
 * One row of a track or control list as an item of the list's roving focus:
 * Up/Down/Home/End move between rows (the list's `TreeNavRoot`), Right expands
 * a group, Left collapses it or moves to the parent row, Space selects, Enter
 * steps into the row's first control and Escape steps back out.
 *
 * Keys pressed inside a control (a name field, a value slider) stay with that
 * control: the navigation keys are stopped at the row so the list's cursor
 * does not move while someone types or nudges a value.
 *
 * Without a `position` the row is not part of a navigable list and renders its
 * content alone.
 */
export function RowNavItem({
  position,
  depth,
  isGroup,
  expanded = false,
  selected,
  onExpandedChange,
  onSelect,
  className,
  children,
}: RowNavItemProps) {
  const nav = useContext(RowNavContext);
  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.target !== event.currentTarget) {
        if (event.key === "Escape") {
          event.preventDefault();
          event.currentTarget.focus();
        } else if (NAVIGATION_KEYS.has(event.key)) {
          event.stopPropagation();
        }
        return;
      }
      switch (event.key) {
        case "ArrowRight":
          if (isGroup && !expanded) {
            event.preventDefault();
            onExpandedChange?.(true);
          }
          break;
        case "ArrowLeft":
          if (isGroup && expanded) {
            event.preventDefault();
            onExpandedChange?.(false);
          } else if (position?.parentIndex !== undefined) {
            event.preventDefault();
            nav?.highlight(position.parentIndex);
          }
          break;
        case " ":
          event.preventDefault();
          onSelect?.({ toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
          break;
        case "Enter": {
          // A disabled control takes no focus, so stepping into it would leave
          // the keyboard nowhere: Enter goes to the first one that can.
          const control = event.currentTarget.querySelector<HTMLElement>(
            "input:not(:disabled), textarea:not(:disabled), button:not(:disabled), [tabindex]:not([tabindex='-1']):not([aria-disabled='true'])",
          );
          if (control) {
            event.preventDefault();
            control.focus();
          }
          break;
        }
        default:
          break;
      }
    },
    [expanded, isGroup, nav, onExpandedChange, onSelect, position?.parentIndex],
  );

  if (!position || !nav) return <>{children}</>;
  return (
    <TreeNavItem
      index={position.index}
      ariaLevel={depth + 1}
      ariaExpanded={isGroup ? expanded : undefined}
      ariaSelected={selected}
      className={className ?? "outline-none focus-visible:ring-1 focus-visible:ring-inset"}
      onKeyDown={handleKeyDown}
    >
      {children}
    </TreeNavItem>
  );
}

/**
 * Each row's position in a flat list of rows with depths: its index, and the
 * index of the nearest shallower row before it.
 */
export function rowNavPositions(depths: readonly number[]): RowNavPosition[] {
  const stack: { depth: number; index: number }[] = [];
  return depths.map((depth, index) => {
    while (stack.length > 0 && stack[stack.length - 1].depth >= depth) stack.pop();
    const parentIndex = stack.length > 0 ? stack[stack.length - 1].index : undefined;
    stack.push({ depth, index });
    return { index, parentIndex };
  });
}
