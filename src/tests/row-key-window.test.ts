import { describe, expect, it } from "vitest";
import {
  KEY_PICK_SPACING_PX,
  LEAVE_DENSE,
  ROW_KEYS_ALWAYS_DRAWN,
  framesInWindow,
  isSorted,
  lowerBound,
  nextRowKeyWindow,
  segmentsInWindow,
  upperBound,
  type RowView,
} from "../functions/row-key-window";

/** `count` keys `spacing` world units apart, from 0. */
const keys = (count: number, spacing = 20): Float64Array =>
  Float64Array.from({ length: count }, (_, index) => index * spacing);

/** A view `widthPx` pixels wide over world `left`..`right`. */
const view = (left: number, right: number, widthPx = 1000): RowView => ({
  left,
  right,
  worldPerPixel: (right - left) / widthPx,
});

describe("nextRowKeyWindow", () => {
  it("draws a short row's keys one by one however crowded the view", () => {
    const short = keys(ROW_KEYS_ALWAYS_DRAWN, 1);
    expect(nextRowKeyWindow(undefined, short, view(0, 10_000, 100))).toEqual({
      dense: false,
      from: 0,
      to: ROW_KEYS_ALWAYS_DRAWN,
    });
  });

  it("draws a long row as one batch when more keys are in view than fit apart", () => {
    // A 6 s clip keyed every 20 ms, all of it in a 1000 px view: 300 keys need 7200 px.
    expect(nextRowKeyWindow(undefined, keys(300), view(0, 6000))).toEqual({
      dense: true,
      from: 0,
      to: 300,
    });
  });

  it("draws the keys in view and half as many again on each side once they can be told apart", () => {
    // 600 world units across 1000 px: keys 100..130 in view, 31 × 24 px = 744 px.
    expect(nextRowKeyWindow(undefined, keys(300), view(2000, 2600))).toEqual({
      dense: false,
      from: 100 - 16,
      to: 131 + 16,
    });
  });

  it("keeps the window's length at the ends of the row", () => {
    expect(nextRowKeyWindow(undefined, keys(300), view(0, 600))).toEqual({
      dense: false,
      from: 0,
      to: 63,
    });
    expect(nextRowKeyWindow(undefined, keys(300), view(5380, 5980))).toEqual({
      dense: false,
      from: 300 - 63,
      to: 300,
    });
  });

  it("is dense once the keys in view need more than the view's width, and not at exactly it", () => {
    const row = keys(300, 1);
    const widthPx = 41 * KEY_PICK_SPACING_PX;
    // 41 keys in view (0..40) need exactly the width.
    expect(nextRowKeyWindow(undefined, row, view(0, 40, widthPx)).dense).toBe(false);
    expect(nextRowKeyWindow(undefined, row, view(0, 41, widthPx)).dense).toBe(true);
  });

  it("leaves a dense row dense until its keys in view sit 30 px apart", () => {
    expect(KEY_PICK_SPACING_PX / LEAVE_DENSE).toBe(30);
    const row = keys(300, 1);
    const dense = { dense: true, from: 0, to: 300 };
    // 34 keys across 1000 px sit 29.4 px apart: still dense, though not dense to enter.
    expect(nextRowKeyWindow(dense, row, view(0, 33))).toBe(dense);
    expect(nextRowKeyWindow(undefined, row, view(0, 33)).dense).toBe(false);
    // 25 keys across 750 px sit exactly 30 px apart: it leaves.
    expect(nextRowKeyWindow(dense, row, view(0, 24, 750)).dense).toBe(false);
    // 26 keys across the same 750 px: it stays.
    expect(nextRowKeyWindow(dense, row, view(0, 25, 750)).dense).toBe(true);
  });

  it("keeps a window while the keys in view stay inside it, panning either way", () => {
    const row = keys(300);
    const first = nextRowKeyWindow(undefined, row, view(2000, 2600));
    // Ten keys right, then ten left of where it started: still inside the overscan.
    expect(nextRowKeyWindow(first, row, view(2200, 2800))).toBe(first);
    expect(nextRowKeyWindow(first, row, view(1800, 2400))).toBe(first);
    // Forty keys right: out of it, and the window moves at the same length.
    expect(nextRowKeyWindow(first, row, view(2800, 3400))).toEqual({
      dense: false,
      from: 140 - 16,
      to: 171 + 16,
    });
    // Forty keys left: out of it the other way.
    expect(nextRowKeyWindow(first, row, view(1200, 1800))).toEqual({
      dense: false,
      from: 60 - 16,
      to: 91 + 16,
    });
  });

  it("moves a window whose length no longer fits the keys in view", () => {
    const row = keys(300);
    const wide = nextRowKeyWindow(undefined, row, view(2000, 2600));
    // Zoomed in on keys 110..120: eleven in view, six either side.
    const zoomed = nextRowKeyWindow(wide, row, view(2200, 2400));
    expect(zoomed).toEqual({ dense: false, from: 110 - 6, to: 121 + 6 });
  });

  it("draws a key either side of a view that falls between two keys", () => {
    expect(nextRowKeyWindow(undefined, keys(300), view(2002, 2018))).toEqual({
      dense: false,
      from: 100,
      to: 102,
    });
  });

  it("does not keep a window that reaches past the row's keys", () => {
    const stale = { dense: false, from: 0, to: 400 };
    expect(nextRowKeyWindow(stale, keys(300), view(0, 600))).not.toBe(stale);
    // Twenty keys deleted from a row whose window ended at its last key: the
    // window is the right length and covers the keys in view, but reaches past
    // the row's new end.
    const atEnd = { dense: false, from: 240, to: 300 };
    expect(nextRowKeyWindow(atEnd, keys(280), view(5000, 5600))).toEqual({
      dense: false,
      from: 220,
      to: 280,
    });
  });

  it("answers the previous window itself when nothing changes", () => {
    const row = keys(300);
    const dense = nextRowKeyWindow(undefined, row, view(0, 6000));
    expect(nextRowKeyWindow(dense, row, view(0, 6000))).toBe(dense);
    const short = nextRowKeyWindow(undefined, keys(10), view(0, 6000));
    expect(nextRowKeyWindow(short, keys(10), view(-50, 50))).toBe(short);
  });

  it("draws a long row as one batch while the view has no size, or is turned inside out", () => {
    const row = keys(300, 1);
    expect(nextRowKeyWindow(undefined, row, { left: 0, right: 0, worldPerPixel: 1 })).toEqual({
      dense: true,
      from: 0,
      to: 300,
    });
    expect(nextRowKeyWindow(undefined, row, { left: 0, right: 10, worldPerPixel: 0 }).dense).toBe(
      true,
    );
    // Right of left: without the size check this view would read as fewer than no keys.
    expect(
      nextRowKeyWindow(undefined, row, { left: 100, right: 0, worldPerPixel: 0.1 }).dense,
    ).toBe(true);
  });
});

describe("the row's search helpers", () => {
  const row = [0, 10, 10, 20, 30];

  it("finds the first key at or after a position, and the first after it", () => {
    expect(lowerBound(row, 10)).toBe(1);
    expect(upperBound(row, 10)).toBe(3);
    expect(lowerBound(row, -5)).toBe(0);
    expect(upperBound(row, 30)).toBe(5);
    expect(lowerBound(row, 31)).toBe(5);
  });

  it("tells keys in stamp order from keys out of it", () => {
    expect(isSorted(row)).toBe(true);
    expect(isSorted([0, 20, 10])).toBe(false);
    expect(isSorted([0, Number.NaN, 10])).toBe(false);
    expect(isSorted([])).toBe(true);
  });
});

describe("what a window draws", () => {
  const frames = ["k0", "k1", "k2", "k3", "k4", "k5"].map((id) => ({ id }));
  const ids = (shown: { id: string }[]) => shown.map((frame) => frame.id);
  const positions = [0, 10, 20, 30, 40, 50];
  // Segment i joins key i to key i + 1.
  const segments = ["s0", "s1", "s2", "s3", "s4"];
  const spans = segments.map((_, index) => [index * 10, index * 10 + 10] as const);

  it("draws no keys or segments of its own for a dense row", () => {
    const dense = { dense: true, from: 0, to: 6 };
    expect(framesInWindow(frames, dense)).toEqual([]);
    expect(segmentsInWindow(segments, spans, positions, dense)).toEqual([]);
  });

  it("draws the whole row, as the same lists, when the window covers every key", () => {
    const all = { dense: false, from: 0, to: 6 };
    expect(framesInWindow(frames, all)).toBe(frames);
    expect(segmentsInWindow(segments, spans, positions, all)).toBe(segments);
  });

  it("draws the window's keys, and the segments reaching them", () => {
    const window = { dense: false, from: 2, to: 4 };
    expect(ids(framesInWindow(frames, window))).toEqual(["k2", "k3"]);
    // Keys 2 and 3 sit at 20 and 30: s1 ends at 20, s2 joins them, s3 starts at 30.
    expect(segmentsInWindow(segments, spans, positions, window)).toEqual(["s1", "s2", "s3"]);
  });

  it("keeps a dragged key drawn wherever it has moved, in stamp order", () => {
    const window = { dense: false, from: 2, to: 4 };
    expect(ids(framesInWindow(frames, window, "k5"))).toEqual(["k2", "k3", "k5"]);
    expect(ids(framesInWindow(frames, window, "k0"))).toEqual(["k0", "k2", "k3"]);
    expect(ids(framesInWindow(frames, window, "k3"))).toEqual(["k2", "k3"]);
    expect(ids(framesInWindow(frames, window, "gone"))).toEqual(["k2", "k3"]);
  });

  it("draws a segment whose stretch of the row is unknown", () => {
    const window = { dense: false, from: 4, to: 6 };
    const unknown = [...spans.slice(0, 4), undefined];
    expect(segmentsInWindow(segments, [undefined, ...spans.slice(1)], positions, window)).toEqual([
      "s0",
      "s3",
      "s4",
    ]);
    expect(segmentsInWindow(segments, unknown, positions, window)).toEqual(["s3", "s4"]);
  });

  it("draws every segment for keys out of stamp order, which have no window", () => {
    expect(segmentsInWindow(segments, spans, undefined, { dense: false, from: 0, to: 6 })).toBe(
      segments,
    );
  });

  it("draws no segments for a window past the row's keys", () => {
    expect(segmentsInWindow(segments, spans, positions, { dense: false, from: 8, to: 10 })).toEqual(
      [],
    );
  });
});
