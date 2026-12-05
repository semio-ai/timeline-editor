// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { Canvas, events as createDefaultEvents, type RootState, type RootStore } from "@react-three/fiber";
import { createStore } from "zustand/vanilla";
import { CanvasFrameloop, setCanvasFrameloop } from "@semio/utils";
import { usePlayerStore } from "../player/player-store";
import { AnimationContext } from "../context";
import type { AnimationStore } from "../store";
import {
  MinimapCanvas,
  TimelineCanvas,
  TracksCanvas,
} from "../components/canvas-sheet/canvas-sheet";
import { setTimelineFrameloop } from "../components/canvas-sheet/shared/redraw";

vi.mock("@react-three/fiber", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@react-three/fiber")>()),
  Canvas: vi.fn(() => null),
}));

vi.mock("@semio/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@semio/ui")>()),
  TooltipHost: ({ children }: { children: React.ReactNode }) => children,
}));

afterEach(() => {
  cleanup();
  setCanvasFrameloop(CanvasFrameloop.Always);
  setTimelineFrameloop(CanvasFrameloop.Demand);
  vi.clearAllMocks();
});

const canvases = [
  ["timeline", () => <TimelineCanvas viewId="test-view" />],
  ["tracks", () => <TracksCanvas viewId="test-view" />],
  [
    "minimap",
    // The minimap reads its bounds from the store's player.
    () => (
      <AnimationContext.Provider
        value={createStore(() => ({ playerStore: usePlayerStore })) as unknown as AnimationStore}
      >
        <MinimapCanvas />
      </AnimationContext.Provider>
    ),
  ],
] as const;

it.each(canvases)("draws the %s on demand by default", (_name, createCanvas) => {
  render(createCanvas());
  expect(vi.mocked(Canvas).mock.lastCall?.[0].frameloop).toBe(CanvasFrameloop.Demand);
});

it.each(canvases)(
  "keeps the %s on its own setting whatever the host's shared one",
  (_name, createCanvas) => {
    setCanvasFrameloop(CanvasFrameloop.Always);
    render(createCanvas());
    expect(vi.mocked(Canvas).mock.lastCall?.[0].frameloop).toBe(CanvasFrameloop.Demand);

    act(() => setTimelineFrameloop(CanvasFrameloop.Always));
    expect(vi.mocked(Canvas).mock.lastCall?.[0].frameloop).toBe(CanvasFrameloop.Always);
  },
);

it.each(canvases)(
  "applies the host's shared setting to the %s when it has none of its own",
  (_name, createCanvas) => {
    setTimelineFrameloop(undefined);
    setCanvasFrameloop(CanvasFrameloop.Demand);
    render(createCanvas());
    expect(vi.mocked(Canvas).mock.lastCall?.[0].frameloop).toBe(CanvasFrameloop.Demand);

    act(() => setCanvasFrameloop(CanvasFrameloop.Always));
    expect(vi.mocked(Canvas).mock.lastCall?.[0].frameloop).toBe(CanvasFrameloop.Always);
  },
);

it.each(canvases)("connects the %s only to an attached DOM event target", (_name, createCanvas) => {
  const { container: target } = render(createCanvas());
  const createEvents = vi.mocked(Canvas).mock.lastCall?.[0].events ?? createDefaultEvents;

  const state = createStore<Pick<RootState, "events">>()(() => ({
    events: { enabled: true, priority: 1 },
  }));
  const store = {
    getState: () => ({ ...state.getState(), set: state.setState }),
  } as unknown as RootStore;
  const events = createEvents(store);
  state.setState({ events });

  const detached = document.createElement("div");
  const addDetachedListener = vi.spyOn(detached, "addEventListener");
  const addListener = vi.spyOn(target, "addEventListener");
  const removeListener = vi.spyOn(target, "removeEventListener");
  expect(events.connect).toBeTypeOf("function");

  events.connect?.(null as unknown as HTMLElement);
  events.connect?.(detached);
  expect(addDetachedListener).not.toHaveBeenCalled();
  expect(state.getState().events.connected).toBeUndefined();

  events.connect?.(target);
  expect(addListener).toHaveBeenCalled();
  expect(state.getState().events.connected).toBe(target);

  events.connect?.(detached);
  expect(state.getState().events.connected).toBe(target);
  expect(removeListener).not.toHaveBeenCalled();

  events.disconnect?.();
  expect(removeListener).toHaveBeenCalled();
  expect(state.getState().events.connected).toBeUndefined();
});
