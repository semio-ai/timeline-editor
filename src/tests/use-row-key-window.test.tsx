// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { motionValue } from "motion";
import {
  MotionCanvasContext,
  type MotionCanvasState,
} from "../components/canvas-sheet/shared/motion-canvas-context";
import { useRowKeyWindow } from "../hooks/use-row-key-window";
import type { RowKeyWindow } from "../functions/row-key-window";

/** A canvas 1000 px wide over world `left`..`right`. */
function canvas(left: number, right: number) {
  const state: MotionCanvasState = {
    size: { width: motionValue(1000), height: motionValue(200) },
    frustum: {
      top: motionValue(100),
      bottom: motionValue(-100),
      left: motionValue(left),
      right: motionValue(right),
    },
    invariantScaleX: motionValue((right - left) / 1000),
    invariantScaleY: motionValue(1),
  };
  const view = (nextLeft: number, nextRight: number) =>
    act(() => {
      state.frustum.left.set(nextLeft);
      state.frustum.right.set(nextRight);
      state.invariantScaleX.set((nextRight - nextLeft) / 1000);
    });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MotionCanvasContext.Provider value={state}>{children}</MotionCanvasContext.Provider>
  );
  return { wrapper, view };
}

/** `count` keys 20 world units apart, from 0. */
const keys = (count: number) => Float64Array.from({ length: count }, (_, index) => index * 20);

interface Props {
  positions: Float64Array;
  frozen: boolean;
}

describe("useRowKeyWindow", () => {
  it("follows the view as it pans and zooms", () => {
    const { wrapper, view } = canvas(0, 6000);
    const { result } = renderHook(
      ({ positions, frozen }: Props) => useRowKeyWindow(positions, positions.length, frozen),
      { wrapper, initialProps: { positions: keys(300), frozen: false } },
    );
    expect(result.current.dense).toBe(true);

    view(2000, 2600);
    expect(result.current).toEqual({ dense: false, from: 84, to: 147 });
  });

  it("gives new keys their window in the render that brings them", () => {
    const { wrapper, view } = canvas(0, 6000);
    const seen: RowKeyWindow[] = [];
    const { rerender } = renderHook(
      ({ positions, frozen }: Props) => {
        const window = useRowKeyWindow(positions, positions.length, frozen);
        seen.push(window);
        return window;
      },
      { wrapper, initialProps: { positions: keys(300), frozen: false } },
    );
    view(4000, 4600);
    expect(seen.at(-1)).toEqual({ dense: false, from: 184, to: 247 });

    // A third of the keys deleted: no render may slice them by the old window.
    seen.length = 0;
    rerender({ positions: keys(200), frozen: false });
    for (const window of seen) expect(window.to).toBeLessThanOrEqual(200);
    // The view is past the last key now (3980): the window keeps the last key and its neighbour.
    expect(seen.at(-1)).toEqual({ dense: false, from: 198, to: 200 });
  });

  it("holds the window through a drag, and catches up when it ends", () => {
    const { wrapper, view } = canvas(2000, 2600);
    const { result, rerender } = renderHook(
      ({ positions, frozen }: Props) => useRowKeyWindow(positions, positions.length, frozen),
      { wrapper, initialProps: { positions: keys(300), frozen: false } },
    );
    const before = result.current;

    rerender({ positions: keys(300), frozen: true });
    view(4000, 4600);
    // The dragged keys move: new positions, same window.
    rerender({ positions: keys(300), frozen: true });
    expect(result.current).toBe(before);

    rerender({ positions: keys(300), frozen: false });
    expect(result.current).toEqual({ dense: false, from: 184, to: 247 });
  });

  it("draws every key one by one when they are out of stamp order", () => {
    const { wrapper } = canvas(0, 6000);
    const { result } = renderHook(() => useRowKeyWindow(undefined, 300, false), { wrapper });
    expect(result.current).toEqual({ dense: false, from: 0, to: 300 });
  });
});
