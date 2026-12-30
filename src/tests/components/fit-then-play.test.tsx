// @vitest-environment jsdom
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TooltipHost, type CanvasContextMenuContext } from "@semio/ui";
import { AnimationContext } from "../../context";
import type { AnimationStore } from "../../store";
import { createMinimalAnimationStore } from "../../test-fixtures";
import { buildMinimapMenuItems } from "../../components/canvas-sheet/context-menus";
import { ViewportToolbarSection } from "../../components/toolbar/viewport-toolbar-section";
import { viewportFollow } from "../../subscriptions/viewport-follow";
import { setViewport, viewportMotion } from "../../viewport-state";

// The toolbar's icon buttons are named only by a tooltip shown on hover, so this
// stand-in exposes that text as the name to find them by.
vi.mock("../../components/toolbar/toolbar-tooltip-button", () => ({
  ToolbarTooltipButton: ({ tooltip, onClick }: { tooltip: string; onClick?: () => void }) => (
    <button type="button" aria-label={tooltip} onClick={onClick} />
  ),
}));

/**
 * Fitting the timeline and then playing must not move the view. These press the
 * real controls, so a change to the range they fit is checked against the follow
 * policy too.
 */

const FRAME_MS = 1000 / 60;

function fitFromToolbar(store: AnimationStore) {
  render(
    <TooltipHost>
      <AnimationContext.Provider value={store}>
        <ViewportToolbarSection />
      </AnimationContext.Provider>
    </TooltipHost>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Fit viewport to content" }));
}

function fitFromMinimap(store: AnimationStore) {
  const menu = buildMinimapMenuItems({} as CanvasContextMenuContext, store);
  const children = (menu as ReactElement<{ children: ReactNode[] }>).props.children;
  const zoom = children.find(
    (child): child is ReactElement<{ onFitToViewport: () => void }> =>
      isValidElement<{ onFitToViewport?: () => void }>(child) &&
      child.props.onFitToViewport !== undefined,
  );
  zoom!.props.onFitToViewport();
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewport(0, 5000);
});

type Range = [number, number];

function setupStore(duration: number, bounds: Range, stamp: number) {
  const store = createMinimalAnimationStore();
  store.setState({ duration });
  const player = store.getState().playerStore.getState();
  player.updateDuration(duration);
  player.updatePlayerBounds(...bounds);
  player.resetPlayer(stamp);
  setViewport(300, 900);
  return store;
}

/** Plays from the current stamp to the end bound, then one more lap. */
function countMovesWhilePlaying(store: AnimationStore): number {
  const player = store.getState().playerStore;
  const { stamp: from, bounds } = player.getState().player;
  const stop = viewportFollow(store, store.setState, store.getState);
  const onMove = vi.fn();
  const off = viewportMotion.on("change", onMove);
  player.getState().playPlayer();
  const moveTo = (stamp: number) => player.setState((s) => ({ player: { ...s.player, stamp } }));
  for (let t = from; t < bounds[1]; t += FRAME_MS) moveTo(t);
  moveTo(bounds[1]);
  for (let t = bounds[0]; t < bounds[1]; t += FRAME_MS) moveTo(t);
  off();
  stop();
  return onMove.mock.calls.length;
}

describe("fitting from the minimap menu", () => {
  it.each([
    ["the whole animation", [0, 7333.3], [0, 7333.3]],
    ["a start bound before zero", [-333.3, 7333.3], [-333.3, 7333.3]],
    ["an end bound past the last key", [0, 9000], [0, 9000]],
    ["a shorter loop window", [2000, 2600], [2000, 2600]],
    ["bounds too close together to show", [2000, 2020], [1960, 2060]],
  ] as [string, Range, Range][])("shows the playback bounds: %s", (_case, bounds, expected) => {
    const store = setupStore(7333.3, bounds, bounds[0]);
    fitFromMinimap(store);
    expect(viewportMotion.get()).toEqual(expected);
    expect(countMovesWhilePlaying(store)).toBe(0);
  });
});

describe("fitting from the toolbar", () => {
  it.each([
    ["the whole animation", 7333.3, [0, 7333.3], 0, [0, 7333.3]],
    ["a start bound before zero", 7333.3, [-333.3, 7333.3], -333.3, [-333.3, 7333.3]],
    ["an end bound past the last key", 7333.3, [0, 9000], 0, [0, 9000]],
    ["a shorter loop window", 7333.3, [2000, 4500], 2000, [0, 7333.3]],
    ["from before the loop window", 7333.3, [2000, 4500], 100, [0, 7333.3]],
    ["an animation at the shortest length", 1000, [0, 1000], 0, [0, 1000]],
  ] as [string, number, Range, number, Range][])(
    "shows the content and the playback bounds: %s",
    (_case, duration, bounds, stamp, expected) => {
      const store = setupStore(duration, bounds, stamp);
      fitFromToolbar(store);
      expect(viewportMotion.get()).toEqual(expected);
      expect(countMovesWhilePlaying(store)).toBe(0);
    },
  );
});
