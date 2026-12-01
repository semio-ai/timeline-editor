import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { computedRowId, computedSourceRows } from "../computed-rows";
import { setHostCurves } from "../host-curves";
import { ComputedValueRenderer } from "../components/canvas-sheet/computed-value-renderer";
import { ComputedValueControl } from "../components/computed-value-control";
import { TrackRender } from "../types";

// Exercise the real TraceLine's scale and projection; only its WebGL primitive is replaced.
vi.mock("@react-three/drei", () => ({
  Line: ({ points, color }: { points: number[][]; color: string }) => (
    <span data-points={JSON.stringify(points)} data-color={color} />
  ),
}));

// T4 replaces Drei's Line with this internal primitive on integration. Keep the
// trace renderer test at that same WebGL boundary across either implementation.
vi.mock("../components/_internal/timeline-line", () => ({
  TimelineLine: ({ points, color }: { points: number[][]; color: string }) => (
    <span data-points={JSON.stringify(points)} data-color={color} />
  ),
}));

// Server rendering intentionally reads no external host curve. For this deterministic
// renderer test read the same host snapshot that a client subscription would supply.
vi.mock("../host-curves", async (original) => {
  const actual = await original<typeof import("../host-curves")>();
  return { ...actual, useHostCurve: actual.hostCurveFor };
});

afterEach(() => setHostCurves(new Map()));

describe("computed trace renderer", () => {
  it("draws host samples as an inert curve at timeline millisecond stamps", () => {
    const id = computedRowId("motor");
    const row = computedSourceRows([{ id: "motor", name: "Sent values", color: "#ff0000" }])[id];
    setHostCurves(
      new Map([
        [
          id,
          {
            trace: [
              [1200, -2],
              [1600, 2],
            ],
            // Even if the host supplies key decorations, a computed row has no key renderer.
            followerKeys: [[1200, -2]],
          },
        ],
      ]),
    );
    const markup = renderToStaticMarkup(
      <ComputedValueRenderer
        row={row}
        sourceRowId={id}
        height={101}
        trackRender={TrackRender.Preview}
      />,
    );
    expect(markup).toContain("1200,-40");
    expect(markup).toContain("1600,40");
    expect(markup).toContain('data-color="#ff0000"');
    expect(markup.match(/data-points/g)).toHaveLength(1);
    expect(markup).not.toContain("cylinder");
    const controls = renderToStaticMarkup(<ComputedValueControl row={row} />);
    expect(controls).toContain("Sent values");
    expect(controls).toContain("Read Only");
    expect(controls).not.toMatch(/button|input/);
  });

  it("draws no line for missing/invalid samples and never leaks non-finite geometry", () => {
    const id = computedRowId("empty");
    const row = computedSourceRows([{ id: "empty", name: "Empty" }])[id];
    expect(
      renderToStaticMarkup(<ComputedValueRenderer row={row} sourceRowId={id} />),
    ).not.toContain("data-points");
    setHostCurves(
      new Map([
        [
          id,
          {
            trace: [
              [0, NaN],
              [Infinity, 4],
            ],
          },
        ],
      ]),
    );
    expect(renderToStaticMarkup(<ComputedValueRenderer row={row} sourceRowId={id} />)).not.toMatch(
      /data-points|NaN|Infinity/,
    );
  });
});
