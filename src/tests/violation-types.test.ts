import { describe, expect, it } from "vitest";
import {
  inViolationSelection,
  shownViolationSegments,
  shownViolations,
  violationCountLabel,
  violationSelection,
  violationSubjectKey,
  violationWorldRange,
  type ViolationSelection,
} from "../functions/violation-types";
import { buildFilteredSourceRowId, entityRowId } from "../functions";
import {
  ViolationType,
  type DerivedSnapshot,
  type Namespace,
  type SelectionState,
  type Violation,
  type ViolationSet,
} from "../types";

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
    const selection: ViolationSelection = { trackIds: new Set(["t2"]), entities: new Set() };
    const shown = shownViolationSegments(set, new Set([ViolationType.Upper]), selection);
    expect(shown.map((segment) => segment.id)).toEqual(["s1", "s2"]);
  });
});

/** A robot's own violation: on its namespace, naming a joint, with no track. */
const own = (id: string, subject: string): Violation => ({
  id,
  stampRange: { start: 1000, end: 1500 },
  type: ViolationType.Torque,
  namespace: "ns",
  subject,
});

const selected = (anchorRowId: string | undefined, trackIds: string[]): SelectionState => ({
  instanceId: "i",
  keypoints: new Map(trackIds.map((trackId) => [trackId, new Set<string>()])),
  reference:
    anchorRowId === undefined ? null : ({ rowId: anchorRowId } as SelectionState["reference"]),
});

describe("what a selection covers", () => {
  it("covers an entity's own violations only while its row is the anchor", () => {
    const shoulder = own("o", "shoulder_lift_joint");
    const byRow = violationSelection(selected(entityRowId("ns"), ["t1", "t2"]));
    expect(byRow.entities).toEqual(new Set(["ns"]));
    expect(inViolationSelection(shoulder, byRow)).toBe(true);
    // A view's filtered copy of the row is the same row.
    const byCopy = violationSelection(
      selected(buildFilteredSourceRowId("v", entityRowId("ns")), []),
    );
    expect(inViolationSelection(shoulder, byCopy)).toBe(true);
    // Its tracks selected on their own leave it out; another entity's row too.
    expect(inViolationSelection(shoulder, violationSelection(selected("ns/i/t1", ["t1"])))).toBe(
      false,
    );
    expect(
      inViolationSelection(shoulder, violationSelection(selected(entityRowId("other"), []))),
    ).toBe(false);
  });

  it("covers a track's violations by its track, whatever the anchor", () => {
    const byRow = violationSelection(selected(entityRowId("ns"), ["t1"]));
    expect(inViolationSelection(violation("a", "t1", ViolationType.Velocity), byRow)).toBe(true);
    expect(inViolationSelection(violation("b", "t2", ViolationType.Velocity), byRow)).toBe(false);
  });

  it("counts an entity's own violations once its row is selected", () => {
    const rows = {
      [entityRowId("ns")]: {
        computed: {
          violationSet: { violations: { o: own("o", "elbow_joint"), a: set.violations.a } },
        },
      },
    } as unknown as DerivedSnapshot["rows"];
    const ids = (selection?: ViolationSelection) =>
      shownViolations(rows, new Set(), selection).map((violation) => violation.id);
    expect(ids()).toEqual(["o", "a"]);
    expect(ids(violationSelection(selected("ns/i/t1", ["t1"])))).toEqual(["a"]);
    expect(ids(violationSelection(selected(entityRowId("ns"), ["t1"])))).toEqual(["o", "a"]);
  });
});

describe("an entity's own violation", () => {
  it("is on the timeline's clock already, and keyed by its entity and subject", () => {
    const namespaces = {
      ns: { animationInstances: { i: { settings: { offset: 500, timescale: 2 } } } },
    } as unknown as Record<string, Namespace>;
    const shoulder = own("o", "shoulder_lift_joint");
    expect(violationWorldRange(shoulder, namespaces)).toEqual({ start: 1000, end: 1500 });
    // A track's stamps are its instance's: 1000 ms of the clip at twice the speed, from 500.
    expect(
      violationWorldRange(
        { ...violation("a", "t1", ViolationType.Velocity), stampRange: { start: 1000, end: 1000 } },
        namespaces,
      ),
    ).toEqual({ start: 1000, end: 1000 });
    expect(violationSubjectKey(shoulder)).toBe(`${entityRowId("ns")}#shoulder_lift_joint`);
    expect(violationSubjectKey(set.violations.a)).toBe("t1");
  });
});

describe("the count's label", () => {
  it("shows up to 99 as it is, and more as 99+", () => {
    expect(violationCountLabel(0)).toBe("0");
    expect(violationCountLabel(99)).toBe("99");
    expect(violationCountLabel(100)).toBe("99+");
  });
});
