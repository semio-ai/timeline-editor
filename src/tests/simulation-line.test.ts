import { describe, expect, it } from "vitest";
import { Theme } from "@semio/ui";
import { SIMULATION_LINE_COLORS, simulationLineSegments } from "../functions/simulation-line";
import type { SimulationSpan } from "../types/data/simulation-span";

const simulated = (start: number, end: number): SimulationSpan => ({
  start,
  end,
  state: "simulated",
});
const invalidated = (start: number, end: number): SimulationSpan => ({
  start,
  end,
  state: "invalidated",
});

describe("the simulation line's segments", () => {
  it("draws nothing for no spans", () => {
    expect(simulationLineSegments(undefined)).toEqual([]);
    expect(simulationLineSegments([])).toEqual([]);
  });

  it("draws a simulation streaming in as simulated up to its frontier, invalidated past it", () => {
    expect(simulationLineSegments([invalidated(400, 2000), simulated(0, 400)])).toEqual([
      { start: 0, end: 400, state: "simulated" },
      { start: 400, end: 2000, state: "invalidated" },
    ]);
  });

  it("shows an invalidated span over a simulated one it overlaps", () => {
    // One robot simulated throughout, another invalidated from 1 s.
    expect(simulationLineSegments([simulated(0, 3000), invalidated(1000, 2000)])).toEqual([
      { start: 0, end: 1000, state: "simulated" },
      { start: 1000, end: 2000, state: "invalidated" },
      { start: 2000, end: 3000, state: "simulated" },
    ]);
  });

  it("joins touching and overlapping spans of one state, and drops those with no length", () => {
    expect(
      simulationLineSegments([
        simulated(0, 500),
        simulated(500, 900),
        simulated(800, 1200),
        invalidated(1500, 1500),
        simulated(2000, 2400),
      ]),
    ).toEqual([
      { start: 0, end: 1200, state: "simulated" },
      { start: 2000, end: 2400, state: "simulated" },
    ]);
  });

  it("leaves nothing simulated of a span invalidated spans cover", () => {
    expect(
      simulationLineSegments([simulated(100, 900), invalidated(0, 500), invalidated(450, 1000)]),
    ).toEqual([{ start: 0, end: 1000, state: "invalidated" }]);
  });
});

describe("the simulation line's colours", () => {
  it("tells simulated from invalidated in either theme, each theme its own shade", () => {
    for (const theme of [Theme.Light, Theme.Dark] as const) {
      const colors = SIMULATION_LINE_COLORS[theme];
      expect(colors.simulated).not.toBe(colors.invalidated);
    }
    expect(SIMULATION_LINE_COLORS[Theme.Light]).not.toEqual(SIMULATION_LINE_COLORS[Theme.Dark]);
  });
});
