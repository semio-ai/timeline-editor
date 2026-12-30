import { test, expect } from "vitest";
import { computeTrackViolations } from "../functions/compute-track-violations";
import { ViolationType } from "../types";
import { curveOf } from "./curves";

test("An animation that shifts from within to outside bounds gets a bounds error at the midpoint", () => {
  const track1 = {
    id: "track1",
    animatableId: "animatable1",
    name: "Track 1",
    points: [
      { id: "point1", stamp: 0, value: -1 },
      { id: "point2", stamp: 2000, value: 1 },
    ],
  };
  const defaultInstance = {
    id: "some",
    animationId: "thing",
    settings: { offset: 0, timescale: 1, active: true },
  };
  // The track's curve, evaluated exactly
  const track1Interpolator = curveOf(track1);

  // Compute the track violations
  const violations = computeTrackViolations(
    track1Interpolator,
    2000,
    "track1",
    "default",
    defaultInstance.id,
    {
      id: "some-animatable-id",
      name: "Some Animatable",
      type: "number",
      default: 0,
      constraints: {
        min: -1,
        max: 0,
        velocity: 10,
      },
    },
  );

  expect(violations.length).toEqual(1);
  const violation = violations[0];
  expect(violation).toBeDefined();
  if (!violation) {
    throw new Error("Expected a violation");
  }
  expect(violation.type).toEqual(ViolationType.Upper);
  expect(violation.stampRange.start).toBeCloseTo(1010, 0); // ~50.5% of 2000ms
  expect(violation.stampRange.end).toBeCloseTo(2000, 0);
});

test("a value hovering at the limit within float tolerance produces no bound violation", () => {
  const max = 1;
  // A segment held flat AT the limit samples from the spline as max ± float
  // error; a strict `>` test would paint scattered violations across the range.
  const interpolator = (time: number) => max + Math.sin(time / 10) * 1e-9;

  const violations = computeTrackViolations(interpolator, 2000, "track1", "default", "some", {
    id: "some-animatable-id",
    name: "Some Animatable",
    type: "number",
    default: 0,
    constraints: { min: -1, max, velocity: 1e9 },
  });

  expect(violations.filter((v) => v.type === ViolationType.Upper)).toHaveLength(0);
});

test("a value clearly beyond the limit still reports a bound violation", () => {
  const max = 1;
  const interpolator = () => max + 0.5; // well past the tolerance

  const violations = computeTrackViolations(interpolator, 2000, "track1", "default", "some", {
    id: "some-animatable-id",
    name: "Some Animatable",
    type: "number",
    default: 0,
    constraints: { min: -1, max, velocity: 1e9 },
  });

  expect(violations.some((v) => v.type === ViolationType.Upper)).toBe(true);
});

test("a velocity sitting at the limit within float tolerance produces no velocity violation", () => {
  const limit = 1; // per second
  // Linear motion whose computed velocity is the limit plus float-level error.
  // (velocity = k * 1000 per second; see computeTrackViolations' timeDelta.)
  const k = (1 + 1e-9) / 1000;
  const interpolator = (time: number) => k * time;

  const violations = computeTrackViolations(interpolator, 2000, "track1", "default", "some", {
    id: "some-animatable-id",
    name: "Some Animatable",
    type: "number",
    default: 0,
    constraints: { min: -1e9, max: 1e9, velocity: limit },
  });

  expect(violations.filter((v) => v.type === ViolationType.Velocity)).toHaveLength(0);
});

/** The velocity violations over 2 s of a joint that follows `curve` under the limit `velocity`. */
function velocityViolations(
  curve: Parameters<typeof computeTrackViolations>[0],
  velocity: number | undefined,
) {
  return computeTrackViolations(curve, 2000, "track1", "default", "some", {
    id: "some-animatable-id",
    name: "Some Animatable",
    type: "number",
    default: 0,
    constraints: { velocity },
  }).filter((violation) => violation.type === ViolationType.Velocity);
}

/** A joint that holds, moves at `speed` from 0.5 s to 1.5 s, then holds, with no velocities of its own. */
const rampOf = (speed: number) => (time: number) =>
  (speed * (Math.min(Math.max(time, 500), 1500) - 500)) / 1000;

/** A track's exact curve, with its velocities, that goes from 0 to `value` over 2 s. */
const trackTo = (value: number) =>
  curveOf({
    id: "track1",
    animatableId: "some-animatable-id",
    name: "Track 1",
    points: [
      { id: "point1", stamp: 0, value: 0 },
      { id: "point2", stamp: 2000, value },
    ],
  });

test("Flags speeds above the joint limit in either direction", () => {
  for (const direction of [1, -1]) {
    expect(velocityViolations(rampOf(direction * 2), 2)).toHaveLength(0);

    const [violation, ...others] = velocityViolations(rampOf(direction * 2.1), 2);
    expect(others).toHaveLength(0);
    // Violation boundaries have ~10ms precision (step interval)
    expect(violation?.stampRange.start).toBeCloseTo(500, -2);
    expect(violation?.stampRange.end).toBeCloseTo(1500, -2);

    // The mean speed is 1, so some of the curve is above 0.9 and none is near 100.
    expect(velocityViolations(trackTo(direction * 2), 0.9)).not.toHaveLength(0);
    expect(velocityViolations(trackTo(direction * 2), 100)).toHaveLength(0);
  }
});

test.each([
  ["missing", undefined],
  ["zero", 0],
  // A limit that did not parse, as it is computed and as JSON stores it.
  ["NaN", NaN],
  ["null", null as unknown as undefined],
])("a joint whose speed limit is %s is never flagged", (_, limit) => {
  for (const speed of [100, -100]) {
    expect(velocityViolations(rampOf(speed), limit)).toHaveLength(0);
    expect(velocityViolations(trackTo(speed), limit)).toHaveLength(0);
  }
});
