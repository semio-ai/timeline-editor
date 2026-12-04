// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMemo, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TreeNavRoot } from "@semio/ui";
import {
  cursorFollowingRows,
  RowNavContext,
  RowNavItem,
  rowNavPositions,
} from "../../components/controls/row-nav-item";
import { ControlRow } from "../../components/controls/control-row";

afterEach(cleanup);

describe("row positions for keyboard navigation", () => {
  it("give each row the nearest shallower row before it as its parent", () => {
    expect(rowNavPositions([0, 1, 2, 2, 1, 0, 1])).toEqual([
      { index: 0, parentIndex: undefined },
      { index: 1, parentIndex: 0 },
      { index: 2, parentIndex: 1 },
      { index: 3, parentIndex: 1 },
      { index: 4, parentIndex: 0 },
      { index: 5, parentIndex: undefined },
      { index: 6, parentIndex: 5 },
    ]);
  });
});

/** A group row (index 0) over one leaf (index 1), with a text field in the leaf. */
function TwoRows({
  onExpandedChange,
  onSelect,
  expanded = true,
}: {
  onExpandedChange: (expanded: boolean) => void;
  onSelect: (gesture: { toggle: boolean; range: boolean }) => void;
  expanded?: boolean;
}) {
  const [cursor, setCursor] = useState(0);
  const positions = rowNavPositions([0, 1]);
  return (
    <RowNavContext.Provider value={{ highlight: setCursor }}>
      <TreeNavRoot highlightedIndex={cursor} onHighlightedIndexChange={setCursor} total={2}>
        <RowNavItem
          position={positions[0]}
          depth={0}
          isGroup
          expanded={expanded}
          onExpandedChange={onExpandedChange}
          onSelect={onSelect}
        >
          <span>Group</span>
        </RowNavItem>
        <RowNavItem position={positions[1]} depth={1} isGroup={false} onSelect={onSelect}>
          <input aria-label="name" />
        </RowNavItem>
      </TreeNavRoot>
      <output data-testid="cursor">{cursor}</output>
    </RowNavContext.Provider>
  );
}

describe("a row's keys", () => {
  it("collapse and expand a group, and select with Space as a click does", () => {
    const onExpandedChange = vi.fn();
    const onSelect = vi.fn();
    const { rerender } = render(
      <TwoRows onExpandedChange={onExpandedChange} onSelect={onSelect} />,
    );
    const [group] = screen.getAllByRole("treeitem");
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(onExpandedChange).toHaveBeenLastCalledWith(false);
    rerender(<TwoRows onExpandedChange={onExpandedChange} onSelect={onSelect} expanded={false} />);
    fireEvent.keyDown(screen.getAllByRole("treeitem")[0], { key: "ArrowRight" });
    expect(onExpandedChange).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(screen.getAllByRole("treeitem")[0], { key: " ", shiftKey: true });
    expect(onSelect).toHaveBeenLastCalledWith({ toggle: false, range: true });
  });

  it("move from a leaf to its parent with Left", () => {
    render(<TwoRows onExpandedChange={vi.fn()} onSelect={vi.fn()} />);
    const leaf = screen.getAllByRole("treeitem")[1];
    fireEvent.focus(leaf);
    expect(screen.getByTestId("cursor").textContent).toBe("1");
    fireEvent.keyDown(leaf, { key: "ArrowLeft" });
    expect(screen.getByTestId("cursor").textContent).toBe("0");
  });

  it("leave a key typed in a control with the control, and step out of it with Escape", () => {
    const onExpandedChange = vi.fn();
    render(<TwoRows onExpandedChange={onExpandedChange} onSelect={vi.fn()} />);
    const leaf = screen.getAllByRole("treeitem")[1];
    const field = screen.getByLabelText("name");
    field.focus();
    fireEvent.focusIn(field);
    expect(screen.getByTestId("cursor").textContent).toBe("1");
    // Stopped at the row, so the list does not move its cursor up for it.
    fireEvent.keyDown(field, { key: "ArrowUp" });
    expect(screen.getByTestId("cursor").textContent).toBe("1");
    // From the row itself the same key does move it.
    fireEvent.keyDown(leaf, { key: "ArrowUp" });
    expect(screen.getByTestId("cursor").textContent).toBe("0");
    field.focus();
    fireEvent.keyDown(field, { key: "ArrowLeft" });
    expect(onExpandedChange).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(document.activeElement).toBe(leaf);
  });

  it("are not offered outside a navigable list", () => {
    render(
      <RowNavItem depth={0} isGroup={false}>
        <span>Alone</span>
      </RowNavItem>,
    );
    expect(screen.queryByRole("treeitem")).toBeNull();
    expect(screen.getByText("Alone")).toBeDefined();
  });
});

describe("a control row's status column", () => {
  it("comes after the key strip, and is kept when the row reports nothing", () => {
    const { container, rerender } = render(
      <ControlRow
        label="x"
        options={<button type="button">options</button>}
        controls={
          <>
            <button type="button">previous</button>
            <button type="button">key</button>
            <button type="button">next</button>
          </>
        }
        status={<span>violation</span>}
      />,
    );
    const slots = screen.getByTestId("row-status").parentElement!;
    expect([...slots.children].map((slot) => slot.textContent)).toEqual([
      "options",
      "previous",
      "key",
      "next",
      "violation",
    ]);
    rerender(<ControlRow label="x" />);
    expect(container.querySelector('[data-testid="row-status"]')).not.toBeNull();
  });
});

/** Two rows, each with a value field, under a list whose cursor follows rows. */
function FieldRows() {
  const [cursor, setCursor] = useState(0);
  const follow = useMemo(() => cursorFollowingRows(setCursor), []);
  const positions = rowNavPositions([0, 0]);
  return (
    <RowNavContext.Provider value={{ highlight: setCursor }}>
      <TreeNavRoot highlightedIndex={cursor} onHighlightedIndexChange={follow} total={2}>
        {positions.map((position, index) => (
          <RowNavItem key={index} position={position} depth={0} isGroup={false}>
            <input aria-label={`value ${String(index)}`} />
          </RowNavItem>
        ))}
      </TreeNavRoot>
      <output data-testid="cursor">{cursor}</output>
    </RowNavContext.Provider>
  );
}

describe("a field in a row other than the cursor's", () => {
  it("keeps the focus a click gives it, and the cursor moves when Escape returns to the row", () => {
    render(<FieldRows />);
    const field = screen.getByRole("textbox", { name: "value 1" });
    act(() => field.focus());
    expect(document.activeElement).toBe(field);
    expect(screen.getByTestId("cursor").textContent).toBe("0");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(document.activeElement).toBe(screen.getAllByRole("treeitem")[1]);
    expect(screen.getByTestId("cursor").textContent).toBe("1");
  });
});

describe("Enter on a row", () => {
  it("steps into its first control that can take focus, past a disabled one", () => {
    render(
      <RowNavContext.Provider value={{ highlight: () => {} }}>
        <TreeNavRoot highlightedIndex={0} onHighlightedIndexChange={() => {}} total={1}>
          <RowNavItem position={rowNavPositions([0])[0]} depth={0} isGroup={false}>
            <button type="button" disabled>
              locked
            </button>
            <input aria-label="value" />
          </RowNavItem>
        </TreeNavRoot>
      </RowNavContext.Provider>,
    );
    const row = screen.getByRole("treeitem");
    act(() => row.focus());
    fireEvent.keyDown(row, { key: "Enter" });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "value" }));
  });
});
