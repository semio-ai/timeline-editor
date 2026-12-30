import { expect, it } from "vitest";
import { shownWaitingFor } from "../functions/shown-waiting-for";
import { usePlayerStore } from "../player/player-store";

const { player } = usePlayerStore.getInitialState();

it.each([
  [true, "Waiting for the arm", "Waiting for the arm"],
  [true, "", undefined],
  [true, undefined, undefined],
  [false, "Waiting for the arm", undefined],
])("shows what a play waits for only while it runs: %s, %s", (running, waitingFor, shown) => {
  expect(shownWaitingFor({ player: { ...player, running }, waitingFor })).toBe(shown);
});
