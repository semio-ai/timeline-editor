import { describe, expect, it } from "vitest";
import { markerKey, renderMarkersByKey, selectionFramesById } from "../functions/row-key-index";
import type { RenderMarker, SelectionFrame } from "../types";

const frame = (id: string, stamp: number): SelectionFrame => ({ id, stamp, points: [] });
const marker = (id: string, value: number, trackKey = "ns/track/instance"): RenderMarker =>
  ({ id, trackId: "track", trackKey, stamp: 0, value }) as RenderMarker;

describe("selectionFramesById", () => {
  it("finds each frame by its id, the first where two share one", () => {
    const frames = [frame("a", 0), frame("b", 10), frame("a", 20)];
    const index = selectionFramesById(frames);
    expect(index.get("b")).toBe(frames[1]);
    expect(index.get("a")).toBe(frames[0]);
    expect(index.get("missing")).toBeUndefined();
  });

  it("builds one index per list, shared by every lookup into it", () => {
    const frames = [frame("a", 0)];
    expect(selectionFramesById(frames)).toBe(selectionFramesById(frames));
    expect(selectionFramesById([frame("a", 0)])).not.toBe(selectionFramesById(frames));
  });

  it("answers an empty index for a row without frames", () => {
    expect(selectionFramesById(undefined).size).toBe(0);
  });
});

describe("renderMarkersByKey", () => {
  it("finds each marker by its track key and id, the last where two share them", () => {
    const markers = [
      marker("k1", 1),
      marker("k2", 2),
      marker("k1", 3),
      marker("k1", 4, "ns/other/i"),
    ];
    const index = renderMarkersByKey(markers);
    expect(index.get(markerKey("ns/track/instance", "k1"))?.value).toBe(3);
    expect(index.get(markerKey("ns/track/instance", "k2"))).toBe(markers[1]);
    expect(index.get(markerKey("ns/other/i", "k1"))).toBe(markers[3]);
  });

  it("builds one index per list, shared by every lookup into it", () => {
    const markers = [marker("k1", 1)];
    expect(renderMarkersByKey(markers)).toBe(renderMarkersByKey(markers));
    expect(renderMarkersByKey(undefined).size).toBe(0);
  });
});
