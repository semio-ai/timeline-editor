import { describe, expect, it } from "vitest";
import type { AnimatableValue, DeprecatedComplexAnimatableValue, RawValue } from "@semio/data";
import type { Track } from "../types";
import { migrateAnimationData } from "../functions/migrate-animation-data";
import { normalizeTrackData } from "../functions/normalize-track-data";

/**
 * A composite value split into one animatable per axis keeps the whole
 * value's rate limits on every axis: velocity, acceleration and jerk.
 */
type PhysicsVector = Extract<DeprecatedComplexAnimatableValue, { type: "vector2" }> & {
  constraints: Extract<DeprecatedComplexAnimatableValue, { type: "vector2" }>["constraints"] & {
    acceleration?: number;
    jerk?: number;
  };
};
const vector = (): PhysicsVector => ({
  id: "vector",
  name: "V",
  type: "vector2",
  default: { x: 0, y: 0 },
  constraints: { min: [-1, -2], max: [1, 2], velocity: 3, acceleration: 30, jerk: 300 },
});

const track: Track<RawValue> = {
  id: "t",
  name: "T",
  animatableId: "vector",
  points: [{ id: "p", stamp: 100, value: { x: 1, y: 2 } }],
};

const axes = (animatables: Record<string, AnimatableValue> | undefined) =>
  Object.values(animatables ?? {}).filter((animatable) => animatable.group?.id !== undefined);

describe("the per-axis split", () => {
  it("copies velocity, acceleration and jerk to each axis when normalizing tracks", () => {
    const { animatables } = normalizeTrackData({
      tracks: { t: track },
      animatables: { vector: vector() },
    });
    const split = axes(animatables);
    expect(split).toHaveLength(2);
    for (const axis of split) {
      expect(axis.constraints).toMatchObject({ velocity: 3, acceleration: 30, jerk: 300 });
    }
    expect(
      split.map((axis) => (axis.constraints as { max?: number }).max ?? 0).sort((a, b) => a - b),
    ).toEqual([1, 2]);
  });

  it("copies velocity, acceleration and jerk to each axis when migrating a stored animation", () => {
    const content = { id: "a", name: "A", groups: [], formatVersion: 2, tracks: [track] };
    const { animatables } = migrateAnimationData(content, { vector: vector() });
    const split = axes(animatables as Record<string, AnimatableValue>);
    expect(split).toHaveLength(2);
    for (const axis of split) {
      expect(axis.constraints).toMatchObject({ velocity: 3, acceleration: 30, jerk: 300 });
    }
  });
});

describe("legacy bounds without rate limits", () => {
  const legacyVector = (): DeprecatedComplexAnimatableValue => ({
    id: "vector",
    type: "vector2",
    default: { x: 0, y: 0 },
    constraints: { min: [-1, -2], max: [1, 2] },
  });
  const expectBounds = (values: Record<string, AnimatableValue> | undefined) => {
    const split = axes(values);
    expect(split).toHaveLength(2);
    expect(split.map((axis) => axis.constraints)).toEqual([
      { min: -1, max: 1, velocity: undefined, acceleration: undefined, jerk: undefined },
      { min: -2, max: 2, velocity: undefined, acceleration: undefined, jerk: undefined },
    ]);
  };
  it("normalizes min/max-only composite values", () => {
    expectBounds(
      normalizeTrackData({ tracks: { t: track }, animatables: { vector: legacyVector() } })
        .animatables,
    );
  });
  it("migrates min/max-only composite values", () => {
    const content = { id: "a", name: "A", groups: [], formatVersion: 2, tracks: [track] };
    expectBounds(
      migrateAnimationData(content, { vector: legacyVector() }).animatables as Record<
        string,
        AnimatableValue
      >,
    );
  });
});
