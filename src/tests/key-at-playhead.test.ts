// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closestFrame } from "@semio/utils";
import { AnimationContext } from "../context";
import { TrackRender, VerticalAxis } from "../types";
import type { AnimationStore } from "../store";
import { updateKeypoint } from "../actions/update-keypoint";
import {
  KEY_SNAP_RADIUS_PX,
  KEY_STAMP_TOLERANCE_MS,
  findKeyAtStamp,
  findKeypointAtWorldStamp,
  keyWorldStamps,
  snapPlayheadStamp,
} from "../functions";
import { keysAtStamp, useKeyControlState } from "../hooks/use-key-control-state";
import type { ComputedRowData, SourceRow } from "../types";
import { currentDerivedSnapshot } from "../subscriptions/init-derived-orchestrator";
import { createMinimalAnimationStore, TRACK_IDS } from "../test-fixtures/animation-store-factory";
import { flushMicrotasks } from "./utils/flush-microtasks";

// "Is there a key at the playhead?" is asked by the key buttons, adding a key,
// the value slider, pasting and a host writing a value at the playhead (a
// scene edit). They share one tolerance, and the playhead gestures put the
// playhead on a key's exact time, so a key reached by a gesture is the key the
// value controls edit, and a key keyed between frames on purpose stays its own.

const FPS = 30;

describe("key at the playhead", () => {
  let store: AnimationStore;
  let cleanup: (() => void) | undefined;

  beforeEach(async () => {
    store = createMinimalAnimationStore();
    cleanup = store.getState().initAnimationSubscriptions();
    store.getState().addView({
      id: "spline",
      trackRender: TrackRender.Spline,
      verticalAxis: VerticalAxis.Normalized,
    });
    await flushMicrotasks();
  });

  afterEach(() => {
    store.getState().cancelDrag();
    cleanup?.();
  });

  const scaleRow = () => {
    const entry = Object.entries(store.getState().instancedTrackSources).find(([, row]) =>
      row.data.some((datum) => datum.trackId === TRACK_IDS.SCALE),
    );
    if (!entry) throw new Error("scale row not found");
    const [rowId, row] = entry;
    return { rowId, datum: row.data.find((d) => d.trackId === TRACK_IDS.SCALE)! };
  };

  const stamps = () =>
    store
      .getState()
      .tracks[TRACK_IDS.SCALE].points.map((p) => p.stamp)
      .sort((a, b) => a - b);

  /** Moves the scale track's key nearest 500 ms to `stamp`, as a key keyed off a frame. */
  const placeKey = async (stamp: number) => {
    const track = store.getState().tracks[TRACK_IDS.SCALE];
    const nearest = track.points.reduce((a, b) =>
      Math.abs(a.stamp - 500) <= Math.abs(b.stamp - 500) ? a : b,
    );
    store.setState({
      tracks: {
        ...store.getState().tracks,
        [TRACK_IDS.SCALE]: {
          ...track,
          points: track.points.map((p) => (p.id === nearest.id ? { ...p, stamp } : p)),
        },
      },
    });
    await flushMicrotasks();
  };

  /** Drags the scale row's value slider at `worldStamp` and commits. */
  const slide = async (worldStamp: number) => {
    const { rowId, datum } = scaleRow();
    store.getState().startValueDrag({
      rowId,
      trackId: datum.trackId,
      namespaceId: datum.namespaceId,
      instanceId: datum.instanceId,
      worldStamp,
    });
    store.getState().updateValueDrag({
      currentValue: 0.5,
      modifiers: { alt: false, shift: false, meta: false },
    });
    store.getState().commitValueDrag();
    await flushMicrotasks();
  };

  /** Where a double-click or playhead drag at `pointer` puts the playhead, at 1 ms per pixel. */
  const gesture = (pointer: number, precise = false) =>
    snapPlayheadStamp(pointer, {
      framerate: FPS,
      msPerPixel: 1,
      keyStamps: keyWorldStamps({ derivedSnapshot: currentDerivedSnapshot(store.getState()) }),
      precise,
    });

  it("double-clicking a key between frames, then sliding, edits that key", async () => {
    await placeKey(520);
    const before = stamps();
    // The pointer lands a few pixels off the key, as a click does.
    const playhead = gesture(522);
    expect(playhead).toBe(520);
    await slide(playhead);
    expect(stamps()).toEqual(before);
  });

  it("slides at a frame beside a key between frames key a second pose there, as asked", async () => {
    await placeKey(520);
    const frame = closestFrame(520, FPS);
    await slide(frame);
    expect(stamps()).toContain(520);
    expect(stamps()).toContain(frame);
  });

  it("puts the playhead on the nearest frame away from keys, and exactly at the pointer with Alt", async () => {
    await placeKey(520);
    const away = 520 + KEY_SNAP_RADIUS_PX + 30;
    expect(gesture(away)).toBe(closestFrame(away, FPS));
    expect(gesture(522, true)).toBe(522);
  });

  it("snaps to the nearer of two keys within reach", () => {
    expect(snapPlayheadStamp(100, { framerate: FPS, msPerPixel: 1, keyStamps: [96, 103] })).toBe(
      103,
    );
  });

  it("sliding at a frame's floating-point time edits the key on that frame", async () => {
    // Frame 16 at 30 fps: the playhead lands a hair off the key written there.
    const frame = closestFrame(533.3333333333334, FPS);
    await placeKey(533.3333333333334);
    const before = stamps();
    await slide(frame + 1e-10);
    expect(stamps()).toEqual(before);
  });

  it("sliding where the key buttons show the key edits that key", async () => {
    await placeKey(520);
    const before = stamps();
    const { rowId, datum } = scaleRow();
    const near = 520 + KEY_STAMP_TOLERANCE_MS / 2;
    const computed = currentDerivedSnapshot(store.getState())?.rows?.[rowId]?.computed;
    expect(keysAtStamp(computed, near, [datum]).keyState).toBe("full");
    await slide(near);
    expect(stamps()).toEqual(before);
  });

  it("a host write at the playhead edits the key within the tolerance and keeps its time", async () => {
    await placeKey(520);
    const before = stamps();
    store.setState((state) => {
      const draft = structuredClone({ tracks: state.tracks, animatables: state.animatables });
      updateKeypoint({ ...state, ...draft }, TRACK_IDS.SCALE, {
        value: 0.25,
        stamp: 520 + KEY_STAMP_TOLERANCE_MS / 2,
      });
      return { tracks: draft.tracks };
    });
    expect(stamps()).toEqual(before);
    const edited = store.getState().tracks[TRACK_IDS.SCALE].points.find((p) => p.stamp === 520);
    expect(edited?.value).toBe(0.25);
  });

  it("a host write beyond the tolerance keys at its own time", async () => {
    await placeKey(520);
    store.setState((state) => {
      const draft = structuredClone({ tracks: state.tracks, animatables: state.animatables });
      updateKeypoint({ ...state, ...draft }, TRACK_IDS.SCALE, { value: 0.25, stamp: 530 });
      return { tracks: draft.tracks };
    });
    expect(stamps()).toContain(520);
    expect(stamps()).toContain(530);
  });

  it("the key buttons and add-key find the key the slider edits", async () => {
    await placeKey(520);
    const { rowId, datum } = scaleRow();
    const computed = currentDerivedSnapshot(store.getState())?.rows?.[rowId]?.computed;
    const near = 520 + KEY_STAMP_TOLERANCE_MS / 2;
    expect(keysAtStamp(computed, near, [datum]).keyState).toBe("full");
    expect(keysAtStamp(computed, 525, [datum]).keyState).toBe("none");
    expect(
      findKeypointAtWorldStamp(
        store.getState(),
        { trackId: datum.trackId, instanceId: datum.instanceId },
        near,
      ),
    ).toBeDefined();
  });

  it("paste replaces the key at its time and leaves a key a frame-fraction away", async () => {
    await placeKey(520);
    const track = store.getState().tracks[TRACK_IDS.SCALE];
    const key = track.points.find((p) => p.stamp === 520)!;
    store.setState({
      selectionState: {
        ...store.getState().selectionState,
        keypoints: new Map([[TRACK_IDS.SCALE, new Set([key.id])]]),
        instanceId: scaleRow().datum.instanceId,
      },
    });
    store.getState().copySelection();
    store.setState({
      selectionState: { ...store.getState().selectionState, keypoints: new Map() },
    });
    store.getState().pasteAtStamp(520.5);
    await flushMicrotasks();
    expect(stamps()).toContain(520);
    expect(stamps()).toContain(520.5);
    store.getState().pasteAtStamp(520.5 + KEY_STAMP_TOLERANCE_MS / 2);
    await flushMicrotasks();
    expect(stamps().filter((s) => s > 520.25 && s < 521)).toEqual([
      520.5 + KEY_STAMP_TOLERANCE_MS / 2,
    ]);
  });

  it("measures the tolerance in world time for an instance with a timescale", async () => {
    // At timescale 4 a local ms is a quarter of a world ms: a key at local
    // 2000 is at world 500, and a playhead 0.05 world ms from it is 0.2 local
    // ms from it, which the key buttons and the slider must both call at it.
    const { datum } = scaleRow();
    store.setState((state) => {
      const namespace = state.namespaces[datum.namespaceId];
      const instance = namespace.animationInstances[datum.instanceId];
      return {
        namespaces: {
          ...state.namespaces,
          [datum.namespaceId]: {
            ...namespace,
            animationInstances: {
              ...namespace.animationInstances,
              [datum.instanceId]: { ...instance, settings: { ...instance.settings, timescale: 4 } },
            },
          },
        },
      };
    });
    await placeKey(2000);
    const before = stamps();
    const near = 500 + KEY_STAMP_TOLERANCE_MS / 2;
    expect(
      findKeypointAtWorldStamp(
        store.getState(),
        { trackId: datum.trackId, instanceId: datum.instanceId },
        near,
      ),
    ).toBeDefined();
    await slide(near);
    expect(stamps()).toEqual(before);
  });

  it("a row's keys a fraction apart on different tracks are all at the playhead", () => {
    const entry = (trackId: string) =>
      ({ namespaceId: "n", instanceId: "i", trackId }) as SourceRow["data"][number];
    const point = (trackId: string, id: string) => ({ ...entry(trackId), id, value: 1 });
    const computed = {
      virtualFrames: [
        { id: "a", stamp: 520, points: [point("x", "kx")] },
        { id: "b", stamp: 520 + KEY_STAMP_TOLERANCE_MS / 2, points: [point("y", "ky")] },
      ],
    } as unknown as ComputedRowData;
    const keys = keysAtStamp(computed, 520, [entry("x"), entry("y")]);
    expect(keys.keyState).toBe("full");
    expect(keys.targetPoints.map((p) => p.id).sort()).toEqual(["kx", "ky"]);
  });

  it("keys added beside a row's key at the playhead go at that key's time", async () => {
    await placeKey(520);
    store.getState().playerStore.getState().resetPlayer(520 + KEY_STAMP_TOLERANCE_MS / 2);
    const { rowId, datum } = scaleRow();
    const row = store.getState().instancedTrackSources[rowId];
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(AnimationContext.Provider, { value: store }, children);
    const { result } = renderHook(() => useKeyControlState(row), { wrapper });
    const now = result.current.keyStateNow();
    expect(now.keyWorldStamp).toBe(520);
    expect(now.addStampIn(datum)).toBe(520);
  });

  it("findKeyAtStamp picks the nearest key within the tolerance, the tolerance included", () => {
    const points = [{ stamp: 100.06 }, { stamp: 100 }, { stamp: 100.5 }];
    expect(findKeyAtStamp(points, 100.05)?.stamp).toBe(100.06);
    expect(findKeyAtStamp([{ stamp: 100.06 }, { stamp: 100.08 }], 100.05)?.stamp).toBe(100.06);
    expect(findKeyAtStamp(points, 100.3)).toBeUndefined();
    expect(findKeyAtStamp([{ stamp: 0 }], KEY_STAMP_TOLERANCE_MS)).toBeDefined();
    expect(findKeyAtStamp([{ stamp: 0 }], KEY_STAMP_TOLERANCE_MS * 1.001)).toBeUndefined();
  });

  it("snaps to a key at the edge of the radius and not beyond it", () => {
    const at = (pointer: number) =>
      snapPlayheadStamp(pointer, { framerate: FPS, msPerPixel: 1, keyStamps: [520] });
    expect(at(520 + KEY_SNAP_RADIUS_PX)).toBe(520);
    expect(at(520 + KEY_SNAP_RADIUS_PX + 0.5)).toBe(closestFrame(526.5, FPS));
  });
});
