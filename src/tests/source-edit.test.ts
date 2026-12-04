import { describe, expect, it } from "vitest";
import { controlName } from "../functions/control-appearance";
import { resolveSourceRef } from "../functions/source-ref";
import type { Source, SourceRow, SourceRowData } from "../types/util/source";
import {
  createTestAnimationStore,
  TRACK_IDS,
  ANIMATABLE_IDS,
} from "../test-fixtures/animation-store-factory";

/** Build a SourceRowData with only the fields resolveSourceRef reads. */
function datum(partial: Partial<SourceRowData>): SourceRowData {
  return {
    editable: true,
    selectable: true,
    layerBand: 0,
    animationId: "",
    namespaceId: "",
    instanceId: "",
    type: "group",
    trackId: "",
    animatableId: "",
    ...partial,
  } as SourceRowData;
}

function groupRow(sourceType: SourceRow["sourceType"], data: SourceRowData[]): SourceRow {
  return { id: "row", isGroup: true, sourceType, data };
}

describe("resolveSourceRef", () => {
  it("resolves entity rows to an entity ref carrying the opaque namespaceId", () => {
    const ref = resolveSourceRef(groupRow("entity", [datum({ namespaceId: "robot-1@target" })]));
    // No entity-id derivation here — the host owns the namespace-id convention.
    expect(ref).toEqual({ kind: "entity", namespaceId: "robot-1@target" });
  });

  it("resolves instance rows to an animation ref", () => {
    const ref = resolveSourceRef(
      groupRow("instance", [
        datum({ animationId: "anim-1", instanceId: "inst-1", namespaceId: "robot-1@target" }),
      ]),
    );
    expect(ref).toEqual({
      kind: "animation",
      animationId: "anim-1",
      instanceId: "inst-1",
      namespaceId: "robot-1@target",
    });
  });

  it("resolves a composite group to an animatable ref when components share one animatable", () => {
    const ref = resolveSourceRef(
      groupRow("vector3", [
        datum({ animatableId: "pos", trackId: "t.x" }),
        datum({ animatableId: "pos", trackId: "t.y" }),
      ]),
    );
    expect(ref).toEqual({ kind: "animatable", animatableId: "pos" });
  });

  it("falls back to a local trackGroup when a composite group's components differ", () => {
    const ref = resolveSourceRef(
      groupRow("vector3", [
        datum({ animatableId: "a", trackId: "t1" }),
        datum({ animatableId: "b", trackId: "t2" }),
      ]),
    );
    expect(ref).toEqual({ kind: "trackGroup", trackIds: ["t1", "t2"] });
  });

  it("resolves structural groups to a local trackGroup", () => {
    const ref = resolveSourceRef(
      groupRow("group", [datum({ trackId: "t1" }), datum({ trackId: "t2" })]),
    );
    expect(ref).toEqual({ kind: "trackGroup", trackIds: ["t1", "t2"] });
  });

  it("resolves nothing to rename for a host's group, whose name is the host's", () => {
    const row = groupRow("group", [datum({ trackId: "t1" }), datum({ trackId: "t2" })]);
    expect(resolveSourceRef({ ...row, hostOwned: true })).toBeUndefined();
  });

  it("resolves leaf rows to a track ref", () => {
    const ref = resolveSourceRef({
      id: "row",
      isGroup: false,
      data: [datum({ trackId: "t1" })],
    });
    expect(ref).toEqual({ kind: "track", trackId: "t1" });
  });
});

describe("editSource default (animation package ownership)", () => {
  it("renames a track via the track ref", () => {
    const store = createTestAnimationStore();
    const handled = store.getState().editSource(
      { kind: "track", trackId: TRACK_IDS.OPACITY },
      {
        name: "Alpha",
      },
    );
    expect(handled).toBe(true);
    // A track's rename names its control; the animation's track is unchanged.
    const state = store.getState();
    const track = state.tracks[TRACK_IDS.OPACITY];
    expect(state.controlOverrides?.[track.animatableId]).toEqual({ name: "Alpha" });
    expect(track.name).not.toBe("Alpha");
  });

  it("renames a track of no control as the track itself", () => {
    const store = createTestAnimationStore();
    store.setState((state) => ({
      tracks: {
        ...state.tracks,
        [TRACK_IDS.OPACITY]: { ...state.tracks[TRACK_IDS.OPACITY], animatableId: "" },
      },
    }));
    store.getState().editSource({ kind: "track", trackId: TRACK_IDS.OPACITY }, { name: "Alpha" });
    expect(store.getState().tracks[TRACK_IDS.OPACITY].name).toBe("Alpha");
    expect(store.getState().controlOverrides ?? {}).toEqual({});
  });

  it("renames an animatable as its control override, leaving the model's name", () => {
    const store = createTestAnimationStore();
    const before = store.getState().animatables[ANIMATABLE_IDS.OPACITY];
    const handled = store
      .getState()
      .editSource(
        { kind: "animatable", animatableId: ANIMATABLE_IDS.OPACITY },
        { name: "Alpha A" },
      );
    expect(handled).toBe(true);
    const state = store.getState();
    expect(state.controlOverrides?.[ANIMATABLE_IDS.OPACITY]).toEqual({ name: "Alpha A" });
    expect(state.animatables[ANIMATABLE_IDS.OPACITY]).toBe(before);
    expect(controlName(state, ANIMATABLE_IDS.OPACITY)).toBe("Alpha A");
  });

  it("names the renamed animatable's group rows ahead of the group name its tracks store", () => {
    const store = createTestAnimationStore();
    const tracksBefore = store.getState().tracks;
    const grouped = Object.values(tracksBefore).find((track) => track.groupName !== undefined);
    expect(grouped).toBeTruthy();
    const animatableId = grouped!.animatableId.split(".")[0];

    store.getState().editSource({ kind: "animatable", animatableId }, { name: "Renamed" });

    // The animation keeps the group name it stores; the row shows the control's name.
    const state = store.getState();
    expect(state.tracks[grouped!.id].groupName).toBe(grouped!.groupName);
    const groupId = grouped!.id.split(".")[0];
    const names: string[] = [];
    const visit = (sources: Source[]) =>
      sources.forEach((source) => {
        if (!("children" in source)) return;
        if (source.groupId === groupId) names.push(source.name ?? "");
        visit(source.children);
      });
    visit(state.globalSourceTree);
    expect(names.length).toBeGreaterThan(0);
    names.forEach((name) => expect(name).toBe("Renamed"));
  });

  it("updates the group label via a trackGroup ref", () => {
    const store = createTestAnimationStore();
    const childIds = Object.keys(store.getState().tracks).filter((id) =>
      id.startsWith(`${TRACK_IDS.POSITION}.`),
    );
    const handled = store.getState().editSource(
      { kind: "trackGroup", trackIds: childIds },
      {
        name: "Pos",
      },
    );
    expect(handled).toBe(true);
    // The group of one control's axis tracks names that control.
    const state = store.getState();
    const parent = state.tracks[childIds[0]].animatableId.split(".")[0];
    expect(state.controlOverrides?.[parent]).toEqual({ name: "Pos" });
  });

  it("keeps the group name a grouping of several controls' tracks stores", () => {
    const store = createTestAnimationStore();
    const tracks = Object.values(store.getState().tracks);
    const [first] = tracks;
    const other = tracks.find(
      (track) => track.animatableId.split(".")[0] !== first.animatableId.split(".")[0],
    )!;
    store
      .getState()
      .editSource({ kind: "trackGroup", trackIds: [first.id, other.id] }, { name: "Mixed" });
    const state = store.getState();
    expect(state.tracks[first.id].groupName).toBe("Mixed");
    expect(state.tracks[other.id].groupName).toBe("Mixed");
    expect(state.controlOverrides ?? {}).toEqual({});
  });

  it("canEditSource reports only the kinds the animation default owns", () => {
    const store = createTestAnimationStore();
    const can = store.getState().canEditSource;
    expect(can({ kind: "track", trackId: "t" })).toBe(true);
    expect(can({ kind: "trackGroup", trackIds: ["t"] })).toBe(true);
    expect(can({ kind: "animatable", animatableId: "a" })).toBe(true);
    // Not owned by the animation package — a host (studio) reports these.
    expect(can({ kind: "entity", namespaceId: "e@t" })).toBe(false);
    expect(can({ kind: "animation", animationId: "a", instanceId: "i", namespaceId: "e@t" })).toBe(
      false,
    );
  });

  it("does not own entity or animation sources (returns false for host override)", () => {
    const store = createTestAnimationStore();
    expect(store.getState().editSource({ kind: "entity", namespaceId: "e@t" }, { name: "X" })).toBe(
      false,
    );
    expect(
      store
        .getState()
        .editSource(
          { kind: "animation", animationId: "a", instanceId: "i", namespaceId: "e@t" },
          { name: "X" },
        ),
    ).toBe(false);
  });
});
