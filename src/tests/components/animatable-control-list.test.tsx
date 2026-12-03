// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { createStore } from "zustand/vanilla";
import { AnimationContext } from "../../context";
import type { AnimationStore } from "../../store";
import {
  AnimatableControlList,
  type ControlListGroup,
} from "../../components/animatable-control-list";

vi.mock("../../components/animatable-control", () => ({
  AnimatableControl: (props: {
    kind?: string;
    groupId?: string;
    animatableId?: string;
    sourceRowId?: string;
    depth?: number;
    childAnimatableIds?: string[];
  }) => (
    <div
      data-testid={props.groupId ?? props.animatableId}
      data-source={props.sourceRowId}
      data-depth={props.depth}
      data-children={props.childAnimatableIds?.join(",")}
    />
  ),
}));
afterEach(cleanup);

function renderList(instanceId: string | null | undefined) {
  // Same instance id in two namespaces exercises the list's explicit namespace boundary.
  const store = createStore(() => ({
    selectionState: { instanceId: "i" },
    animatables: {
      joint: { id: "joint", name: "Joint", type: "number", group: { id: "arm" } },
      spare: { id: "spare", name: "Spare", type: "number", group: { id: "arm" } },
    },
    instancedTrackSources: {
      "e1@target/i/t1": {
        id: "e1@target/i/t1",
        data: [{ instanceId: "i", namespaceId: "e1@target", animatableId: "joint" }],
      },
      "e2@target/i/t1": {
        id: "e2@target/i/t1",
        data: [{ instanceId: "i", namespaceId: "e2@target", animatableId: "joint" }],
      },
    },
  }));
  return render(
    <AnimationContext.Provider value={store as unknown as AnimationStore}>
      <AnimatableControlList
        animatableIds={["joint", "spare"]}
        sourceNamespaceId="e1@target"
        sourceInstanceId={instanceId}
      />
    </AnimationContext.Provider>,
  );
}

describe("animatable control source scope", () => {
  it("uses only the requested namespace, even when another entity shares identities", () => {
    renderList("i");
    expect(screen.getByTestId("joint").getAttribute("data-source")).toBe("e1@target/i/t1");
    expect(screen.getByTestId("spare").hasAttribute("data-source")).toBe(false);
    expect(screen.getByTestId("arm").getAttribute("data-source")).toBe("e1@target/i/arm");
  });
  it("supports namespace-only scope without silently losing its tracks", () => {
    renderList(undefined);
    expect(screen.getByTestId("joint").getAttribute("data-source")).toBe("e1@target/i/t1");
  });
  it("clears both leaf and group track associations in direct mode", () => {
    renderList(null);
    for (const id of ["joint", "spare", "arm"]) {
      expect(screen.getByTestId(id).hasAttribute("data-source")).toBe(false);
    }
  });
  it("does not adopt tracks from another instance when the requested one has none", () => {
    renderList("empty-instance");
    expect(screen.getByTestId("joint").hasAttribute("data-source")).toBe(false);
    expect(screen.getByTestId("arm").hasAttribute("data-source")).toBe(false);
  });
});

describe("host-defined groups", () => {
  function renderTree(tree: ControlListGroup[], expandedGroups?: Record<string, boolean>) {
    const store = createStore(() => ({
      selectionState: { instanceId: "i" },
      animatables: {
        x: { id: "x", name: "x", type: "number" },
        y: { id: "y", name: "y", type: "number" },
        yaw: { id: "yaw", name: "yaw", type: "number" },
        "color-r": {
          id: "color-r",
          name: "Color R",
          type: "number",
          group: { id: "color", axis: "r", order: 0 },
        },
        "color-g": {
          id: "color-g",
          name: "Color G",
          type: "number",
          group: { id: "color", axis: "g", order: 1 },
        },
      },
      // As the track list builds them from the same groups: one row per
      // group holding tracks, each over every track beneath it, its entries
      // tagged as a group's. With x the only track, every row has one entry.
      instancedTrackSources: Object.fromEntries(
        ["target", "translation", "x"].map((id) => [
          `e1@target/i/${id}`,
          {
            id: `e1@target/i/${id}`,
            data: [
              {
                instanceId: "i",
                namespaceId: "e1@target",
                animatableId: "x",
                type: id === "x" ? "number" : "group",
              },
            ],
          },
        ]),
      ),
    }));
    return render(
      <AnimationContext.Provider value={store as unknown as AnimationStore}>
        <AnimatableControlList
          animatableIds={["x", "y", "yaw", "color-r", "color-g"]}
          sourceNamespaceId="e1@target"
          sourceInstanceId="i"
          tree={tree}
          expandedGroups={expandedGroups}
        />
      </AnimationContext.Provider>,
    );
  }
  const rows = () =>
    screen
      .getAllByTestId(/.+/)
      .map((row) => [row.dataset.testid, row.dataset.depth, row.dataset.children]);
  const tree: ControlListGroup[] = [
    {
      id: "target",
      label: "Head target",
      children: [{ id: "translation", label: "Translation", animatableIds: ["x", "y"] }],
      animatableIds: ["yaw"],
    },
    { id: "other", label: "Other", animatableIds: ["color-r", "color-g", "missing"] },
  ];

  it("draws each group as a row over every control beneath it, its sub-groups first, a vector's axes still grouped", () => {
    renderTree(tree);
    expect(rows()).toEqual([
      ["target", "0", "x,y,yaw"],
      ["translation", "1", "x,y"],
      ["x", "2", undefined],
      ["y", "2", undefined],
      ["yaw", "1", undefined],
      ["other", "0", "color-r,color-g"],
      ["color", "1", "color-r,color-g"],
      ["color-r", "2", undefined],
      ["color-g", "2", undefined],
    ]);
  });

  it("backs each group row with the track list's row for that group, at any depth", () => {
    renderTree(tree);
    expect(screen.getByTestId("x").getAttribute("data-source")).toBe("e1@target/i/x");
    expect(screen.getByTestId("translation").getAttribute("data-source")).toBe(
      "e1@target/i/translation",
    );
    expect(screen.getByTestId("target").getAttribute("data-source")).toBe("e1@target/i/target");
    // A group with no tracks has no row in the track list to back it.
    expect(screen.getByTestId("other").hasAttribute("data-source")).toBe(false);
  });

  it("hides a collapsed group's contents", () => {
    renderTree(tree, { target: false });
    expect(rows().map(([id]) => id)).toEqual(["target", "other", "color", "color-r", "color-g"]);
  });
});
