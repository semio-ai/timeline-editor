import { produce } from "immer";
import { describe, expect, it } from "vitest";
import { updateKeypoint } from "../actions/update-keypoint";
import { createMinimalAnimationStore } from "../test-fixtures/animation-store-factory";
import { testTrackEvaluator } from "../test-fixtures/track-evaluator";
import { trackCurve } from "../functions/track-curve";

function emptyTrack() {
  const store = createMinimalAnimationStore({ trackEvaluator: testTrackEvaluator });
  store.getState().playerStore.getState().resetPlayer(0);
  const trackId = Object.keys(store.getState().tracks)[0];
  const state = produce(store.getState(), (draft) => {
    draft.tracks[trackId].points = [];
    draft.animatables[draft.tracks[trackId].animatableId].default = 0;
  });
  return { state, trackId };
}

describe("numeric key updates", () => {
  it("inserts one authored value on the first edit at the current stamp", () => {
    const { state, trackId } = emptyTrack();
    const next = produce(state, (draft) => {
      updateKeypoint(draft, trackId, { stamp: 0, value: 0.44 });
    });
    expect(next.tracks[trackId].points).toHaveLength(1);
    expect(next.tracks[trackId].points[0]).toMatchObject({ stamp: 0, value: 0.44 });
    expect(trackCurve(next.tracks[trackId], testTrackEvaluator)?.(0)).toBe(0.44);
    const edited = produce(next, (draft) => {
      updateKeypoint(draft, trackId, { id: undefined, stamp: 0, value: 0.45 });
    });
    expect(edited.tracks[trackId].points).toHaveLength(1);
    expect(edited.tracks[trackId].points[0].value).toBe(0.45);
    expect(edited.tracks[trackId].points[0].id).toBe(next.tracks[trackId].points[0].id);
    const withoutStamp = produce(edited, (draft) => {
      updateKeypoint(draft, trackId, { value: 0.46 });
    });
    expect(withoutStamp.tracks[trackId].points).toHaveLength(1);
    expect(withoutStamp.tracks[trackId].points[0]).toMatchObject({
      id: next.tracks[trackId].points[0].id,
      value: 0.46,
    });
  });

  it("updates an existing duplicate stamp without an id or a crash", () => {
    const { state, trackId } = emptyTrack();
    const next = produce(state, (draft) => {
      draft.tracks[trackId].points = [
        { id: "first", stamp: 0, value: 0 },
        { id: "second", stamp: 0, value: 1 },
      ];
      updateKeypoint(draft, trackId, { stamp: 0, value: 0.44 });
    });
    expect(next.tracks[trackId].points).toEqual([
      { id: "first", stamp: 0, value: 0.44 },
      { id: "second", stamp: 0, value: 1 },
    ]);
    const again = produce(next, (draft) => {
      updateKeypoint(draft, trackId, { stamp: 0, value: 0.45 });
    });
    expect(again.tracks[trackId].points).toEqual([
      { id: "first", stamp: 0, value: 0.45 },
      { id: "second", stamp: 0, value: 1 },
    ]);
  });

  it("applies a first functional value update to the default without a duplicate seed", () => {
    const { state, trackId } = emptyTrack();
    const next = produce(state, (draft) => {
      updateKeypoint(draft, trackId, {
        id: "delta",
        stamp: 0,
        value: (current) => (current as number) + 0.44,
      });
    });
    expect(next.tracks[trackId].points).toHaveLength(1);
    expect(next.tracks[trackId].points[0]).toMatchObject({ stamp: 0, value: 0.44 });
    expect(trackCurve(next.tracks[trackId], testTrackEvaluator)?.(0)).toBe(0.44);
  });

  it("uses explicit identity when the destination stamp belongs to another key", () => {
    const { state, trackId } = emptyTrack();
    const next = produce(state, (draft) => {
      draft.tracks[trackId].points = [
        { id: "first", stamp: 0, value: 0 },
        { id: "second", stamp: 100, value: 1 },
      ];
      updateKeypoint(draft, trackId, { id: "second", stamp: 0, value: 2 });
    });
    expect(next.tracks[trackId].points).toEqual([
      { id: "first", stamp: 0, value: 0 },
      { id: "second", stamp: 0, value: 2 },
    ]);
  });

  it("preserves a supplied new identity and intentional duplicate stamps", () => {
    const { state, trackId } = emptyTrack();
    const next = produce(state, (draft) => {
      draft.tracks[trackId].points = [{ id: "first", stamp: 0, value: 0 }];
      updateKeypoint(draft, trackId, { id: "second", stamp: 0, value: 2 });
    });
    expect(next.tracks[trackId].points.map(({ id, value }) => ({ id, value }))).toEqual([
      { id: "first", value: 0 },
      { id: "second", value: 2 },
    ]);
  });

  it("retains a default seed when authoring at a different stamp", () => {
    const { state, trackId } = emptyTrack();
    const next = produce(state, (draft) => {
      updateKeypoint(draft, trackId, { stamp: 100, value: 2 });
    });
    expect(next.tracks[trackId].points.map(({ stamp, value }) => ({ stamp, value }))).toEqual([
      { stamp: 0, value: 0 },
      { stamp: 100, value: 2 },
    ]);
  });
});
