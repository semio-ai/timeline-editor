import { describe, expect, it } from "vitest";
import {
  heldEmphasisRowId,
  isAnimatableEmphasized,
  isRowEmphasized,
  ownEmphasisTargets,
  type EmphasisTarget,
} from "../functions/emphasis";
import { releaseEmphasis, setEmphasis, setLinkedEmphasis } from "../actions/selection";
import type { AnimationData } from "../store-types";
import type { SourceRow } from "../types";

type State = Parameters<typeof isRowEmphasized>[0];

function row(id: string, animatableIds: string[], namespaceId = "robot"): SourceRow {
  return {
    id,
    data: animatableIds.map((animatableId) => ({
      editable: true,
      selectable: true,
      layerBand: "foreground-selected" as SourceRow["data"][number]["layerBand"],
      animationId: "anim",
      namespaceId,
      instanceId: "inst",
      type: "number" as const,
      trackId: `track-${animatableId}`,
      animatableId,
    })),
  };
}

const ROWS: Record<string, SourceRow> = {
  shoulder: row("shoulder", ["shoulder"]),
  elbow: row("elbow", ["elbow"]),
  arm: row("arm", ["shoulder", "elbow"]),
  "other-shoulder": row("other-shoulder", ["shoulder"], "other"),
};

function state(overrides: Partial<State> = {}): State {
  return {
    emphasisRowId: null,
    emphasisTargets: [],
    linkedEmphasis: [],
    dragState: undefined,
    instancedTrackSources: ROWS,
    ...overrides,
  };
}

const target = (animatableId: string, namespaceId = "robot"): EmphasisTarget => ({
  namespaceId,
  animatableId,
});

const drag = (rowId: string) =>
  ({ anchor: { rowId, keypointId: "k", trackId: "t" } }) as AnimationData["dragState"];

describe("emphasis", () => {
  it("holds the dragged row whatever the pointer is over", () => {
    const dragging = state({ emphasisRowId: "elbow", dragState: drag("shoulder") });
    expect(heldEmphasisRowId(dragging)).toBe("shoulder");
    expect(isRowEmphasized(dragging, "shoulder")).toBe(true);
    expect(isRowEmphasized(dragging, "elbow")).toBe(false);
    expect(heldEmphasisRowId(state({ emphasisRowId: "elbow" }))).toBe("elbow");
  });

  it("drops a hovered control's own targets while a drag holds a row", () => {
    const dragging = state({ emphasisTargets: [target("elbow")], dragState: drag("shoulder") });
    expect(ownEmphasisTargets(dragging)).toEqual([target("shoulder")]);
    expect(ownEmphasisTargets(state({ emphasisTargets: [target("elbow")] }))).toEqual([
      target("elbow"),
    ]);
  });

  it("sends out the held row's animatables once each, and never the host's own", () => {
    const hovered = state({
      emphasisRowId: "arm",
      emphasisTargets: [target("elbow")],
      linkedEmphasis: [target("wrist")],
    });
    expect(ownEmphasisTargets(hovered)).toEqual([target("shoulder"), target("elbow")]);
  });

  it("lights a row for a linked hover only when every animatable it shows is linked", () => {
    const one = state({ linkedEmphasis: [target("shoulder")] });
    expect(isRowEmphasized(one, "shoulder")).toBe(true);
    expect(isRowEmphasized(one, "arm")).toBe(false);
    expect(isRowEmphasized(one, "other-shoulder")).toBe(false);
    const both = state({ linkedEmphasis: [target("shoulder"), target("elbow")] });
    expect(isRowEmphasized(both, "arm")).toBe(true);
  });

  it("does not light a row with nothing in it, or one that is not there", () => {
    const linked = state({
      linkedEmphasis: [target("shoulder")],
      instancedTrackSources: { ...ROWS, empty: row("empty", []) },
    });
    expect(isRowEmphasized(linked, "empty")).toBe(false);
    expect(isRowEmphasized(linked, "missing")).toBe(false);
  });

  it("lights a control for the editor's emphasis and for the host's, by namespace", () => {
    const fromRow = state({ emphasisRowId: "arm" });
    expect(isAnimatableEmphasized(fromRow, "robot", "elbow")).toBe(true);
    expect(isAnimatableEmphasized(fromRow, "other", "elbow")).toBe(false);
    expect(isAnimatableEmphasized(fromRow, undefined, "elbow")).toBe(true);
    const fromHost = state({ linkedEmphasis: [target("shoulder", "other")] });
    expect(isAnimatableEmphasized(fromHost, "other", "shoulder")).toBe(true);
    expect(isAnimatableEmphasized(fromHost, "robot", "shoulder")).toBe(false);
  });
});

describe("emphasis actions", () => {
  function run(initial: Partial<AnimationData>) {
    let current = initial as AnimationData;
    const set = ((update: (s: AnimationData) => Partial<AnimationData> | AnimationData) => {
      const next = update(current);
      current = next === current ? current : { ...current, ...next };
    }) as Parameters<typeof setEmphasis>[0];
    return { set, get: () => current };
  }

  it("releases the pointer's emphasis only while it is still on that row", () => {
    const store = run({ emphasisRowId: "elbow", emphasisTargets: [target("elbow")] });
    releaseEmphasis(store.set, "shoulder");
    expect(store.get().emphasisRowId).toBe("elbow");
    releaseEmphasis(store.set, "elbow");
    expect(store.get().emphasisRowId).toBeNull();
    expect(store.get().emphasisTargets).toEqual([]);
  });

  it("leaves the state alone when nothing changes", () => {
    const store = run({ emphasisRowId: "elbow", emphasisTargets: [], linkedEmphasis: [] });
    const before = store.get();
    setEmphasis(store.set, "elbow", []);
    setLinkedEmphasis(store.set, []);
    expect(store.get()).toBe(before);
    setLinkedEmphasis(store.set, [target("elbow")]);
    expect(store.get().linkedEmphasis).toEqual([target("elbow")]);
  });
});
