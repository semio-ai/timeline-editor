// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
    label?: string;
    expanded?: boolean;
    onToggle?: (next: boolean) => void;
    addTrackRefusal?: string;
    addTrackRefusals?: Record<string, string>;
  }) => (
    <button
      type="button"
      data-testid={props.groupId ?? props.animatableId}
      data-source={props.sourceRowId}
      data-depth={props.depth}
      data-children={props.childAnimatableIds?.join(",")}
      data-label={props.label}
      data-expanded={props.expanded === undefined ? undefined : String(props.expanded)}
      data-refusal={
        props.addTrackRefusal ?? (Object.keys(props.addTrackRefusals ?? {}).join(",") || undefined)
      }
      onClick={() => props.onToggle?.(!props.expanded)}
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
        ["host:target", "host:translation", "x"].map((id) => [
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
      "e1@target/i/host:translation",
    );
    expect(screen.getByTestId("target").getAttribute("data-source")).toBe(
      "e1@target/i/host:target",
    );
    // A group with no tracks has no row in the track list to back it.
    expect(screen.getByTestId("other").hasAttribute("data-source")).toBe(false);
  });

  it("hides a collapsed group's contents", () => {
    renderTree(tree, { "host:target": false });
    expect(rows().map(([id]) => id)).toEqual(["target", "other", "color", "color-r", "color-g"]);
  });
});

describe("host groups beside the list's own grouping", () => {
  const entry = (animatableId: string) => ({
    instanceId: "i",
    namespaceId: "e1@target",
    animatableId,
    type: "group",
  });
  function renderHost(
    tree: ControlListGroup[],
    {
      rows = {},
      controlOverrides,
      getGroupLabel,
      onGroupToggle,
      getGroupProps,
      addTrackRefusal,
      animatableIds = ["light.r", "light.g"],
    }: {
      animatableIds?: string[];
      addTrackRefusal?: (animatableId: string) => string | undefined;
      rows?: Record<string, ReturnType<typeof entry>[]>;
      controlOverrides?: Record<string, { name?: string }>;
      getGroupLabel?: (groupId: string) => string;
      onGroupToggle?: (groupId: string, expanded: boolean) => void;
      getGroupProps?: (context: { groupId: string; hostGroup: boolean }) => object;
    } = {},
  ) {
    const store = createStore(() => ({
      selectionState: { instanceId: "i" },
      controlOverrides,
      animatables: {
        "light.r": {
          id: "light.r",
          name: "Light R",
          type: "number",
          group: { id: "light", axis: "r", order: 0 },
        },
        "light.g": {
          id: "light.g",
          name: "Light G",
          type: "number",
          group: { id: "light", axis: "g", order: 1 },
        },
      },
      instancedTrackSources: Object.fromEntries(
        Object.entries(rows).map(([id, data]) => [id, { id, data }]),
      ),
    }));
    return render(
      <AnimationContext.Provider value={store as unknown as AnimationStore}>
        <AnimatableControlList
          animatableIds={animatableIds}
          sourceNamespaceId="e1@target"
          sourceInstanceId="i"
          tree={tree}
          getGroupLabel={getGroupLabel}
          onGroupToggle={onGroupToggle}
          getGroupProps={getGroupProps}
          addTrackRefusal={addTrackRefusal}
        />
      </AnimationContext.Provider>,
    );
  }
  const ids = () => screen.getAllByTestId(/.+/).map((row) => row.dataset.testid);

  it("keeps a host group apart from an axis group sharing its id, reporting the host's id", () => {
    const onGroupToggle = vi.fn();
    renderHost([{ id: "light", label: "Lights", animatableIds: ["light.r", "light.g"] }], {
      rows: { "e1@target/i/host:light": [entry("light.r"), entry("light.g")] },
      onGroupToggle,
    });
    expect(ids()).toEqual(["light", "light", "light.r", "light.g"]);
    const [host, axes] = screen.getAllByTestId("light");
    expect(host.dataset.label).toBe("Lights");
    expect(host.dataset.source).toBe("e1@target/i/host:light");
    expect(axes.dataset.depth).toBe("1");

    // Collapsing the axis group leaves the host group open, and the host hears
    // its own group's id either way.
    fireEvent.click(axes);
    expect(screen.getAllByTestId("light").map((row) => row.dataset.expanded)).toEqual([
      "true",
      "false",
    ]);
    expect(onGroupToggle).toHaveBeenLastCalledWith("light", false);
    fireEvent.click(screen.getAllByTestId("light")[0]);
    expect(screen.getAllByTestId("light")[0].dataset.expanded).toBe("false");
    expect(onGroupToggle).toHaveBeenCalledTimes(2);
    expect(onGroupToggle).toHaveBeenLastCalledWith("light", false);
  });

  it("draws a vector split across two host groups as an axis group in each, apart", () => {
    const onGroupToggle = vi.fn();
    renderHost(
      [
        { id: "warm", label: "Warm", animatableIds: ["light.r"] },
        { id: "cool", label: "Cool", animatableIds: ["light.g"] },
      ],
      {
        rows: {
          "e1@target/i/light@host:warm": [entry("light.r")],
          "e1@target/i/light@host:cool": [entry("light.g")],
        },
        onGroupToggle,
      },
    );
    expect(ids()).toEqual(["warm", "light", "light.r", "cool", "light", "light.g"]);
    const [warmAxes, coolAxes] = screen.getAllByTestId("light");
    expect(warmAxes.dataset.source).toBe("e1@target/i/light@host:warm");
    expect(coolAxes.dataset.source).toBe("e1@target/i/light@host:cool");

    fireEvent.click(warmAxes);
    expect(screen.getAllByTestId("light").map((row) => row.dataset.expanded)).toEqual([
      "false",
      "true",
    ]);
    expect(onGroupToggle).toHaveBeenLastCalledWith("light", false);
  });

  it("draws a control the host's groups leave out after them, as the track list does its track", () => {
    renderHost([{ id: "rig", label: "Rig", animatableIds: ["light.r"] }]);
    expect(ids()).toEqual(["rig", "light", "light.r", "light", "light.g"]);
    const [, unplaced] = screen.getAllByTestId("light");
    expect(unplaced.dataset.depth).toBe("0");
  });

  it("gives one refusal rule to a control and to each group holding it", () => {
    renderHost([{ id: "rig", label: "Rig", animatableIds: ["light.r", "light.g"] }], {
      addTrackRefusal: (id) => (id === "light.g" ? "Arming inputs cannot be animated." : undefined),
    });
    expect(screen.getByTestId("light.g").dataset.refusal).toBe("Arming inputs cannot be animated.");
    expect(screen.getByTestId("light.r").dataset.refusal).toBeUndefined();
    expect(screen.getByTestId("rig").dataset.refusal).toBe("light.g");
    expect(screen.getByTestId("light").dataset.refusal).toBe("light.g");
  });

  it("reads an empty list of host groups as none, grouping the controls itself", () => {
    renderHost([]);
    expect(ids()).toEqual(["light", "light.r", "light.g"]);
  });

  it("draws only the controls the list is given, wherever the host's groups place others", () => {
    renderHost([{ id: "rig", label: "Rig", animatableIds: ["light.r", "light.g"] }], {
      animatableIds: ["light.r"],
    });
    expect(ids()).toEqual(["rig", "light", "light.r"]);
    expect(screen.getByTestId("rig").dataset.children).toBe("light.r");
  });

  it("tells the host which of two groups sharing an id is its own", () => {
    const seen: [string, boolean][] = [];
    renderHost([{ id: "light", label: "Lights", animatableIds: ["light.r", "light.g"] }], {
      getGroupProps: ({ groupId, hostGroup }) => {
        seen.push([groupId, hostGroup]);
        return {};
      },
    });
    expect(seen.slice(0, 2)).toEqual([
      ["light", true],
      ["light", false],
    ]);
  });

  it("backs a host group with its own row, never a view's filtered copy of it", () => {
    renderHost([{ id: "rig", label: "Rig", animatableIds: ["light.r", "light.g"] }], {
      rows: {
        "e1@target/i/host:rig": [entry("light.r"), entry("light.g")],
        "filtered:v1:e1@target/i/host:rig": [entry("light.r"), entry("light.g")],
      },
    });
    expect(screen.getByTestId("rig").dataset.source).toBe("e1@target/i/host:rig");
  });

  it("names a host group's axis bucket by its control's rename, unless the host labels groups", () => {
    const tree = [{ id: "rig", label: "Rig", animatableIds: ["light.r", "light.g"] }];
    renderHost(tree, { controlOverrides: { light: { name: "Lamp" } } });
    expect(screen.getByTestId("light").dataset.label).toBe("Lamp");
    cleanup();
    renderHost(tree, {
      controlOverrides: { light: { name: "Lamp" } },
      getGroupLabel: (groupId) => `host ${groupId}`,
    });
    expect(screen.getByTestId("light").dataset.label).toBe("host light");
  });
});
