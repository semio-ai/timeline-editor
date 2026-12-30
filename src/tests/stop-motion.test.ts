import { afterEach, expect, it, vi } from "vitest";
import { isPausable } from "../functions/is-pausable";
import { usePlayerStore } from "../player/player-store";

const { getState, getInitialState, setState } = usePlayerStore;

afterEach(() => setState(getInitialState(), true));

it("offers a pause while something moves to the paused playhead, which stops it", () => {
  const stop = vi.fn();
  expect(isPausable(getState())).toBe(false);
  getState().updateStopMotion(stop);
  expect(isPausable(getState())).toBe(true);
  getState().pausePlayer();
  expect(stop).toHaveBeenCalledTimes(1);

  getState().updateStopMotion(undefined);
  expect(isPausable(getState())).toBe(false);
  getState().pausePlayer();
  expect(stop).toHaveBeenCalledTimes(1);
});

it("pauses the player alone while it runs", () => {
  const stop = vi.fn();
  getState().playPlayer();
  getState().updateStopMotion(stop);
  getState().pausePlayer();
  expect(getState().player.running).toBe(false);
  expect(stop).not.toHaveBeenCalled();
});
