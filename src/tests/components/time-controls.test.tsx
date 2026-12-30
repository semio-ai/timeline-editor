// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { AnimationContext } from "../../context";
import { TimeControls } from "../../components/time-controls";
import { createAnimationStore } from "../../store";
import { usePlayerStore } from "../../player/player-store";

const { getState, setState, getInitialState } = usePlayerStore;

afterEach(cleanup);

beforeEach(() => {
  setState(getInitialState(), true);
  render(
    <AnimationContext.Provider value={createAnimationStore({ playerStore: usePlayerStore })}>
      <TimeControls />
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
