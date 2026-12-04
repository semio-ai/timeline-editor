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
import { RowNoticeContext, type RowNotice } from "../../components/controls/label-with-notice";
import type { AnimationStore } from "../../store";

// The group's menu drawn in place, so its Add All Tracks can be pressed; a
// group with a track row draws the track menu instead, which needs a real
// menu around it, so its content is left out (`menu.inline`).
const { menu } = vi.hoisted(() => ({ menu: { inline: true } }));
vi.mock("@semio/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@semio/ui")>()),
  ContextMenu: ({ children, content }: { children?: ReactNode; content?: ReactNode }) => (
    <>
      {children}
      {menu.inline && content}
    </>
  ),
}));
vi.mock("../../components/canvas-sheet/context-menus/animatable-control-menu", async (orig) => ({
  ...(await orig<object>()),
  AnimatableGroupMenuContent: ({
    onAddTracks,
    disabledReason,
  }: {
    onAddTracks?: () => void;
    disabledReason?: string;
  }) => (
    <>
      <button type="button" disabled={!onAddTracks} onClick={onAddTracks}>
        Add All Tracks
      </button>
      {disabledReason && <span>{disabledReason}</span>}
    </>
  ),
}));

// A direct control's value reads the host's live values; none here.
vi.mock("../../hooks/use-key-value", () => ({
  useKeyValue: (_key: string | undefined, fallback: unknown) => fallback,
}));

afterEach(() => {
  cleanup();
  menu.inline = true;
});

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
  props: {
    hostGroup?: boolean;
    disabled?: boolean;
    onToggle?: (next: boolean) => void;
    sourceRowId?: string;
    namespaceId?: string;
    addTrackRefusals?: Record<string, string>;
  },
  notice?: RowNotice,
) {
  return render(
    <AnimationContext.Provider value={store}>
      <RowNoticeContext.Provider value={notice}>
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
      </RowNoticeContext.Provider>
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

describe("a control group's status marker", () => {
  /** The host: a warning on the green light's input, a note on the red's. */
  const notice: RowNotice = (namespaceId, animatableId) =>
    namespaceId !== "ns"
      ? undefined
      : animatableId === "light.g"
        ? [{ severity: "warning", text: "Quori 7 does not declare this input." }]
        : animatableId === "light.r"
          ? [{ severity: "note", text: "Kept for reference." }]
          : undefined;
  const marker = () => screen.queryByTestId("violation-marker");

  it("carries what the host says about controls with no track, though the group has no track row", () => {
    // A direct group, or a collapsed one whose controls have no tracks.
    const { store } = storeWithLights();
    renderGroup(store, { namespaceId: "ns" }, notice);
    expect(marker()?.getAttribute("aria-label")).toBe("1 warning; 1 note");
  });

  it("rolls up a mixed group: its track row's statements and its untracked control's", () => {
    const { store } = storeWithLights();
    store.setState((state) => ({
      instancedTrackSources: {
        ...state.instancedTrackSources,
        "ns/i/light-group": {
          id: "ns/i/light-group",
          isGroup: true,
          data: [
            {
              namespaceId: "ns",
              instanceId: "i",
              animationId: "a",
              trackId: "t-red",
              animatableId: "light.r",
              type: "group",
              editable: true,
              selectable: true,
              layerBand: 0,
            },
          ],
        } as never,
      },
    }));
    menu.inline = false;
    renderGroup(store, { namespaceId: "ns", sourceRowId: "ns/i/light-group" }, notice);
    expect(marker()?.getAttribute("aria-label")).toBe("1 warning; 1 note");
  });

  it("shows nothing when the host says nothing and no track breaks a limit", () => {
    const { store } = storeWithLights();
    renderGroup(store, { namespaceId: "ns" });
    expect(marker()).toBeNull();
  });
});

describe("a control the host takes no track for", () => {
  it("offers no Add Track, and says why", () => {
    menu.inline = false;
    const { store, createTrack } = storeWithLights();
    const draw = (refusal?: string) =>
      render(
        <AnimationContext.Provider value={store}>
          <AnimatableControl
            animatableId="light.r"
            mode="track-missing"
            addTrackRefusal={refusal}
          />
        </AnimationContext.Provider>,
      );
    draw();
    const offered = screen.getByRole("button", { name: "Add Track" });
    const offeredDisabled = (offered as HTMLButtonElement).disabled;
    cleanup();
    draw("Arming inputs cannot be animated.");
    const add = screen.getByRole("button", { name: "Add Track" }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.click(add);
    expect(createTrack).not.toHaveBeenCalled();
    // The same control without a refusal is offered as it was.
    expect(offeredDisabled).toBe(false);
  });
});

describe("a group whose host takes no track for some of its controls", () => {
  const refused = "Arming inputs cannot be animated.";

  it("adds tracks for the others only", () => {
    const { store, createTrack } = storeWithLights();
    renderGroup(store, { addTrackRefusals: { "light.g": refused } });
    fireEvent.click(screen.getByRole("button", { name: "Add All Tracks" }));
    expect(createTrack.mock.calls.map(([, animatableId]) => animatableId)).toEqual(["light.r"]);
  });

  it("offers no Add All Tracks when it refuses them all, and says why", () => {
    const { store, createTrack } = storeWithLights();
    renderGroup(store, { addTrackRefusals: { "light.r": refused, "light.g": refused } });
    const add = screen.getByRole("button", { name: "Add All Tracks" }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(screen.getByText(refused)).toBeDefined();
    fireEvent.click(add);
    expect(createTrack).not.toHaveBeenCalled();
  });
});
