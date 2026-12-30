// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { TimeDisplay } from "../../components/time-display";
import { AnimationContext } from "../../context";
import type { AnimationStore } from "../../store";
import type { PlayerStore } from "../../player/player-store";
import { createMinimalAnimationStore } from "../../test-fixtures";
import { viewportFollow } from "../../subscriptions/viewport-follow";
import { SemanticTime } from "../../types";
import { setViewport, viewportMotion } from "../../viewport-state";

/**
 * A host reads the bounds and the playhead from the player store and plays what
 * it finds there. These hold the store to stating a time before zero as it is,
 * so that a host which honours it loops to the bound the person set.
 */

const START = -500;
const END = 5000;

let store: AnimationStore;
let player: PlayerStore;

beforeEach(() => {
  store = createMinimalAnimationStore();
  player = store.getState().playerStore;
  store.setState({ framerate: 24 });
  player.getState().updateDuration(END);
  player.getState().updatePlayerBounds(START, END);
});

afterEach(() => {
  cleanup();
  setViewport(0, 5000);
});

function type(semanticTime: SemanticTime, frames: string) {
  const { container } = render(
    <AnimationContext.Provider value={store}>
      <TimeDisplay semanticTime={semanticTime} />
    </AnimationContext.Provider>,
  );
  const field = container.querySelector<HTMLInputElement>("input:not([readonly])")!;
  fireEvent.click(field);
  fireEvent.change(field, { target: { value: frames } });
  fireEvent.blur(field);
}

describe("a playback start before zero", () => {
  it("is where skipping to the start goes", () => {
    player.getState().resetPlayer(1000);
    store.getState().skipToStart();
    expect(player.getState().player.stamp).toBe(START);
  });

  it("is where a play from the end begins", () => {
    player.getState().resetPlayer(END);
    player.getState().playPlayer();
    expect(player.getState().player.stamp).toBe(START);
  });

  it("is kept when the duration changes", () => {
    player.getState().updateDuration(8000);
    expect(player.getState().player.bounds).toEqual([START, 8000]);
  });

  it("can be typed, as can a playhead before zero", () => {
    type(SemanticTime.BoundsStart, "-24");
    expect(player.getState().player.bounds).toEqual([-1000, END]);
    cleanup();
    type(SemanticTime.Current, "-12");
    expect(player.getState().player.stamp).toBe(-500);
  });

  it("is brought into view when a loop returns to it", () => {
    const stop = viewportFollow(store, store.setState, store.getState);
    player.getState().resetPlayer(4900);
    setViewport(4000, 5000);
    player.getState().playPlayer();
    player.setState((s) => ({ player: { ...s.player, stamp: START } }));
    const [left, right] = viewportMotion.get();
    expect(left).toBeLessThanOrEqual(START);
    expect(right).toBeGreaterThan(START);
    stop();
  });
});
