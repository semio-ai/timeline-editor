// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { AnimatableValue } from "@semio/data";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TreeNavRoot } from "@semio/ui";
import { AnimationContext } from "../../context";
import { createTestAnimationStore } from "../../test-fixtures/animation-store-factory";
import { AnimatableControl } from "../../components/animatable-control";
import { RowNavContext } from "../../components/controls/row-nav-item";
import type { AnimationStore } from "../../store";

// The group's menu drawn in place, so its Add All Tracks can be pressed.
vi.mock("@semio/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@semio/ui")>()),
  ContextMenu: ({ children, content }: { children?: ReactNode; content?: ReactNode }) => (
    <>
      {children}
      {content}
    </>
  ),
}));
vi.mock("../../components/canvas-sheet/context-menus/animatable-control-menu", async (orig) => ({
  ...(await orig<object>()),
  AnimatableGroupMenuContent: ({ onAddTracks }: { onAddTracks?: () => void }) => (
    <button type="button" disabled={!onAddTracks} onClick={onAddTracks}>
      Add All Tracks
    </button>
  ),
}));

afterEach(cleanup);

/** A store whose two light axes have no track yet, with createTrack watched. */
function storeWithLights() {
  const store = createTestAnimationStore();
  const createTrack = vi.fn();
  const axis = (id: string, name: string, axisName: string, order: number): AnimatableValue => ({
    id,
    name,
    type: "number",
    default: 0,
    constraints: {},
    group: { id: "light", axis: axisName, order } as AnimatableValue["group"],
  });
  store.setState((state) => ({
    createTrack,
    animatables: {
      ...state.animatables,
      "light.r": axis("light.r", "Light R", "r", 0),
      "light.g": axis("light.g", "Light G", "g", 1),
    },
  }));
  return { store: store as AnimationStore, createTrack };
}

function renderGroup(
  store: AnimationStore,
  props: { hostGroup?: boolean; disabled?: boolean; onToggle?: (next: boolean) => void },
) {
  return render(
    <AnimationContext.Provider value={store}>
      <RowNavContext.Provider value={{ highlight: () => {} }}>
        <TreeNavRoot highlightedIndex={0} onHighlightedIndexChange={() => {}} total={1}>
          <AnimatableControl
            kind="group"
            groupId="rig"
            label="Rig"
            childAnimatableIds={["light.r", "light.g"]}
            navPosition={{ index: 0, parentIndex: undefined }}
            {...props}
          />
        </TreeNavRoot>
      </RowNavContext.Provider>
    </AnimationContext.Provider>,
  );
}

describe("a control group's Add All Tracks", () => {
  it("names the new tracks' group by the row for an animatable group", () => {
    const { store, createTrack } = storeWithLights();
    renderGroup(store, {});
    fireEvent.click(screen.getByRole("button", { name: "Add All Tracks" }));
    expect(createTrack).toHaveBeenCalledTimes(2);
    expect(createTrack.mock.calls.map(([options]) => options)).toEqual([
      { groupName: "Rig" },
      { groupName: "Rig" },
    ]);
  });

  it("leaves each track its own group name under a host's group", () => {
    const { store, createTrack } = storeWithLights();
    renderGroup(store, { hostGroup: true });
    fireEvent.click(screen.getByRole("button", { name: "Add All Tracks" }));
    expect(createTrack.mock.calls.map(([options]) => options)).toEqual([{}, {}]);
  });
});

describe("a disabled control group's keys", () => {
  it("do not expand or collapse it, as its disclosure button does not", () => {
    const { store } = storeWithLights();
    const onToggle = vi.fn();
    renderGroup(store, { disabled: true, onToggle });
    fireEvent.keyDown(screen.getByRole("treeitem"), { key: "ArrowLeft" });
    expect(onToggle).not.toHaveBeenCalled();
    cleanup();
    renderGroup(store, { onToggle });
    fireEvent.keyDown(screen.getByRole("treeitem"), { key: "ArrowLeft" });
    expect(onToggle).toHaveBeenCalledWith(false);
  });
});
