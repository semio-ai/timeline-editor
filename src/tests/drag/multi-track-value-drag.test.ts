import { afterEach, describe, expect, it } from "vitest";
import type { AnimationStore } from "../../store";
import type { ValueDragsStartInput } from "../../types";
import { buildTrackKey } from "../../utils/track-key";
import {
  createTestAnimationStore,
  INSTANCE_IDS,
  NAMESPACE_IDS,
  TRACK_IDS,
} from "../../test-fixtures/animation-store-factory";
import { flushMicrotasks } from "../utils/flush-microtasks";
import { clearSelection } from "../../functions/selection-state-manager";
import { StandardTransitionType } from "../../types";

const MODS = { alt: false, shift: false, meta: false };
const rowOf = (trackId: string) =>
  buildTrackKey(NAMESPACE_IDS.ALPHA, INSTANCE_IDS.ALPHA_SHARED, trackId);
const keyOf = rowOf;

describe("a value drag over several tracks", () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => {
    cleanup?.();
    cleanup = undefined;
  });

  /** A store showing the shared instance; `subscribed` builds derived snapshots. */
  const setup = async (subscribed = true) => {
    const store = createTestAnimationStore({
      includeNamespaceA: true,
      includeNamespaceB: false,
      activeInstance: INSTANCE_IDS.ALPHA_SHARED,
    });
    if (subscribed) {
      cleanup = store.getState().initAnimationSubscriptions();
      await flushMicrotasks();
    }
    return store;
  };

  /** The scale track's second key: a stamp the opacity track holds no key at. */
  const stampOfScaleKey = (store: AnimationStore) => {
    const scale = store.getState().tracks[TRACK_IDS.SCALE];
    const key = scale.points[1];
    const opacity = store.getState().tracks[TRACK_IDS.OPACITY];
    expect(opacity.points.some((point) => Math.abs(point.stamp - key.stamp) < 1)).toBe(false);
    return key;
  };

  const start = (
    store: AnimationStore,
    worldStamp: number,
    extra?: Partial<ValueDragsStartInput>,
  ) =>
    store.getState().startValueDrags({
      namespaceId: NAMESPACE_IDS.ALPHA,
      instanceId: INSTANCE_IDS.ALPHA_SHARED,
      worldStamp,
      tracks: [TRACK_IDS.SCALE, TRACK_IDS.OPACITY].map((trackId) => ({
        trackId,
        rowId: rowOf(trackId),
      })),
      ...extra,
    });

  const previewOf = (store: AnimationStore, trackId: string) =>
    store.getState().derivedSnapshot?.tracks?.[keyOf(trackId)]?.preview?.track?.points;

  it("previews every track it gives a value at the one stamp, leaving the stored tracks alone", async () => {
    const store = await setup();
    const key = stampOfScaleKey(store);
    const before = store.getState().tracks;
    start(store, key.stamp);
    store.getState().updateValueDrags({
      values: { [TRACK_IDS.SCALE]: 0.25, [TRACK_IDS.OPACITY]: 0.75 },
      modifiers: MODS,
    });
    await flushMicrotasks();

    expect(store.getState().tracks).toBe(before);
    const scale = previewOf(store, TRACK_IDS.SCALE)!;
    expect(scale.find((point) => point.id === key.id)?.value).toBe(0.25);
    expect(scale).toHaveLength(before[TRACK_IDS.SCALE].points.length);
    // The opacity track held no key there: the preview shows the one the drag inserts.
    const opacity = previewOf(store, TRACK_IDS.OPACITY)!;
    expect(opacity).toHaveLength(before[TRACK_IDS.OPACITY].points.length + 1);
    expect(opacity.find((point) => point.stamp === key.stamp)?.value).toBe(0.75);
    // Both keys are the selection, so each row draws its key as dragged.
    const selected = store.getState().selectionState.keypoints;
    expect([...selected.keys()].sort()).toEqual([TRACK_IDS.OPACITY, TRACK_IDS.SCALE].sort());
  });

  it("neither previews nor writes a track it gives no value, inserted key included", async () => {
    const store = await setup();
    const key = stampOfScaleKey(store);
    const opacity = store.getState().tracks[TRACK_IDS.OPACITY];
    start(store, key.stamp);
    store.getState().updateValueDrags({ values: { [TRACK_IDS.SCALE]: 0.25 }, modifiers: MODS });
    await flushMicrotasks();

    expect(previewOf(store, TRACK_IDS.OPACITY)).toBeUndefined();
    expect(store.getState().selectionState.keypoints.has(TRACK_IDS.OPACITY)).toBe(false);
    store.getState().commitValueDrag();
    expect(store.getState().tracks[TRACK_IDS.OPACITY]).toBe(opacity);
    expect(
      store.getState().tracks[TRACK_IDS.SCALE].points.find((point) => point.id === key.id)?.value,
    ).toBe(0.25);
  });

  it("follows a track joining and leaving the drag mid-gesture", async () => {
    const store = await setup();
    const key = stampOfScaleKey(store);
    start(store, key.stamp);
    store.getState().updateValueDrags({ values: { [TRACK_IDS.OPACITY]: 0.5 }, modifiers: MODS });
    // The first track with a value anchors the drag.
    expect(store.getState().dragState?.anchor.trackId).toBe(TRACK_IDS.OPACITY);
    store.getState().updateValueDrags({
      values: { [TRACK_IDS.SCALE]: 0.3, [TRACK_IDS.OPACITY]: 0.5 },
      modifiers: MODS,
    });
    expect(store.getState().dragState?.anchor.trackId).toBe(TRACK_IDS.SCALE);
    store.getState().updateValueDrags({ values: { [TRACK_IDS.SCALE]: 0.35 }, modifiers: MODS });
    await flushMicrotasks();
    expect(previewOf(store, TRACK_IDS.OPACITY)).toBeUndefined();
    expect(previewOf(store, TRACK_IDS.SCALE)?.find((point) => point.id === key.id)?.value).toBe(
      0.35,
    );
  });

  it("commits every track it previewed in one write", async () => {
    const store = await setup();
    const key = stampOfScaleKey(store);
    start(store, key.stamp);
    store.getState().updateValueDrags({
      values: { [TRACK_IDS.SCALE]: 0.25, [TRACK_IDS.OPACITY]: 0.75 },
      modifiers: MODS,
    });
    await flushMicrotasks();
    const previewed = {
      scale: previewOf(store, TRACK_IDS.SCALE),
      opacity: previewOf(store, TRACK_IDS.OPACITY),
    };

    const writes: unknown[] = [];
    const stop = store.subscribe(
      (state) => state.tracks,
      (tracks) => writes.push(tracks),
    );
    store.getState().commitValueDrag();
    stop();

    expect(writes).toHaveLength(1);
    expect(store.getState().dragState).toBeUndefined();
    expect(store.getState().tracks[TRACK_IDS.SCALE].points).toEqual(previewed.scale);
    expect(store.getState().tracks[TRACK_IDS.OPACITY].points).toEqual(previewed.opacity);
  });

  it("commits from the drag itself where no snapshot projected it", async () => {
    const store = await setup(false);
    // No row projects the drag: the commit has only the drag to go on.
    store.setState({ derivedSnapshot: undefined });
    const key = stampOfScaleKey(store);
    start(store, key.stamp);
    store.getState().updateValueDrags({
      values: { [TRACK_IDS.SCALE]: 0.25, [TRACK_IDS.OPACITY]: 0.75 },
      modifiers: MODS,
    });
    store.getState().commitValueDrag();
    const tracks = store.getState().tracks;
    expect(tracks[TRACK_IDS.SCALE].points.find((point) => point.id === key.id)?.value).toBe(0.25);
    expect(tracks[TRACK_IDS.OPACITY].points.find((point) => point.stamp === key.stamp)?.value).toBe(
      0.75,
    );
  });

  it("clamps each track to its animatable's constraints", async () => {
    const store = await setup(false);
    const key = stampOfScaleKey(store);
    const opacity = store.getState().tracks[TRACK_IDS.OPACITY];
    const animatable = store.getState().animatables[opacity.animatableId];
    store.setState({
      animatables: {
        ...store.getState().animatables,
        [opacity.animatableId]: {
          ...animatable,
          constraints: { min: 0, max: 1 },
        } as typeof animatable,
      },
    });
    start(store, key.stamp);
    store.getState().updateValueDrags({
      values: { [TRACK_IDS.SCALE]: 4, [TRACK_IDS.OPACITY]: 4 },
      modifiers: MODS,
    });
    store.getState().commitValueDrag();
    const tracks = store.getState().tracks;
    expect(tracks[TRACK_IDS.OPACITY].points.find((point) => point.stamp === key.stamp)?.value).toBe(
      1,
    );
    expect(tracks[TRACK_IDS.SCALE].points.find((point) => point.id === key.id)?.value).toBe(4);
  });

  it("cancels back to the tracks it began from, letting go of the key it inserted", async () => {
    const store = await setup();
    const key = stampOfScaleKey(store);
    const tracks = store.getState().tracks;
    start(store, key.stamp);
    store.getState().updateValueDrags({
      values: { [TRACK_IDS.SCALE]: 0.25, [TRACK_IDS.OPACITY]: 0.75 },
      modifiers: MODS,
    });
    await flushMicrotasks();
    store.getState().cancelValueDrag();
    await flushMicrotasks();

    expect(store.getState().tracks).toBe(tracks);
    expect(store.getState().dragState).toBeUndefined();
    // A selection holding the key the drag inserted is let go, since the key is gone.
    expect(store.getState().selectionState.keypoints.size).toBe(0);
    expect(previewOf(store, TRACK_IDS.OPACITY)).toBeUndefined();
  });

  it("writes and shows every key it was given a value for after a deselect mid-drag", async () => {
    const store = await setup();
    const key = stampOfScaleKey(store);
    start(store, key.stamp);
    const values = { [TRACK_IDS.SCALE]: 0.25, [TRACK_IDS.OPACITY]: 0.75 };
    store.getState().updateValueDrags({ values, modifiers: MODS });
    store.setState({ selectionState: clearSelection(store.getState().selectionState) });
    // The next move shows the drag again.
    store.getState().updateValueDrags({ values, modifiers: MODS });
    await flushMicrotasks();
    expect(previewOf(store, TRACK_IDS.SCALE)?.find((point) => point.id === key.id)?.value).toBe(
      0.25,
    );
    // A commit with no move after the deselect writes every key as well.
    store.setState({ selectionState: clearSelection(store.getState().selectionState) });
    store.getState().commitValueDrag();
    const tracks = store.getState().tracks;
    expect(tracks[TRACK_IDS.SCALE].points.find((point) => point.id === key.id)?.value).toBe(0.25);
    expect(tracks[TRACK_IDS.OPACITY].points.find((point) => point.stamp === key.stamp)?.value).toBe(
      0.75,
    );
  });

  it.each(["commit", "cancel"] as const)(
    "gives the selection back as it found it on %s when asked to",
    async (end) => {
      const store = await setup();
      const key = stampOfScaleKey(store);
      const held = store.getState().tracks[TRACK_IDS.SCALE].points[0];
      expect(held.id).not.toBe(key.id);
      store.setState({
        selectionState: {
          instanceId: INSTANCE_IDS.ALPHA_SHARED,
          keypoints: new Map([[TRACK_IDS.SCALE, new Set([held.id])]]),
          reference: null,
        },
      });
      start(store, key.stamp, { restoreSelection: true });
      store.getState().updateValueDrags({
        values: { [TRACK_IDS.SCALE]: 0.25, [TRACK_IDS.OPACITY]: 0.75 },
        modifiers: MODS,
      });
      // The drag's keys are the selection while it runs.
      expect(store.getState().selectionState.keypoints.get(TRACK_IDS.SCALE)).toEqual(
        new Set([key.id]),
      );
      if (end === "commit") store.getState().commitValueDrag();
      else store.getState().cancelValueDrag();
      const selection = store.getState().selectionState;
      expect(selection.instanceId).toBe(INSTANCE_IDS.ALPHA_SHARED);
      expect([...selection.keypoints]).toEqual([[TRACK_IDS.SCALE, new Set([held.id])]]);
    },
  );

  it("gives the first key of an empty track the transitions the host names", async () => {
    const store = await setup(false);
    const key = stampOfScaleKey(store);
    const opacity = store.getState().tracks[TRACK_IDS.OPACITY];
    store.setState({
      tracks: { ...store.getState().tracks, [opacity.id]: { ...opacity, points: [] } },
    });
    const linear = { in: StandardTransitionType.Linear, out: StandardTransitionType.Linear };
    store.getState().startValueDrags({
      namespaceId: NAMESPACE_IDS.ALPHA,
      instanceId: INSTANCE_IDS.ALPHA_SHARED,
      worldStamp: key.stamp,
      tracks: [
        { trackId: TRACK_IDS.SCALE, rowId: rowOf(TRACK_IDS.SCALE), firstKeyTransitions: linear },
        {
          trackId: TRACK_IDS.OPACITY,
          rowId: rowOf(TRACK_IDS.OPACITY),
          firstKeyTransitions: linear,
        },
      ],
    });
    store.getState().updateValueDrags({
      values: { [TRACK_IDS.SCALE]: 0.25, [TRACK_IDS.OPACITY]: 0.75 },
      modifiers: MODS,
    });
    store.getState().commitValueDrag();
    const tracks = store.getState().tracks;
    expect(tracks[TRACK_IDS.OPACITY].points).toHaveLength(1);
    expect(tracks[TRACK_IDS.OPACITY].points[0].transitions).toEqual(linear);
    // A track that holds keys keeps its key's own transitions.
    expect(
      tracks[TRACK_IDS.SCALE].points.find((point) => point.id === key.id)?.transitions,
    ).not.toEqual(linear);
  });

  it("refuses the whole drag when one of its tracks is locked", async () => {
    const store = await setup();
    store.getState().setTracksLocked([rowOf(TRACK_IDS.OPACITY)], true);
    await flushMicrotasks();
    start(store, stampOfScaleKey(store).stamp);
    expect(store.getState().dragState).toBeUndefined();
  });

  it("refuses the whole drag when one of its tracks does not exist", async () => {
    const store = await setup();
    store.getState().startValueDrags({
      namespaceId: NAMESPACE_IDS.ALPHA,
      instanceId: INSTANCE_IDS.ALPHA_SHARED,
      worldStamp: stampOfScaleKey(store).stamp,
      tracks: [
        { trackId: TRACK_IDS.SCALE, rowId: rowOf(TRACK_IDS.SCALE) },
        { trackId: "missing", rowId: "missing" },
      ],
    });
    expect(store.getState().dragState).toBeUndefined();
  });

  it("inserts its keys at the local stamp a host names", async () => {
    const store = await setup(false);
    const key = stampOfScaleKey(store);
    const exact = key.stamp + 0.05;
    start(store, key.stamp, { localStamp: exact, dragId: "scene-drag" });
    expect(store.getState().dragState?.valueDragId).toBe("scene-drag");
    store.getState().updateValueDrags({
      values: { [TRACK_IDS.SCALE]: 0.25, [TRACK_IDS.OPACITY]: 0.75 },
      modifiers: MODS,
    });
    store.getState().commitValueDrag();
    const tracks = store.getState().tracks;
    // The scale key within the tolerance is edited in place; the inserted key takes the stamp.
    expect(tracks[TRACK_IDS.SCALE].points.find((point) => point.id === key.id)?.stamp).toBe(
      key.stamp,
    );
    expect(tracks[TRACK_IDS.OPACITY].points.some((point) => point.stamp === exact)).toBe(true);
  });

  it("is the one-track drag with a single track", async () => {
    const runs = await Promise.all(
      (["one", "many"] as const).map(async (api) => {
        const store = await setup(false);
        const key = stampOfScaleKey(store);
        if (api === "one") {
          store.getState().startValueDrag({
            rowId: rowOf(TRACK_IDS.OPACITY),
            trackId: TRACK_IDS.OPACITY,
            namespaceId: NAMESPACE_IDS.ALPHA,
            instanceId: INSTANCE_IDS.ALPHA_SHARED,
            worldStamp: key.stamp,
          });
          store.getState().updateValueDrag({ currentValue: 0.6, modifiers: MODS });
        } else {
          store.getState().startValueDrags({
            namespaceId: NAMESPACE_IDS.ALPHA,
            instanceId: INSTANCE_IDS.ALPHA_SHARED,
            worldStamp: key.stamp,
            tracks: [{ trackId: TRACK_IDS.OPACITY, rowId: rowOf(TRACK_IDS.OPACITY) }],
          });
          store.getState().updateValueDrags({
            values: { [TRACK_IDS.OPACITY]: 0.6 },
            modifiers: MODS,
          });
        }
        store.getState().commitValueDrag();
        // Inserted keys take fresh ids; everything else must agree.
        return store
          .getState()
          .tracks[TRACK_IDS.OPACITY].points.map(({ id: _id, ...point }) => point);
      }),
    );
    expect(runs[0]).toEqual(runs[1]);
    expect(runs[0].some((point) => point.value === 0.6)).toBe(true);
  });
});
