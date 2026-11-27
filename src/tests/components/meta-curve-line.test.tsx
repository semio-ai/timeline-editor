// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Line } from "@react-three/drei";
import { createStore } from "zustand/vanilla";
import { AnimationContext } from "../../context";
import type { AnimationStore } from "../../store";
import type { MetaCurve } from "../../types";
import { LayerBand } from "../../types";
import { MetaCurveLine } from "../../components/canvas-sheet/meta-curve-line";

vi.mock("@react-three/drei", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@react-three/drei")>()),
  Line: vi.fn(() => null),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const drawWith = (metaCurves: Record<string, MetaCurve> | undefined) =>
  render(
    <AnimationContext.Provider value={createStore(() => ({ metaCurves })) as unknown as AnimationStore}>
      <MetaCurveLine
        trackId="t"
        xTransform={(stamp) => stamp / 1000}
        height={100}
        verticalBounds={{ min: -1, max: 1 }}
        color="#fff"
        layer={LayerBand.ForegroundSelected}
      />
    </AnimationContext.Provider>,
  );

const curve = (timesMs: number[], values: number[]): MetaCurve => ({
  timesMs: Float64Array.from(timesMs),
  values: Float64Array.from(values),
});

it("draws nothing for a track the host has no curve for", () => {
  drawWith(undefined);
  drawWith({ other: curve([0, 10], [0, 1]) });
  expect(Line).not.toHaveBeenCalled();
});

it("draws nothing for a curve of fewer than two points", () => {
  drawWith({ t: curve([0], [0]) });
  expect(Line).not.toHaveBeenCalled();
});

it("draws the host's curve through the row's time transform and value axis", () => {
  drawWith({ t: curve([0, 500, 1000], [-1, 0, 1]) });
  const { points } = vi.mocked(Line).mock.lastCall![0] as { points: [number, number, number][] };
  expect(points.map(([x]) => x)).toEqual([0, 0.5, 1]);
  const [low, middle, high] = points.map(([, y]) => y);
  expect(low).toBeLessThan(middle);
  expect(middle).toBeLessThan(high);
  expect(new Set(points.map(([, , z]) => z)).size).toBe(1);
});
