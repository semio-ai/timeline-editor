// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { Icon, IconProvider } from "@semio/ui";
import { afterEach, describe, expect, it } from "vitest";
import { animationIconRegistry } from "../icons/registry";
import { keysAtStamp } from "../hooks/use-key-control-state";
import type { ComputedRowData, InstancedFrameInfo, SourceRow } from "../types";

afterEach(cleanup);

const entry = (trackId: string) =>
  ({ trackId, namespaceId: "ns", instanceId: "i" }) as SourceRow["data"][number];
const point = (trackId: string, mapped?: boolean) =>
  ({
    ...entry(trackId),
    id: `${trackId}-${String(mapped)}`,
    value: 0,
    mapped,
  }) as InstancedFrameInfo["points"][number];
const frame = (stamp: number, points: InstancedFrameInfo["points"]) =>
  ({ id: String(stamp), stamp, points, transitions: [] }) as unknown as InstancedFrameInfo;
const computed = (frames: InstancedFrameInfo[]) =>
  ({ virtualFrames: frames }) as unknown as ComputedRowData;

const rowAB = [entry("a"), entry("b")];

describe("follower glyph state", () => {
  it("is the circle, full, when every key at the stamp follows", () => {
    const s = keysAtStamp(computed([frame(10, [point("a", true), point("b", true)])]), 10, rowAB);
    expect(s).toMatchObject({ follows: true, keyState: "full" });
  });

  it("is the circle, partial, when some tracks follow and the rest hold no key", () => {
    const s = keysAtStamp(computed([frame(10, [point("a", true)])]), 10, rowAB);
    expect(s).toMatchObject({ follows: true, keyState: "partial" });
  });

  it("is the hexagon, full, when one key at the stamp leads", () => {
    const s = keysAtStamp(computed([frame(10, [point("a", true), point("b")])]), 10, rowAB);
    expect(s).toMatchObject({ follows: false, keyState: "full" });
  });

  it("is the circle between keys only when the keys on both sides follow", () => {
    const followers = frame(0, [point("a", true), point("b", true)]);
    const later = frame(20, [point("a", true), point("b", true)]);
    expect(keysAtStamp(computed([followers, later]), 10, rowAB).follows).toBe(true);
    const leaders = frame(20, [point("a"), point("b")]);
    expect(keysAtStamp(computed([followers, leaders]), 10, rowAB).follows).toBe(false);
  });

  it("judges before the first or after the last key by the one neighbour", () => {
    const only = frame(10, [point("a", true), point("b", true)]);
    expect(keysAtStamp(computed([only]), 0, rowAB).follows).toBe(true);
    expect(keysAtStamp(computed([only]), 30, rowAB).follows).toBe(true);
  });

  it("is the hexagon on a row with no keys", () => {
    expect(keysAtStamp(computed([]), 10, rowAB).follows).toBe(false);
  });
});

describe("circle key glyph", () => {
  const glyph = (props: Record<string, unknown>) =>
    render(
      <IconProvider registry={animationIconRegistry}>
        <Icon name="key" size="none" shape="circle" {...props} />
      </IconProvider>,
    ).container.querySelector("svg")!;

  it("draws circles, not the hexagon", () => {
    const svg = glyph({});
    // Fill, dashed rim and solid rim, plus the centre dot every shape carries.
    expect(svg.querySelectorAll("circle").length).toBe(4);
  });

  it("shows the centre dot only when asked for it", () => {
    const dot = (center?: "plus" | "minus" | "dot") =>
      [...glyph({ center }).querySelectorAll("circle")].at(-1)?.getAttribute("fill-opacity");
    expect(dot("dot")).toBe("1");
    expect(dot("minus")).toBe("0");
    expect(dot(undefined)).toBe("0");
  });

  it("fills half for a partial key", () => {
    expect(glyph({ fillOpacity: 0.5 }).querySelector("circle")?.getAttribute("fill-opacity")).toBe(
      "0.5",
    );
  });

  it("shows the dashed rim, not the solid one, when dashed", () => {
    const [, dashedRim, solidRim] = glyph({ dashed: true }).querySelectorAll("circle");
    expect(dashedRim.getAttribute("stroke-opacity")).toBe("1");
    expect(solidRim.getAttribute("stroke-opacity")).toBe("0");
  });
});

describe("a playhead snapped to a frame", () => {
  // `closestFrame` snaps frame 30 at 30 fps to 30 × (1000 / 30), which is
  // 1000.0000000000001 ms, while a key written at that frame sits at 1000.
  const snapped = 30 * (1000 / 30);

  it("finds the key at that frame", () => {
    expect(snapped).not.toBe(1000);
    const s = keysAtStamp(computed([frame(1000, [point("a"), point("b")])]), snapped, rowAB);
    expect(s.keyState).toBe("full");
    expect(s.currentFrame?.stamp).toBe(1000);
  });

  it("judges the neighbours apart from that frame", () => {
    const s = keysAtStamp(
      computed([
        frame(0, [point("a"), point("b")]),
        frame(1000, [point("a", true), point("b", true)]),
      ]),
      snapped,
      rowAB,
    );
    expect(s.follows).toBe(true);
  });
});
