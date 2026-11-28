import { describe, expect, it } from "vitest";
import { shownViolationSegments, violationCountLabel } from "../functions/violation-types";
import { ViolationType, type Violation, type ViolationSet } from "../types";

const violation = (id: string, trackId: string, type: ViolationType): Violation => ({
  id,
  stampRange: { start: 0, end: 100 },
  type,
  trackId,
  namespace: "ns",
  instanceId: "i",
});

const set: ViolationSet = {
  violations: {
    a: violation("a", "t1", ViolationType.Velocity),
    b: violation("b", "t2", ViolationType.Torque),
    c: violation("c", "t2", ViolationType.Upper),
  },
  segments: [
    { id: "s1", stampRange: { start: 0, end: 100 }, violations: ["a", "b"] },
    { id: "s2", stampRange: { start: 200, end: 300 }, violations: ["b"] },
    { id: "s3", stampRange: { start: 400, end: 500 }, violations: ["c"] },
  ],
} as unknown as ViolationSet;

describe("the segments the timeline draws", () => {
  it("draws every segment as it is when no kind is hidden", () => {
    expect(shownViolationSegments(set, new Set())).toBe(set.segments);
  });

  it("leaves hidden kinds out of a segment, and drops a segment left with none", () => {
    const shown = shownViolationSegments(set, new Set([ViolationType.Torque]));
    expect(shown.map((segment) => [segment.id, segment.violations])).toEqual([
      ["s1", ["a"]],
      ["s3", ["c"]],
    ]);
    // An untouched segment is the same object.
    expect(shown[1]).toBe(set.segments[2]);
  });

  it("keeps only the segments with a violation of a selected track", () => {
    const shown = shownViolationSegments(set, new Set([ViolationType.Upper]), new Set(["t2"]));
    expect(shown.map((segment) => segment.id)).toEqual(["s1", "s2"]);
  });
});

describe("the count's label", () => {
  it("shows up to 99 as it is, and more as 99+", () => {
    expect(violationCountLabel(0)).toBe("0");
    expect(violationCountLabel(99)).toBe("99");
    expect(violationCountLabel(100)).toBe("99+");
  });
});
