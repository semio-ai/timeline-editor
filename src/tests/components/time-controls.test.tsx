// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { AnimationContext } from "../../context";
import { PlaybackSettings } from "../../components/playback-settings";
import { SkipButton } from "../../components/skip-button";
import { TimeControls } from "../../components/time-controls";
import { createAnimationStore } from "../../store";
import { usePlayerStore } from "../../player/player-store";
import { SemanticTime } from "../../types";

const { getState, setState, getInitialState } = usePlayerStore;

afterEach(cleanup);

beforeEach(() => {
  setState(getInitialState(), true);
  render(
    <AnimationContext.Provider value={createAnimationStore({ playerStore: usePlayerStore })}>
      <TimeControls />
      <PlaybackSettings />
    </AnimationContext.Provider>,
  );
});

it("says what a play that has not started waits for, until it starts", () => {
  act(() => getState().playPlayer());
  expect(screen.getByRole("status").textContent).toBe("");
  act(() => getState().updateWaitingFor("Waiting for the arm"));
  expect(screen.getByRole("status").textContent).toBe("Waiting for the arm");
  expect(screen.queryByDisplayValue("Current Time")).toBeNull();
  act(() => getState().updateWaitingFor(undefined));
  expect(screen.getByRole("status").textContent).toBe("");
  expect(screen.getByDisplayValue("Current Time")).toBeTruthy();
});

it("says nothing of a play that is not running", () => {
  act(() => getState().updateWaitingFor("Waiting for the arm"));
  expect(screen.getByRole("status").textContent).toBe("");
  expect(screen.getByDisplayValue("Current Time")).toBeTruthy();
});

it("turns off what a locked run forbids and says why, until Pause", () => {
  const REASON = "A robot is playing";
  const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
  const time = () => screen.getByRole<HTMLInputElement>("textbox", { name: /^Current Time/ });
  const off = () => [button(/^Select Playback Speed/).disabled, time().readOnly];
  const checkboxes = () =>
    screen
      .getAllByRole<HTMLButtonElement>("checkbox")
      .map((toggle) => [toggle.getAttribute("aria-label"), toggle.disabled]);

  act(() => getState().updateRunLock(REASON));
  expect(screen.queryAllByRole("group", { name: REASON })).toEqual([]);
  expect(off()).toEqual([false, false]);

  act(() => getState().playPlayer());
  // The time, the two skips, the speed and the direction.
  expect(screen.getAllByRole("group", { name: REASON })).toHaveLength(5);
  expect(off()).toEqual([true, true]);
  expect(checkboxes()).toEqual([
    ["Forward", true],
    ["Looping (on)", false],
    ["Bounce (off)", false],
  ]);

  act(() => getState().pausePlayer());
  expect(screen.queryAllByRole("group", { name: REASON })).toEqual([]);
  expect(off()).toEqual([false, false]);
});

it("keeps a control and drops its preview as a run locks under the pointer", () => {
  cleanup();
  const store = createAnimationStore({ playerStore: usePlayerStore });
  render(
    <AnimationContext.Provider value={store}>
      <SkipButton semanticTime={SemanticTime.BoundsEnd} />
    </AnimationContext.Provider>,
  );
  const button = screen.getByRole("button");
  fireEvent.mouseEnter(button);
  expect(store.getState().previews).toHaveLength(1);
  act(() => getState().updateRunLock("A robot is playing"));
  act(() => getState().playPlayer());
  expect(screen.getByRole("button")).toBe(button);
  expect(store.getState().previews).toEqual([]);
});
