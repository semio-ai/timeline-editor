import { describe, expect, it } from "vitest";
import { withStableIds } from "../functions/stable-violation-ids";
import { ViolationType, type Violation } from "../types";

const violation = (
  id: string,
  start: number,
  end: number,
  type = ViolationType.Velocity,
  trackId = "t",
): Violation => ({
  id,
  stampRange: { start, end },
  type,
  trackId,
  namespace: "ns",
  instanceId: "i",
});

describe("withStableIds", () => {
  it("keeps the id of the violation a moved one overlaps", () => {
    const before = [violation("a", 100, 300)];
    const after = withStableIds(before, [violation("fresh", 200, 400)]);
    expect(after).toEqual([violation("a", 200, 400)]);
  });

  it("answers the previous list itself when nothing changed", () => {
    const before = [violation("a", 100, 300), violation("b", 500, 600, ViolationType.Upper)];
    const after = withStableIds(before, [
      violation("x", 100, 300),
      violation("y", 500, 600, ViolationType.Upper),
    ]);
    expect(after).toBe(before);
  });

  it("keeps an unchanged violation's object when another one changes", () => {
    const before = [violation("a", 100, 300), violation("b", 500, 600)];
    const after = withStableIds(before, [violation("x", 100, 300), violation("y", 550, 700)]);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toEqual(violation("b", 550, 700));
  });

  it("gives a new violation its own id, and never matches across kinds, tracks or a gap", () => {
    const before = [violation("a", 100, 300)];
    const after = withStableIds(before, [
      violation("upper", 100, 300, ViolationType.Upper),
      violation("other-track", 100, 300, ViolationType.Velocity, "u"),
      violation("later", 400, 500),
    ]);
    expect(after.map((v) => v.id)).toEqual(["upper", "other-track", "later"]);
  });

  it("keeps a violation whose control group changed as a new object with the old id", () => {
    const before = [{ ...violation("a", 100, 300), group: { id: "arm", instanceId: "i" } }];
    const moved = { ...violation("x", 100, 300), group: { id: "arm:joints", instanceId: "i" } };
    const [after] = withStableIds(before, [moved]);
    expect(after).not.toBe(before[0]);
    expect(after).toEqual({ ...moved, id: "a" });
  });

  it("gives one previous id to one violation when a violation splits in two", () => {
    const before = [violation("a", 100, 500)];
    const after = withStableIds(before, [violation("x", 100, 200), violation("y", 300, 500)]);
    expect(after.map((v) => v.id)).toEqual(["a", "y"]);
  });

  it("keeps a violation whose detail changed as a new object with the old id", () => {
    const before = [{ ...violation("a", 100, 300), detail: { peak: 4, peakStamp: 150, limit: 3 } }];
    const after = withStableIds(before, [
      { ...violation("x", 100, 300), detail: { peak: 5, peakStamp: 150, limit: 3 } },
    ]);
    expect(after[0]).not.toBe(before[0]);
    expect(after[0].id).toBe("a");
    expect(after[0].detail?.peak).toBe(5);
  });

  it("keeps an entity's own violation by its subject", () => {
    const held = (id: string, subject: string, start: number): Violation => ({
      id,
      stampRange: { start, end: start + 200 },
      type: ViolationType.Torque,
      namespace: "ns",
      subject,
    });
    const before = [
      held("shoulder", "shoulder_lift_joint", 100),
      held("elbow", "elbow_joint", 100),
    ];
    const after = withStableIds(before, [
      held("x", "elbow_joint", 150),
      held("y", "shoulder_lift_joint", 150),
    ]);
    expect(after.map((v) => v.id)).toEqual(["elbow", "shoulder"]);
  });
});
