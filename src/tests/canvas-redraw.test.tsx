// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { MotionValue } from "motion/react";
import { createStore } from "zustand/vanilla";
import { createPlayerStore } from "../player/player-store";
import { AnimationContext } from "../context";
import type { AnimationStore } from "../store";
import { trackScrollMotion, viewportMotion } from "../viewport-state";
import {
  RedrawOnChange,
  requestTimelineRedraw,
  useCanvasMotionValueEvent,
} from "../components/canvas-sheet/shared/redraw";

const invalidate = vi.fn();
const canvas = document.createElement("canvas");

vi.mock("@react-three/fiber", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@react-three/fiber")>()),
  useThree: (
    selector: (state: { invalidate: () => void; gl: { domElement: HTMLCanvasElement } }) => unknown,
  ) => selector({ invalidate, gl: { domElement: canvas } }),
}));

function sheetStore() {
  return createStore(() => ({ playerStore: createPlayerStore(), hovered: 0 }));
}

function renderRedraw(store: ReturnType<typeof sheetStore>) {
  return render(
    <AnimationContext.Provider value={store as unknown as AnimationStore}>
      <RedrawOnChange />
    </AnimationContext.Provider>,
  );
}

beforeEach(() => invalidate.mockClear());
afterEach(() => cleanup());

it("draws a canvas once as it mounts", () => {
  renderRedraw(sheetStore());
  expect(invalidate).toHaveBeenCalled();
});

it("redraws when the viewport's shared values change, and stops once unmounted", () => {
  const { unmount } = renderRedraw(sheetStore());
  invalidate.mockClear();
  act(() => viewportMotion.set([10, 4000]));
  act(() => trackScrollMotion.set(trackScrollMotion.get() + 5));
  expect(invalidate).toHaveBeenCalledTimes(2);

  unmount();
  invalidate.mockClear();
  act(() => viewportMotion.set([20, 4000]));
  expect(invalidate).not.toHaveBeenCalled();
});

it("redraws when its WebGL context is restored, and stops once unmounted", () => {
  const { unmount } = renderRedraw(sheetStore());
  invalidate.mockClear();
  act(() => {
    canvas.dispatchEvent(new Event("webglcontextrestored"));
  });
  expect(invalidate).toHaveBeenCalledTimes(1);

  unmount();
  invalidate.mockClear();
  act(() => {
    canvas.dispatchEvent(new Event("webglcontextrestored"));
  });
  expect(invalidate).not.toHaveBeenCalled();
});

it("redraws when the animation store or its player changes", () => {
  const store = sheetStore();
  renderRedraw(store);
  invalidate.mockClear();
  act(() => store.setState({ hovered: 1 }));
  expect(invalidate).toHaveBeenCalledTimes(1);

  invalidate.mockClear();
  act(() => store.getState().playerStore.getState().resetPlayer(1200));
  expect(invalidate).toHaveBeenCalledTimes(1);
});

it("follows a player the store replaces", () => {
  const store = sheetStore();
  renderRedraw(store);
  const previous = store.getState().playerStore;
  const next = createPlayerStore();
  act(() => store.setState({ playerStore: next }));

  invalidate.mockClear();
  act(() => previous.getState().resetPlayer(300));
  expect(invalidate).not.toHaveBeenCalled();
  act(() => next.getState().resetPlayer(300));
  expect(invalidate).toHaveBeenCalledTimes(1);
});

it("asks every mounted timeline canvas for a frame on request", () => {
  renderRedraw(sheetStore());
  invalidate.mockClear();
  requestTimelineRedraw();
  expect(invalidate).toHaveBeenCalledTimes(1);
});

it("runs a canvas motion value's callback and then redraws, on each change", () => {
  const value = new MotionValue(0);
  const seen: number[] = [];
  renderHook(() => useCanvasMotionValueEvent(value, "change", (v) => seen.push(v)));
  invalidate.mockClear();
  act(() => value.set(1));
  act(() => value.set(1));
  act(() => value.set(2));
  expect(seen).toEqual([1, 2]);
  expect(invalidate).toHaveBeenCalledTimes(2);
});
