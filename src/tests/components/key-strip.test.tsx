// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { AnimationContext } from "../../context";
import { KeyStrip } from "../../components/key-strip";
import { createCorpusStore } from "../derived/parity/edit-corpus";

afterEach(cleanup);

it.each([
  ["previous", 0],
  ["next", 2],
])("drops the preview of the %s key as a run locks under the pointer", (_, index) => {
  const store = createCorpusStore();
  const player = store.getState().playerStore.getState;
  player().resetPlayer(312.5);
  render(
    <AnimationContext.Provider value={store}>
      <KeyStrip source={store.getState().instancedTrackSources.global} onHexClick={() => {}} />
    </AnimationContext.Provider>,
  );
  const button = () => screen.getAllByRole<HTMLButtonElement>("button")[index];
  expect(button().disabled).toBe(false);
  const point = () => {
    fireEvent.mouseEnter(button());
    expect(store.getState().previews).toHaveLength(1);
  };

  point();
  act(() => {
    player().updateRunLock("A robot is playing");
    player().playPlayer();
  });
  expect(button().disabled).toBe(true);
  expect(store.getState().previews).toEqual([]);

  act(() => player().pausePlayer());
  point();
  fireEvent.mouseLeave(button());
  expect(store.getState().previews).toEqual([]);
});
