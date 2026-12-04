import { describe, expect, it } from "vitest";
import { Theme } from "@semio/ui";
import {
  batchedKeys,
  curveRuns,
  nearestWithin,
  segmentNear,
  spansNear,
  type BatchedKeyContext,
  type BatchedSegment,
} from "../functions/batched-row-data";
import { renderMarkersByKey } from "../functions/row-key-index";
import { keyBackdropColor, keySelectionColor } from "../components/canvas-sheet/utils/key-look";
import { fadeColor } from "../components/canvas-sheet/host-curve";
import { DEFAULT_COLOR, LAYER_BAND_OFFSETS, ROW_DEPTH_EPSILON } from "../constants";
import { LayerBand, TrackRender, type RenderMarker, type SelectionFrame } from "../types";

const trackKey = "ns/instance/track" as const;

const frame = (id: string, stamp: number): SelectionFrame => ({
  id,
  stamp,
  points: [
    {
      markerId: id,
      trackId: "track",
      trackKey,
      instanceId: "instance",
      layerBand: LayerBand.ForegroundUnselected,
      selectable: true,
    },
  ],
});

const marker = (
  id: string,
  value: number,
  layerBand: LayerBand = LayerBand.ForegroundUnselected,
): RenderMarker =>
  ({
    id,
    trackId: "track",
    trackKey,
    instanceId: "instance",
    stamp: 0,
    value,
    valueType: "number",
    layerBand,
  }) as RenderMarker;

const RED = "#ff0000";

describe("batchedKeys", () => {
  const frames = [frame("k0", 0), frame("k1", 20), frame("k2", 40), frame("k3", 60)];
  const context: BatchedKeyContext = {
    markerLookup: renderMarkersByKey([
      marker("k0", 1),
      marker("k1", 2, LayerBand.ForegroundSelected),
      marker("k2", 3, LayerBand.Background),
      marker("k3", 4),
    ]),
    xTransform: (stamp) => stamp * 10,
    trackRender: TrackRender.Key,
    theme: Theme.Light,
    colorOf: () => RED,
    selectedInstanceId: "instance",
    selectedKeypoints: new Map([["track", new Set(["k1"])]]),
    reference: { rowId: "row", markerId: "k3" },
    rowId: "row",
    unused: [[50, 70]],
  };

  it("places each key at its world x with its one numeric point's value", () => {
    const keys = batchedKeys(frames, context);
    expect(keys.map((key) => key.x)).toEqual([0, 200, 400, 600]);
    expect(keys.map((key) => key.value)).toEqual([1, 2, 3, 4]);
  });

  it("draws a hexagon only for a key with a point in a foreground band", () => {
    expect(batchedKeys(frames, context).map((key) => key.hexagon)).toEqual([
      true,
      true,
      false,
      true,
    ]);
  });

  it("colours keys as a key of its own does at rest", () => {
    const [plain, selected, , reference] = batchedKeys(frames, context);
    expect(plain.fill).toBe(RED);
    expect(plain.backdrop).toBe(keyBackdropColor(RED, Theme.Light));
    expect(selected.selected).toBe(true);
    expect(selected.backdrop).toBe(keySelectionColor(RED, Theme.Light));
    // The reference key sits in an unused span, so it is drawn from the faded colour.
    const faded = fadeColor(RED, Theme.Light);
    expect(reference.fill).toBe(keySelectionColor(faded, Theme.Light));
    expect(reference.backdrop).toBe(faded);
  });

  it("selects only keys of the selection's instance, and references only keys of its row", () => {
    const keys = batchedKeys(frames, {
      ...context,
      selectedInstanceId: "other",
      reference: { rowId: "other-row", markerId: "k3" },
    });
    expect(keys.some((key) => key.selected)).toBe(false);
    expect(keys[3].fill).toBe(fadeColor(RED, Theme.Light));
  });

  it("gives every key a stamp line in the Preview view, and only a background key one in the Key view", () => {
    expect(batchedKeys(frames, context).map((key) => Boolean(key.line))).toEqual([
      false,
      false,
      true,
      false,
    ]);
    const preview = batchedKeys(frames, { ...context, trackRender: TrackRender.Preview });
    expect(preview.every((key) => key.line)).toBe(true);
    expect(preview[0].line?.color).toBe(RED);
    expect(preview[2].line?.z).toBe(
      LAYER_BAND_OFFSETS[LayerBand.Background] + ROW_DEPTH_EPSILON * 0.1,
    );
  });

  it("draws a background key's line grey in the Key view, and every key in the override colour", () => {
    expect(batchedKeys(frames, context)[2].line?.color).toBe(DEFAULT_COLOR);
    const muted = batchedKeys(frames, { ...context, colorOverride: DEFAULT_COLOR });
    // Every key but the reference one, whose fill is the selection colour.
    expect(muted.slice(0, 3).every((key) => key.fill === DEFAULT_COLOR)).toBe(true);
    expect(muted[3].fill).toBe(keySelectionColor(DEFAULT_COLOR, Theme.Light));
  });
});

const segment = (id: string, points: number[], buffer = false): BatchedSegment => ({
  id,
  points: Float32Array.from(points),
  buffer,
});

describe("curveRuns", () => {
  it("joins segments that meet end to start into one run", () => {
    const runs = curveRuns(
      [segment("s0", [0, 0, 10, 1]), segment("s1", [10, 1, 20, 2]), segment("s2", [30, 0, 40, 1])],
      TrackRender.Spline,
    );
    expect(runs).toEqual([
      { buffer: false, segments: [0, 1] },
      { buffer: false, segments: [2] },
    ]);
  });

  it("draws buffer segments as runs of their own, and leaves them out in the Transition view", () => {
    const row = [
      segment("s0", [0, 0, 10, 1]),
      segment("s1", [10, 1, 20, 1], true),
      segment("s2", [20, 1, 30, 2]),
    ];
    expect(curveRuns(row, TrackRender.Spline).map((run) => run.buffer)).toEqual([
      false,
      true,
      false,
    ]);
    expect(curveRuns(row, TrackRender.Transition)).toEqual([
      { buffer: false, segments: [0] },
      { buffer: false, segments: [2] },
    ]);
  });

  it("skips segments with fewer than two points", () => {
    expect(curveRuns([segment("s0", [5, 5])], TrackRender.Key)).toEqual([]);
  });
});

describe("nearestWithin", () => {
  const positions = [0, 10, 20, 30, 40];

  it("picks the positions within the radius, nearest first, returned in order", () => {
    expect(nearestWithin(positions, 21, 12, 10)).toEqual([1, 2, 3]);
  });

  it("keeps only the nearest up to the cap", () => {
    expect(nearestWithin(positions, 21, 12, 2)).toEqual([2, 3]);
  });

  it("picks nothing when no position is within the radius", () => {
    expect(nearestWithin(positions, 100, 12, 10)).toEqual([]);
  });
});

describe("spansNear", () => {
  it("picks the spans reaching within the radius, nearest first, returned in order", () => {
    const spans = [[0, 10] as const, undefined, [12, 20] as const, [50, 60] as const];
    expect(spansNear(spans, 11, 2, 10)).toEqual([0, 2]);
    expect(spansNear(spans, 11, 2, 1)).toEqual([0]);
    expect(spansNear(spans, 35, 2, 10)).toEqual([]);
  });
});

describe("segmentNear", () => {
  // Two segments meeting at x = 10: a flat one, then one rising steeply.
  const segments = [
    { points: Float32Array.from([0, 0, 10, 0]) },
    { points: Float32Array.from([10, 0, 12, 20]) },
  ];
  const spans: ([number, number] | undefined)[] = [
    [0, 10],
    [10, 12],
  ];

  it("finds the curve within reach of the press, in pixels", () => {
    expect(segmentNear(segments, spans, 5, 3, 1, 1, 4)).toBe(0);
    expect(segmentNear(segments, spans, 5, 5, 1, 1, 4)).toBeUndefined();
  });

  it("measures the distance to the line, not to its points", () => {
    // Over the flat segment in x, but beside the steep one's line in y.
    expect(segmentNear(segments, spans, 9, 10, 1, 1, 4)).toBe(1);
  });

  it("measures at the zoom the pointer sees", () => {
    // Three world units off is 1.5 pixels at two units per pixel, and 6 at half a unit.
    expect(segmentNear(segments, spans, 5, 3, 1, 2, 4)).toBe(0);
    expect(segmentNear(segments, spans, 5, 3, 1, 0.5, 4)).toBeUndefined();
  });

  it("skips a segment that takes no pointer", () => {
    expect(segmentNear(segments, [undefined, [10, 12]], 5, 1, 1, 1, 4)).toBeUndefined();
  });
});
