import { describe, expect, it } from "vitest";
import { appendComputedRowIds, computedRowId, computedSourceRows } from "../computed-rows";
import { computedTrace } from "../functions/computed-trace";
import { matchesSourceRowQuery } from "../functions/filter-visible-source-row-ids";
import { createAnimationStore } from "../store";
import { createMinimalAnimationStore } from "../test-fixtures/animation-store-factory";

const rows = [{ id: "motor", name: "Motor output", color: "#ff0000" }];
const id = computedRowId("motor");

describe("host computed rows", () => {
  it("derives a keyless row without an animation, namespace or track", () => {
    const store = createAnimationStore({ computedRows: rows });
    const state = store.getState();
    expect(state.instancedTrackSources[id]).toMatchObject({
      kind: "computed",
      data: [],
      name: "Motor output",
    });
    expect(state.sourceRowIds).toEqual({ flat: [id], spline: [id] });
    expect(state.derivedSnapshot?.rows[id]?.trackKeys).toEqual([]);
    expect(state.derivedSnapshot?.rows[id]?.computed.virtualFrames).toEqual([]);
    expect(state.derivedSnapshot?.rows[id]?.computed.selection).toEqual([]);
    expect(state.derivedSnapshot?.rows[id]?.computed.render?.markers).toEqual([]);
    store.getState().selectAll();
    expect(store.getState().selectionState.keypoints.size).toBe(0);
    expect(store.getState().tracks).toEqual({});
  });

  it("updates and removes host rows without changing authored keys, selection or saves", () => {
    const store = createMinimalAnimationStore();
    const before = store.getState();
    const saved = before.getAnimationsToSave();
    before.addView({ id: "view" });
    store.setState({ computedRows: rows });
    expect(store.getState().sourceRowIdsByView.view.flat).toContain(id);
    store.getState().selectAll();
    expect([...store.getState().selectionState.keypoints.keys()]).not.toContain(id);
    const selected = store.getState().selectionState;
    store.setState({ computedRows: [{ ...rows[0], name: "Sent values" }] });
    expect(store.getState().instancedTrackSources[id]?.name).toBe("Sent values");
    expect(store.getState().selectionState).toBe(selected);
    expect(store.getState().tracks).toBe(before.tracks);
    expect(store.getState().getAnimationsToSave()).toEqual(saved);
    store.setState({ computedRows: [] });
    expect(store.getState().instancedTrackSources[id]).toBeUndefined();
    expect(store.getState().sourceRowIds.flat).not.toContain(id);
    expect(store.getState().derivedSnapshot?.rows[id]).toBeUndefined();
  });

  it("honors host visibility, per-view hiding and text filters independently of groups", () => {
    const store = createAnimationStore({ computedRows: rows });
    store.getState().addView({ id: "shown" });
    store.getState().addView({ id: "hidden", hiddenSourceTrackIds: [id] });
    expect(store.getState().sourceRowIdsByView.shown.spline).toContain(id);
    expect(store.getState().sourceRowIdsByView.hidden.spline).not.toContain(id);
    expect(
      matchesSourceRowQuery(id, "motor output", {
        sourceRows: store.getState().instancedTrackSources,
        tracks: {},
        animatables: {},
      }),
    ).toBe(true);
    store.setState({ computedRows: [{ ...rows[0], visible: false }] });
    expect(store.getState().sourceRowIds.flat).not.toContain(id);
    expect(store.getState().sourceRowIdsByView.shown.flat).not.toContain(id);
    expect(appendComputedRowIds({ flat: [], spline: [] }, rows, new Set([id])).flat).toEqual([]);
    expect(computedSourceRows(rows)[id].data).toEqual([]);
  });
});

describe("computed trace samples", () => {
  it("keeps host order and splits invalid samples without producing invalid bounds", () => {
    expect(
      computedTrace([
        [100, -2],
        [200, 3],
        [300, NaN],
        [400, 4],
        [500, 1],
      ]),
    ).toEqual({
      runs: [
        [
          [100, -2],
          [200, 3],
        ],
        [
          [400, 4],
          [500, 1],
        ],
      ],
      bounds: { min: -2, max: 4 },
    });
    expect(
      computedTrace([
        [Infinity, 5],
        [0, NaN],
      ]),
    ).toEqual({ runs: [], bounds: { min: 0, max: 1 } });
    expect(computedTrace()).toEqual({ runs: [], bounds: { min: 0, max: 1 } });
    expect(computedTrace([[5, 7]])).toEqual({ runs: [], bounds: { min: 7, max: 7 } });
    expect(
      computedTrace([
        [0, 7],
        [5, 7],
      ]),
    ).toEqual({
      runs: [
        [
          [0, 7],
          [5, 7],
        ],
      ],
      bounds: { min: 7, max: 7 },
    });
  });
});
