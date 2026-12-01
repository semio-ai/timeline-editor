import { afterEach, describe, expect, it, vi } from "vitest";
import { createPlayerStore } from "../player/player-store";

describe("a player's subscribers", () => {
  afterEach(() => vi.restoreAllMocks());

  it("all hear a pause and a play when one of them throws on every change", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const store = createPlayerStore();
    const before: boolean[] = [];
    const after: boolean[] = [];
    const selected: boolean[] = [];
    store.subscribe((state) => before.push(state.player.running));
    store.subscribe(() => {
      throw new Error("a follower failed");
    });
    store.subscribe(
      (state) => state.player.running,
      (running) => selected.push(running),
    );
    store.subscribe((state) => after.push(state.player.running));

    for (let i = 0; i < 3; i++) {
      store.getState().playPlayer();
      store.getState().pausePlayer();
    }

    const toggles = [true, false, true, false, true, false];
    expect(before).toEqual(toggles);
    expect(selected).toEqual(toggles);
    expect(after).toEqual(toggles);
    expect(store.getState().player.running).toBe(false);
    expect(errors).toHaveBeenCalledTimes(6);
  });

  it("stop hearing once unsubscribed", () => {
    const store = createPlayerStore();
    const heard = vi.fn();
    const unsubscribe = store.subscribe(heard);
    store.getState().playPlayer();
    unsubscribe();
    store.getState().pausePlayer();
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
