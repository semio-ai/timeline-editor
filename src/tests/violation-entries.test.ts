import { describe, expect, it } from "vitest";
import {
  measureViolation,
  violationEntries,
  violationOvershoot,
  violationSeries,
  type ViolationEntryState,
} from "../functions/violation-entries";
import { DEFAULT_COLOR } from "../constants";
import { ViolationType, type DerivedTrackSnapshot, type TrackKey, type Violation } from "../types";

/**
 * A host's inspector lists the editor's violations through `violationEntries`:
 * each with its track's row, its place in the track list's hierarchy, its
 * glyph and colour, and its interval on the timeline's clock.
 */

const violation = (
  id: string,
  trackId: string,
  type: ViolationType,
  start: number,
  end: number,
  instanceId = "i",
): Violation => ({
  id,
  stampRange: { start, end },
  type,
  trackId,
  namespace: "ns",
  instanceId,
});

const derived = (
  violations: Violation[],
  curve: (stamp: number) => number = () => 0,
  derivative: (stamp: number) => number = () => 0,
): DerivedTrackSnapshot => ({
  canonical: { curve, derivative, violations },
  metadata: undefined,
});

const KEY_PAN: TrackKey = "ns/i/pan";
const KEY_TILT: TrackKey = "ns/i/tilt";

/** A robot group holding an arm group holding two joint tracks, pan and tilt. */
function state(tracks: Record<TrackKey, DerivedTrackSnapshot>): ViolationEntryState {
  const leaf = (id: string, parentId: string, iconCode: string) => ({
    id,
    name: `${id} row`,
    parentId,
    data: [{ iconCode }],
  });
  return {
    derivedSnapshot: {
      tracks,
      rows: {
        robot: { id: "robot", trackKeys: [KEY_PAN, KEY_TILT], computed: {} },
        arm: { id: "arm", trackKeys: [KEY_PAN, KEY_TILT], computed: {} },
        "pan-row": { id: "pan-row", trackKeys: [KEY_PAN], computed: {} },
        "tilt-row": { id: "tilt-row", trackKeys: [KEY_TILT], computed: {} },
      },
    },
    tracks: {
      pan: { id: "pan", animatableId: "pan-joint", settings: { color: "#ff0000" } },
      tilt: { id: "tilt", animatableId: "tilt-joint" },
    },
    animatables: {
      "pan-joint": { id: "pan-joint", name: "Pan", type: "number", pub: {} },
      "tilt-joint": { id: "tilt-joint", name: "Tilt", type: "number", pub: { color: "#00ff00" } },
    },
    namespaces: {
      ns: { id: "ns", name: "UR3", animationInstances: {} },
    },
    instancedTrackSources: {
      robot: { id: "robot", name: "Robot", data: [] },
      arm: { id: "arm", name: "Arm", parentId: "robot", data: [] },
      "pan-row": leaf("pan-row", "arm", "rad"),
      "tilt-row": leaf("tilt-row", "arm", "deg"),
    },
    sourceRowIds: { flat: ["robot", "arm", "pan-row", "tilt-row"], spline: [] },
  } as unknown as ViolationEntryState;
}

describe("the inspector's violation entries", () => {
  it("lists every track's violations in timeline order, by start then track name", () => {
    const entries = violationEntries(
      state({
        [KEY_PAN]: derived([violation("p2", "pan", ViolationType.Upper, 900, 1000)]),
        [KEY_TILT]: derived([
          violation("t1", "tilt", ViolationType.Velocity, 100, 200),
          violation("t2", "tilt", ViolationType.Upper, 900, 950),
        ]),
      }),
    );
    expect(entries.map((entry) => entry.violation.id)).toEqual(["t1", "p2", "t2"]);
  });

  it("places each under the track list's hierarchy, ending at its track's own row", () => {
    const [entry] = violationEntries(
      state({ [KEY_PAN]: derived([violation("p", "pan", ViolationType.Upper, 0, 10)]) }),
    );
    expect(entry.rowId).toBe("pan-row");
    expect(entry.path.map((step) => [step.id, step.name, step.order])).toEqual([
      ["robot", "Robot", 0],
      ["arm", "Arm", 1],
      ["pan-row", "Pan", 2],
    ]);
    expect(entry.name).toBe("Pan");
    expect(entry.iconCode).toBe("rad");
  });

  it("colours each by its track's colour, else its animatable's, else the default", () => {
    const s = state({
      [KEY_PAN]: derived([violation("p", "pan", ViolationType.Upper, 0, 10)]),
      [KEY_TILT]: derived([violation("t", "tilt", ViolationType.Upper, 20, 30)]),
    });
    const [pan, tilt] = violationEntries(s);
    expect(pan.color).toBe("#ff0000");
    expect(tilt.color).toBe("#00ff00");
    (s.animatables["tilt-joint"] as { pub: object }).pub = {};
    expect(violationEntries(s)[1].color).toBe(DEFAULT_COLOR);
  });

  it("leaves out the hidden kinds, and lists nothing before the snapshot is built", () => {
    const s = state({
      [KEY_TILT]: derived([
        violation("t1", "tilt", ViolationType.Velocity, 100, 200),
        violation("t2", "tilt", ViolationType.Upper, 900, 950),
      ]),
    });
    expect(
      violationEntries(s, new Set([ViolationType.Velocity])).map((e) => e.violation.id),
    ).toEqual(["t2"]);
    expect(violationEntries({ ...s, derivedSnapshot: undefined })).toEqual([]);
  });

  it("places the interval on the timeline's clock, and names the namespace only among several", () => {
    const s = state({ [KEY_PAN]: derived([violation("p", "pan", ViolationType.Upper, 100, 300)]) });
    s.namespaces.ns.animationInstances = {
      i: { id: "i", settings: { offset: 1000, timescale: 2 } },
    } as never;
    const [entry] = violationEntries(s);
    expect(entry.range).toEqual({ start: 1050, end: 1150 });
    expect(entry.context).toBeUndefined();
    s.namespaces.other = { id: "other", name: "Quori", animationInstances: {} } as never;
    expect(violationEntries(s)[0].context).toBe("UR3");
  });

  it("breaks a tie in start by track name", () => {
    const entries = violationEntries(
      state({
        [KEY_TILT]: derived([violation("t", "tilt", ViolationType.Upper, 100, 200)]),
        [KEY_PAN]: derived([violation("p", "pan", ViolationType.Upper, 100, 200)]),
      }),
    );
    expect(entries.map((entry) => entry.name)).toEqual(["Pan", "Tilt"]);
  });

  it("takes a track's row from the track list only, past a smaller row the list no longer has", () => {
    const s = state({ [KEY_PAN]: derived([violation("p", "pan", ViolationType.Upper, 0, 10)]) });
    // A row the snapshot still holds, as small as the track's own and met first,
    // though the track list has dropped it.
    s.derivedSnapshot!.rows = {
      stale: { id: "stale", trackKeys: [KEY_PAN], computed: {} },
      ...s.derivedSnapshot!.rows,
    } as never;
    const [entry] = violationEntries(s);
    expect(entry.rowId).toBe("pan-row");
    expect(entry.path.map((step) => step.name)).toEqual(["Robot", "Arm", "Pan"]);
  });

  it("gives a track no row holds a path of its own and no row to select", () => {
    const s = state({});
    s.derivedSnapshot!.tracks["ns/i/hidden" as TrackKey] = derived([
      violation("h", "hidden", ViolationType.Upper, 0, 10),
    ]);
    const [entry] = violationEntries(s);
    expect(entry.rowId).toBeNull();
    expect(entry.path).toEqual([
      { id: "track:ns/i/hidden", name: "hidden", order: Number.MAX_SAFE_INTEGER },
    ]);
    expect(entry.iconCode).toBe("none");
  });
});

describe("a violation's measure", () => {
  const bounds = {
    id: "a",
    name: "A",
    type: "number",
    constraints: { min: -1, max: 1, velocity: 2 },
  } as never;

  it("takes the host's measure when it has one", () => {
    const hosted = {
      ...violation("v", "pan", ViolationType.Torque, 0, 100),
      detail: { peak: 30, peakStamp: 40, limit: 28 },
    };
    expect(measureViolation(hosted, undefined, undefined)).toEqual({
      peak: 30,
      peakStamp: 40,
      limit: 28,
    });
  });

  it("reads an upper bound's highest value from the curve against the animatable's max", () => {
    const track = derived([], (stamp) => 1 + Math.sin((Math.PI * stamp) / 100) * 0.5);
    const measure = measureViolation(
      violation("v", "pan", ViolationType.Upper, 0, 100),
      track,
      bounds,
    );
    expect(measure.limit).toBe(1);
    expect(measure.peak).toBeCloseTo(1.5, 3);
    expect(measure.peakStamp).toBeCloseTo(50, 0);
  });

  it("reads a lower bound's lowest value, and a velocity's fastest change in either direction", () => {
    const track = derived(
      [],
      (stamp) => -1 - stamp / 100,
      (stamp) => (stamp < 50 ? 2.5 : -3),
    );
    const lower = measureViolation(
      violation("l", "pan", ViolationType.Lower, 0, 100),
      track,
      bounds,
    );
    expect(lower).toMatchObject({ peak: -2, limit: -1 });
    const velocity = measureViolation(
      violation("v", "pan", ViolationType.Velocity, 0, 100),
      track,
      bounds,
    );
    expect(velocity).toMatchObject({ peak: -3, limit: 2 });
  });

  it("reads an upper bound's peak by value and a lower one's too, whatever their signs", () => {
    const negative = {
      id: "n",
      name: "N",
      type: "number",
      constraints: { min: -2, max: -1 },
    } as never;
    // Rising from -1 to -0.5: past a negative upper bound, by 0.5.
    const rising = derived([], (stamp) => -1 + stamp / 200);
    const upper = measureViolation(
      violation("u", "pan", ViolationType.Upper, 0, 100),
      rising,
      negative,
    );
    expect(upper.peak).toBeCloseTo(-0.5);
    expect(violationOvershoot(ViolationType.Upper, upper)).toEqual({
      amount: expect.closeTo(0.5) as number,
      percent: expect.closeTo(50) as number,
    });
    // Falling from 3 to 1.5 under a positive lower bound of 2.
    const positive = {
      id: "p",
      name: "P",
      type: "number",
      constraints: { min: 2, max: 4 },
    } as never;
    const falling = derived([], (stamp) => 3 - (stamp / 100) * 1.5);
    const lower = measureViolation(
      violation("l", "pan", ViolationType.Lower, 0, 100),
      falling,
      positive,
    );
    expect(lower.peak).toBeCloseTo(1.5);
  });

  it("reads a velocity on the timeline's clock, by the instance's timescale", () => {
    const twice = {
      ...derived(
        [],
        () => 0,
        () => 0.75,
      ),
      metadata: { animatableId: "a", duration: 1000, timescale: 2, offset: 0 },
    };
    const measure = measureViolation(
      violation("v", "pan", ViolationType.Velocity, 0, 100),
      twice,
      bounds,
    );
    // 0.75 a second of the animation, played at twice the speed: 1.5 a second.
    expect(measure.peak).toBeCloseTo(1.5);
    expect(
      violationSeries(violation("v", "pan", ViolationType.Velocity, 0, 100), twice)?.(50),
    ).toBe(1.5);
  });

  it("has no series and no limit for a kind the curve cannot give", () => {
    const rate = violation("r", "pan", ViolationType.Rate, 0, 100);
    expect(violationSeries(rate, derived([]))).toBeUndefined();
    expect(measureViolation(rate, derived([]), bounds)).toEqual({ limit: undefined });
  });
});

describe("a violation's overshoot", () => {
  it("counts past an upper bound upward, past a lower one downward, and a rate by its size", () => {
    expect(violationOvershoot(ViolationType.Upper, { peak: 1.5, limit: 1 })).toEqual({
      amount: 0.5,
      percent: 50,
    });
    expect(violationOvershoot(ViolationType.Lower, { peak: -1.5, limit: -1 })).toEqual({
      amount: 0.5,
      percent: 50,
    });
    expect(violationOvershoot(ViolationType.Velocity, { peak: -3, limit: 2 })).toEqual({
      amount: 1,
      percent: 50,
    });
  });

  it("has no share of a zero limit, and no overshoot without both a peak and a limit", () => {
    expect(violationOvershoot(ViolationType.Upper, { peak: 0.5, limit: 0 })).toEqual({
      amount: 0.5,
      percent: undefined,
    });
    expect(violationOvershoot(ViolationType.Upper, { limit: 1 })).toBeUndefined();
  });
});
