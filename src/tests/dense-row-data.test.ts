import { describe, expect, it } from "vitest";
import { curveRuns, denseKeys, type DenseKeyContext } from "../functions/dense-row-data";
import { renderMarkersByKey } from "../functions/row-key-index";
import {
  LayerBand,
  TrackRender,
  type RenderMarker,
  type RenderSegment,
  type SelectionFrame,
} from "../types";

const trackKey = "ns/instance/track" as const;

const frame = (
  id: string,
  stamp: number,
  layerBand = LayerBand.ForegroundUnselected,
  selectable = true,
): SelectionFrame => ({
  id,
  stamp,
  points: [
    { markerId: id, trackId: "track", trackKey, instanceId: "instance", layerBand, selectable },
  ],
});

const marker = (id: string, value: number): RenderMarker =>
  ({ id, trackId: "track", trackKey, stamp: 0, value }) as RenderMarker;

describe("denseKeys", () => {
  const frames = [
    frame("k0", 0),
    frame("k1", 20, LayerBand.ForegroundSelected),
    frame("k2", 40, LayerBand.Background),
    frame("k3", 60),
  ];
  const context: DenseKeyContext = {
    markerLookup: renderMarkersByKey([marker("k0", 1), marker("k1", 2), marker("k3", 4)]),
    xTransform: (stamp) => stamp * 10,
    selectedInstanceId: "instance",
    selectedKeypoints: new Map([["track", new Set(["k1"])]]),
    reference: { rowId: "row", markerId: "k3" },
    rowId: "row",
    unused: [[50, 70]],
  };

  it("places each key at its world x with its marker's value", () => {
    const keys = denseKeys(frames, context);
    expect(keys.map((key) => key.x)).toEqual([0, 200, 400, 600]);
    expect(keys.map((key) => key.value)).toEqual([1, 2, 0, 4]);
  });

  it("marks the selected key, the reference key and the keys in unused spans", () => {
    const keys = denseKeys(frames, context);
    expect(keys.map((key) => key.selected)).toEqual([false, true, false, false]);
    expect(keys.map((key) => key.reference)).toEqual([false, false, false, true]);
    expect(keys.map((key) => key.faded)).toEqual([false, false, false, true]);
  });

  it("selects only keys of the selection's instance, and references only keys of its row", () => {
    const elsewhere = denseKeys(frames, {
      ...context,
      selectedInstanceId: "other",
      reference: { rowId: "other-row", markerId: "k3" },
    });
    expect(elsewhere.some((key) => key.selected || key.reference)).toBe(false);
  });

  it("draws a key no hexagon of its own would show in grey, in its own band", () => {
    const keys = denseKeys(frames, context);
    expect(keys.map((key) => key.foreground)).toEqual([true, true, false, true]);
    expect(keys.map((key) => key.band)).toEqual([
      LayerBand.ForegroundUnselected,
      LayerBand.ForegroundSelected,
      LayerBand.Background,
      LayerBand.ForegroundUnselected,
    ]);
    const unselectable = denseKeys(
      [frame("k0", 0, LayerBand.ForegroundUnselected, false)],
      context,
    );
    expect(unselectable[0].foreground).toBe(false);
  });
});

/** A segment of `trackId` whose row-space points are `points`. */
const segment = (id: string, trackId: string, buffer = false): RenderSegment => ({
  id,
  trackId,
  startKeypointId: `${id}-start`,
  endKeypointId: `${id}-end`,
  buffer,
  samples: {},
});

describe("curveRuns", () => {
  const points = new Map<string, number[]>();
  const pointsOf = (s: RenderSegment) => points.get(s.id) ?? null;

  it("joins a group row's segments into one run though they alternate tracks", () => {
    points.clear();
    const chain = ["a", "b", "a", "b", "a"].map((track, index) => {
      points.set(`s${index}`, [index * 10, index, index * 10 + 10, index + 1]);
      return segment(`s${index}`, track);
    });
    const runs = curveRuns(chain, TrackRender.Spline, pointsOf);
    expect(runs).toHaveLength(1);
    expect(runs[0].points).toEqual([0, 0, 10, 1, 20, 2, 30, 3, 40, 4, 50, 5]);
  });

  it("starts a new run where a segment does not meet the one before", () => {
    points.clear();
    points.set("s0", [0, 0, 10, 1]);
    points.set("s1", [10, 1, 20, 2]);
    points.set("s2", [30, 0, 40, 1]);
    const runs = curveRuns(
      [segment("s0", "a"), segment("s1", "a"), segment("s2", "b")],
      TrackRender.Spline,
      pointsOf,
    );
    expect(runs.map((run) => run.points)).toEqual([
      [0, 0, 10, 1, 20, 2],
      [30, 0, 40, 1],
    ]);
  });

  it("draws buffer segments as runs of their own, and leaves them out in the Transition view", () => {
    points.clear();
    points.set("s0", [0, 0, 10, 1]);
    points.set("s1", [10, 1, 20, 1]);
    points.set("s2", [20, 1, 30, 2]);
    const row = [segment("s0", "a"), segment("s1", "a", true), segment("s2", "a")];
    expect(
      curveRuns(row, TrackRender.Spline, pointsOf).map((run) => [run.buffer, run.points]),
    ).toEqual([
      [false, [0, 0, 10, 1]],
      [true, [10, 1, 20, 1]],
      [false, [20, 1, 30, 2]],
    ]);
    expect(
      curveRuns(row, TrackRender.Transition, pointsOf).map((run) => [run.buffer, run.points]),
    ).toEqual([
      [false, [0, 0, 10, 1]],
      [false, [20, 1, 30, 2]],
    ]);
  });

  it("skips segments without points, and drops runs of a single point", () => {
    points.clear();
    points.set("s1", [5, 5]);
    expect(curveRuns([segment("s0", "a"), segment("s1", "a")], TrackRender.Key, pointsOf)).toEqual(
      [],
    );
  });
});
