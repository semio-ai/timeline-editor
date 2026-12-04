// @vitest-environment jsdom
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { createElement, type ReactElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnimatableValue, RawValue } from "@semio/data";
import { AnimationContext } from "../context";
import { controlColor, controlParentId, controlRowLabel } from "../functions/control-appearance";
import { groupDerivedTracks } from "../functions/group-derived-tracks";
import { keysAtStamp } from "../hooks/use-key-control-state";
import { useControlMenu } from "../hooks/use-control-menu";
import { AnimatableControlList } from "../components/animatable-control-list";
import type { ComputedRowData, InstancedFrameInfo, SourceRow, Track } from "../types";
import type { AnimationStore } from "../store";
import { createTestAnimationStore } from "../test-fixtures/animation-store-factory";
import { createCorpusStore } from "./derived/parity/edit-corpus";

vi.mock("@semio/ui", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useKeybindingMap: () => ({}),
}));
vi.mock("../components/animatable-control", () => ({
  AnimatableControl: (props: { groupId?: string; animatableId?: string; label?: string }) => (
    <div data-testid={props.groupId ?? props.animatableId} data-label={props.label} />
  ),
}));
afterEach(cleanup);

const track = (id: string, animatableId: string, groupName?: string): Track<RawValue> =>
  ({ id, animatableId, name: id, groupName, points: [] }) as unknown as Track<RawValue>;

describe("a Controls row's label", () => {
  it("shows a person's name for an axis ahead of the axis", () => {
    expect(controlRowLabel({ overrideName: "Reach", axis: "x", name: "Pos X" })).toBe("Reach");
    expect(controlRowLabel({ axis: "x", name: "Pos X" })).toBe("x");
    expect(controlRowLabel({ label: "Host", overrideName: "Reach", axis: "x" })).toBe("Host");
  });
});

describe("a control's parent", () => {
  it("is the id up to its last dot, or the id itself", () => {
    expect(controlParentId("arm.position.x")).toBe("arm.position");
    expect(controlParentId("position.x")).toBe("position");
    expect(controlParentId("elbow")).toBe("elbow");
  });
});

describe("a track of no control", () => {
  it("never reads an override stored under the empty id", () => {
    const source = { animatables: {}, controlOverrides: { "": { color: "#ff0000" } } };
    expect(controlColor(source, "", { settings: { color: "#00ff00" } })).toBe("#00ff00");
    expect(controlColor(source, "")).toBeUndefined();
  });

  it("is recoloured on the track itself, not through an override every such track shares", () => {
    const store = createTestAnimationStore();
    const [trackId] = Object.keys(store.getState().tracks);
    store.setState({
      tracks: {
        ...store.getState().tracks,
        [trackId]: { ...store.getState().tracks[trackId], animatableId: "" },
      },
    });
    const row: SourceRow = { id: "row", isGroup: false, data: [] };
    const { result } = renderHook(
      () =>
        useControlMenu({ sourceRow: row, trackIds: [trackId], isGroup: false, allReadonly: false }),
      {
        wrapper: ({ children }: { children: ReactNode }) =>
          createElement(AnimationContext.Provider, { value: store }, children),
      },
    );
    // The row menu's colour picker, inside the menu's keybinding provider.
    const provider = result.current.menuContent as ReactElement<{ children: ReactElement }>;
    const menu = provider.props.children as ReactElement<{ onChangeColor: (v: string) => void }>;
    menu.props.onChangeColor("#123456");
    expect(store.getState().controlOverrides?.[""]).toBeUndefined();
    expect(store.getState().tracks[trackId].settings?.color).toBe("#123456");
  });
});

describe("a group's name from a control's override", () => {
  const animatables = {
    a: { id: "a", name: "A", type: "number", group: { id: "g", axis: "x" } },
    b: { id: "b", name: "B", type: "number", group: { id: "g", axis: "y" } },
    "pos.x": { id: "pos.x", name: "x", type: "number", group: { id: "pos", axis: "x" } },
    "pos.y": { id: "pos.y", name: "y", type: "number", group: { id: "pos", axis: "y" } },
  } as unknown as Record<string, AnimatableValue>;
  const tracks = {
    ta: track("ta", "a", "Stored"),
    tb: track("tb", "b", "Stored"),
    tx: track("tx", "pos.x"),
    ty: track("ty", "pos.y"),
  };

  it("leaves a group of several controls its stored name, whichever child is renamed", () => {
    const [group] = groupDerivedTracks(["ta", "tb"], tracks, animatables, { b: { name: "Bee" } });
    expect(group.name).toBe("Stored");
  });

  it("names a group of one control's axes after that control", () => {
    const [group] = groupDerivedTracks(["tx", "ty"], tracks, animatables, {
      pos: { name: "Reach" },
    });
    expect(group.name).toBe("Reach");
  });
});

describe("renaming a group of one control's axes", () => {
  it("names the control the axes belong to, a nested one included", () => {
    const store = createTestAnimationStore();
    const [first, second] = Object.keys(store.getState().tracks);
    const tracks = store.getState().tracks;
    store.setState({
      tracks: {
        ...tracks,
        [first]: { ...tracks[first], animatableId: "arm.position.x" },
        [second]: { ...tracks[second], animatableId: "arm.position.y" },
      },
    });
    store
      .getState()
      .editSource({ kind: "trackGroup", trackIds: [first, second] }, { name: "Reach" });
    expect(store.getState().controlOverrides?.["arm.position"]?.name).toBe("Reach");
    expect(store.getState().controlOverrides?.arm).toBeUndefined();
  });
});

describe("the Controls list", () => {
  function renderList(
    store: AnimationStore,
    animatableIds: string[],
    getGroupLabel?: (groupId: string) => string,
  ) {
    return render(
      <AnimationContext.Provider value={store}>
        <AnimatableControlList
          animatableIds={animatableIds}
          sourceInstanceId={null}
          getGroupLabel={getGroupLabel}
        />
      </AnimationContext.Provider>,
    );
  }
  function renamedAxes() {
    const store = createTestAnimationStore();
    store.setState({
      animatables: {
        "pos.x": { id: "pos.x", name: "Pos X", type: "number", group: { id: "pos", axis: "x" } },
        "pos.y": { id: "pos.y", name: "Pos Y", type: "number", group: { id: "pos", axis: "y" } },
      } as unknown as Record<string, AnimatableValue>,
      controlOverrides: { pos: { name: "Reach" } },
    });
    return store;
  }

  it("labels a group of one control's axes with that control's override", () => {
    renderList(renamedAxes(), ["pos.x", "pos.y"]);
    expect(screen.getByTestId("pos").dataset.label).toBe("Reach");
  });

  it("keeps a host's own group label over a control's override", () => {
    renderList(renamedAxes(), ["pos.x", "pos.y"], () => "Position (world)");
    expect(screen.getByTestId("pos").dataset.label).toBe("Position (world)");
  });
});

describe("the box selection under a search", () => {
  it("keeps the keys of a track found by its control's given name", () => {
    const store = createCorpusStore();
    const state = store.getState();
    const target = Object.values(state.tracks).find(
      (candidate) => candidate.animatableId && candidate.points.length > 0,
    )!;
    const viewId = Object.keys(state.editorViews)[0];
    store.setState({
      controlOverrides: { [target.animatableId]: { name: "Zebra Unique" } },
      editorViews: {
        ...state.editorViews,
        [viewId]: { ...state.editorViews[viewId], trackFilter: "zebra unique" },
      },
    });
    store.getState().startBoxSelect({
      origin: "timeline",
      startStamp: -1e9,
      startY: 0,
      currentStamp: -1e9,
      currentY: 0,
      mode: "replace",
      initialKeypoints: new Map(),
      layout: {
        viewId,
        canvasHeight: 100,
        topOffsetPx: 0,
        bottomOffsetPx: 100,
        trackHeightPx: 20,
      },
    });
    store.getState().updateBoxSelect(1e9, 100);
    expect(store.getState().selectionState.keypoints.get(target.id)?.size).toBeGreaterThan(0);
  });
});

describe("the keys at the playhead", () => {
  const point = (trackId: string) => ({ trackId, namespaceId: "ns", instanceId: "i", id: trackId });
  const frame = (stamp: number, trackIds: string[]): InstancedFrameInfo =>
    ({ id: `f${stamp}`, stamp, points: trackIds.map(point) }) as unknown as InstancedFrameInfo;
  const entry = (trackId: string) =>
    ({ trackId, namespaceId: "ns", instanceId: "i" }) as SourceRow["data"][number];

  it("counts only keys within the tolerance of the playhead, not of the nearest frame", () => {
    // At 100, the frame at 100.08 is in the tolerance; 100.16 is not.
    const computed = {
      virtualFrames: [frame(100.08, ["a"]), frame(100.16, ["b"])],
    } as unknown as ComputedRowData;
    const keys = keysAtStamp(computed, 100, [entry("a"), entry("b")]);
    expect(keys.targetPoints.map((p) => p.trackId)).toEqual(["a"]);
    expect(keys.keyState).toBe("partial");
  });

  it("measures the tolerance in world time under a timescale", () => {
    // Timescale 4: local 2000 plays at world 500; world 500.05 is local 2000.2.
    const computed = {
      virtualFrames: [frame(2000, ["a"])],
      time: { timescale: 4, offset: 0 },
    } as unknown as ComputedRowData;
    expect(keysAtStamp(computed, 2000.2, [entry("a")]).keyState).toBe("full");
  });
});
