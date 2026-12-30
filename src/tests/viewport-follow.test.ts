import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPlayerStore, type PlayerStore } from "../player/player-store";
import type { AnimationApi, AnimationStoreGetter, AnimationStoreSetter } from "../store-types";
import { viewportFollow } from "../subscriptions/viewport-follow";
import { setViewport, viewportMotion } from "../viewport-state";

const FRAME_MS = 1000 / 60;

describe("viewportFollow", () => {
  let player: PlayerStore;
  let stop: () => void;

  beforeEach(() => {
    player = createPlayerStore();
    stop = viewportFollow(
      {} as AnimationApi,
      (() => {}) as AnimationStoreSetter,
      (() => ({ playerStore: player })) as unknown as AnimationStoreGetter,
    );
  });

  afterEach(() => {
    stop();
    setViewport(0, 5000);
  });

  function setup(options: {
    duration: number;
    bounds?: [number, number];
    viewport: [number, number];
    stamp: number;
    running?: boolean;
  }) {
    const { duration, bounds = [0, duration], viewport, stamp, running = true } = options;
    player.getState().updateDuration(duration);
    player.setState((s) => ({ player: { ...s.player, bounds, stamp, running } }));
    setViewport(...viewport);
  }

  function moveTo(stamp: number) {
    player.setState((s) => ({ player: { ...s.player, stamp } }));
  }

  /** Plays frame by frame, checking on each that the playhead is in view. */
  function playTo(end: number) {
    const start = player.getState().player.stamp;
    const frames = Math.ceil(Math.abs(end - start) / FRAME_MS);
    for (let i = 1; i <= frames; i++) {
      const stamp = start + ((end - start) * i) / frames;
      moveTo(stamp);
      const [left, right] = viewportMotion.get();
      expect(stamp).toBeGreaterThanOrEqual(left - 1e-6);
      expect(stamp).toBeLessThanOrEqual(right + 1e-6);
    }
  }

  function expectViewport(left: number, right: number) {
    expect(viewportMotion.get()[0]).toBeCloseTo(left, 6);
    expect(viewportMotion.get()[1]).toBeCloseTo(right, 6);
  }

  it.each([
    ["the animation exactly fits", 5000, [0, 5000], [0, 5000]],
    ["the animation fits with room around it", 5000, [0, 5000], [-500, 6500]],
    ["a loop window fits in a longer animation", 10000, [1500, 4500], [0, 5000]],
  ] as [string, number, [number, number], [number, number]][])(
    "never writes the viewport when %s",
    (_name, duration, bounds, viewport) => {
      setup({ duration, bounds, viewport, stamp: bounds[0] });
      let writes = 0;
      const off = viewportMotion.on("change", () => writes++);
      playTo(bounds[1]);
      moveTo(bounds[0]);
      playTo(bounds[1]);
      off();
      expect(writes).toBe(0);
      expectViewport(...viewport);
    },
  );

  it("holds at the start, centers in the middle and holds at the end", () => {
    setup({ duration: 10000, viewport: [0, 4000], stamp: 0 });
    playTo(1900);
    expectViewport(0, 4000);
    playTo(5000);
    expectViewport(3000, 7000);
    playTo(8000);
    expectViewport(6000, 10000);
    playTo(10000);
    expectViewport(6000, 10000);
  });

  it("does the same in reverse", () => {
    setup({ duration: 10000, viewport: [6000, 10000], stamp: 10000 });
    playTo(8100);
    expectViewport(6000, 10000);
    playTo(5000);
    expectViewport(3000, 7000);
    playTo(0);
    expectViewport(0, 4000);
  });

  it("jumps back to the start bound in one tick when a loop wraps", () => {
    setup({ duration: 10000, bounds: [1000, 9000], viewport: [6000, 9000], stamp: 9000 });
    moveTo(1000);
    expectViewport(1000, 4000);
  });

  it("does not scroll back to a start bound that is already in view", () => {
    setup({ duration: 10000, bounds: [1000, 9000], viewport: [0, 3000], stamp: 1000 });
    playTo(1400);
    expectViewport(0, 3000);
  });

  it("keeps the playhead in view while it plays toward the bounds from outside them", () => {
    setup({ duration: 10000, bounds: [5000, 9000], viewport: [0, 3000], stamp: 200 });
    playTo(7000);
    expectViewport(5500, 8500);
  });

  it("eases back over several ticks after a pan away from the playhead", () => {
    setup({ duration: 20000, viewport: [3000, 7000], stamp: 5000 });
    setViewport(12000, 16000);
    moveTo(5000 + FRAME_MS);
    const [left] = viewportMotion.get();
    expect(left).toBeLessThan(12000);
    expect(left).toBeGreaterThan(3100);
    for (let i = 2; i <= 40; i++) moveTo(5000 + i * FRAME_MS);
    const stamp = player.getState().player.stamp;
    expectViewport(stamp - 2000, stamp + 2000);
  });

  it("leaves the viewport alone while paused", () => {
    setup({ duration: 10000, viewport: [0, 4000], stamp: 0, running: false });
    moveTo(9000);
    expectViewport(0, 4000);
  });
});
