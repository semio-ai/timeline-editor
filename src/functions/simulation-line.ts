import { Theme } from "@semio/ui";
import type { SimulationSpan } from "../types/data/simulation-span";

/** One stretch of the simulation line, in one colour, on the timeline's clock. */
export interface SimulationLineSegment {
  start: number;
  end: number;
  state: SimulationSpan["state"];
}

/**
 * The simulation line's segments for the host's spans, in time order, none
 * overlapping: where an invalidated span overlaps a simulated one the
 * invalidated span shows, since the simulation there no longer follows the
 * motion for at least one of the things it simulates. Touching or
 * overlapping spans of one state join into one segment, and a span with no
 * length draws nothing.
 */
export function simulationLineSegments(
  spans: readonly SimulationSpan[] | undefined,
): SimulationLineSegment[] {
  if (!spans?.length) return [];
  const invalidated = union(spans.filter((span) => span.state === "invalidated"));
  const simulated = union(spans.filter((span) => span.state === "simulated"));
  const segments: SimulationLineSegment[] = invalidated.map(([start, end]) => ({
    start,
    end,
    state: "invalidated",
  }));
  for (const [start, end] of simulated) {
    for (const [from, to] of subtract([start, end], invalidated)) {
      segments.push({ start: from, end: to, state: "simulated" });
    }
  }
  return segments.sort((a, b) => a.start - b.start);
}

type Interval = [number, number];

/** The spans' union, as disjoint intervals in time order. */
function union(spans: readonly SimulationSpan[]): Interval[] {
  const sorted = spans
    .filter((span) => span.end > span.start)
    .map((span): Interval => [span.start, span.end])
    .sort((a, b) => a[0] - b[0]);
  const merged: Interval[] = [];
  for (const [start, end] of sorted) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** What is left of `interval` outside `holes`, which are disjoint and in time order. */
function subtract(interval: Interval, holes: readonly Interval[]): Interval[] {
  const left: Interval[] = [];
  let from = interval[0];
  for (const [start, end] of holes) {
    if (end <= from) continue;
    if (start >= interval[1]) break;
    if (start > from) left.push([from, start]);
    from = Math.max(from, end);
  }
  if (from < interval[1]) left.push([from, interval[1]]);
  return left;
}

/**
 * The simulation line's colours: Semio's info teal for a simulated stretch
 * and its warning yellow for an invalidated one, each at 65% of its chroma so
 * the line reads as a quiet status beside the ruler's ticks. A light sheet
 * takes the 600 shades' lightness and a dark one the 500 shades', so both
 * stand off their ruler. The yellow keeps the 500 shade's hue in both, since
 * the 600 shade's leans orange.
 */
export const SIMULATION_LINE_COLORS: Record<
  Theme.Light | Theme.Dark,
  Record<SimulationSpan["state"], string>
> = {
  // oklch(60% 0.077 184.7) and oklch(68.1% 0.120 86.0)
  [Theme.Light]: { simulated: "#448f86", invalidated: "#b99333" },
  // oklch(70.4% 0.091 182.5) and oklch(79.5% 0.120 86.0)
  [Theme.Dark]: { simulated: "#56b2a4", invalidated: "#deb65a" },
};
