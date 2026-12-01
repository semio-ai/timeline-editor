// @vitest-environment jsdom
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { AnimationContext } from "../context";
import { useKeyControlState } from "../hooks/use-key-control-state";
import { useTrackValue } from "../hooks/use-track-value";
import { setHostCurves } from "../host-curves";
import { worldStampOf } from "../functions/compute-instance-time";
import {
  createMinimalAnimationStore,
  createTestAnimationStore,
} from "../test-fixtures/animation-store-factory";
import { testTrackEvaluator } from "../test-fixtures/track-evaluator";
import type { SourceRow } from "../types";

afterEach(() => {
  cleanup();
  setHostCurves(new Map());
});

describe("playhead render cost", () => {
  it("rerenders changing readouts without rerendering unchanged row key controls", () => {
    const store = createTestAnimationStore({ trackEvaluator: testTrackEvaluator });
    const player = store.getState().playerStore;
    player.getState().resetPlayer(120);
    const rows = Object.values(store.getState().instancedTrackSources);
    const tracks = Object.keys(store.getState().derivedSnapshot!.tracks);
    const keyRenders = new Map<string, number>();
    let valueRenders = 0;
    function KeyControls({ row }: { row: SourceRow }) {
      const state = useKeyControlState(row);
      keyRenders.set(row.id, (keyRenders.get(row.id) ?? 0) + 1);
      return <span>{state.keyState}</span>;
    }
    function Readout({ track }: { track: string }) {
      const value = useTrackValue(track);
      valueRenders++;
      return <output>{String(value)}</output>;
    }
    render(
      <AnimationContext.Provider value={store}>
        {rows.map((row) => (
          <KeyControls key={row.id} row={row} />
        ))}
        {tracks.map((track) => (
          <Readout key={track} track={track} />
        ))}
      </AnimationContext.Provider>,
    );
    const beforeKeys = new Map(keyRenders);
    const beforeValues = valueRenders;
    for (let stamp = 121; stamp <= 140; stamp++) {
      act(() => player.getState().resetPlayer(stamp));
    }
    const keyUpdates = rows.reduce(
      (sum, row) => sum + keyRenders.get(row.id)! - beforeKeys.get(row.id)!,
      0,
    );
    console.info(
      `20 paused moves, ${rows.length} rows: key controls ${keyUpdates}, changing readouts ${valueRenders - beforeValues}`,
    );
    expect(keyUpdates).toBe(0);
    expect(valueRenders - beforeValues).toBeGreaterThan(0);
  });

  it("updates at key and follower boundaries, reads live event time, and resumes at the paused clock", () => {
    const store = createMinimalAnimationStore({ trackEvaluator: testTrackEvaluator });
    const player = store.getState().playerStore;
    const row = Object.values(store.getState().instancedTrackSources).find(
      (candidate) => candidate.data.length === 1,
    )!;
    const computed = store.getState().derivedSnapshot!.rows[row.id].computed;
    const frame = computed.virtualFrames[1];
    const at = worldStampOf(computed.time, frame.stamp);
    player.getState().resetPlayer(at - 10);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AnimationContext.Provider value={store}>{children}</AnimationContext.Provider>
    );
    let renders = 0;
    const { result } = renderHook(
      () => {
        renders++;
        return useKeyControlState(row);
      },
      { wrapper },
    );
    expect(result.current.keyState).toBe("none");
    expect(result.current.nextTime).toBe(at);
    act(() => player.getState().resetPlayer(at));
    expect(result.current.keyState).toBe("full");
    expect(result.current.currentFrame).toBe(frame);
    expect(result.current.prevTime).toBeLessThan(at);
    expect(result.current.nextTime).toBeGreaterThan(at);
    act(() => player.getState().resetPlayer(at + 10));
    expect(result.current.keyState).toBe("none");
    expect(result.current.prevTime).toBe(at);
    const followerAt = at + 30;
    act(() =>
      setHostCurves(
        new Map([[row.id, { follows: [[at + 20, at + 40]], followerKeys: [[followerAt, 1]] }]]),
      ),
    );
    act(() => player.getState().resetPlayer(followerAt));
    expect(result.current.follows).toBe(true);
    expect(result.current.keyState).toBe("full");
    act(() => player.getState().resetPlayer(followerAt + 1));
    expect(result.current.keyState).toBe("none");
    const before = renders;
    act(() => player.getState().resetPlayer(followerAt + 2));
    expect(renders).toBe(before);
    const entry = row.data[0];
    expect(result.current.keyStateNow().playheadIn(entry)).toBe(followerAt + 2);
    act(() => player.getState().playPlayer());
    const runningRenders = renders;
    act(() => player.getState().resetPlayer(at));
    expect(renders).toBe(runningRenders);
    expect(result.current.keyStateNow().currentFrame).toBeDefined();
    act(() => player.getState().pausePlayer());
    expect(result.current.keyState).toBe("full");
    expect(result.current.currentFrame).toBe(frame);
    expect(result.current.prevEnabled).toBe(true);
    expect(result.current.nextEnabled).toBe(true);
  });
});
