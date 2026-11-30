// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { Icon, IconProvider } from "@semio/ui";
import { afterEach, describe, expect, it } from "vitest";
import { animationIconRegistry } from "../icons/registry";
import { keysAtStamp } from "../hooks/use-key-control-state";
import type { ComputedRowData, InstancedFrameInfo, SourceRow } from "../types";
import type { HostCurve } from "../host-curves";

afterEach(cleanup);

const entry = (trackId: string) =>
  ({ trackId, namespaceId: "ns", instanceId: "i" }) as SourceRow["data"][number];
const point = (trackId: string) =>
  ({
    ...entry(trackId),
    id: trackId,
    value: 0,
  }) as InstancedFrameInfo["points"][number];
const frame = (stamp: number, points: InstancedFrameInfo["points"]) =>
  ({ id: String(stamp), stamp, points, transitions: [] }) as unknown as InstancedFrameInfo;
const computed = (frames: InstancedFrameInfo[]) =>
  ({ virtualFrames: frames }) as unknown as ComputedRowData;

const rowAB = [entry("a"), entry("b")];

describe("follower glyph state", () => {
  it("follows where the host says the row does, and nowhere else", () => {
    const host: HostCurve = { follows: [[0, 20]] };
    expect(keysAtStamp(computed([]), 10, rowAB, host).follows).toBe(true);
    expect(keysAtStamp(computed([]), 20, rowAB, host).follows).toBe(true);
    expect(keysAtStamp(computed([]), 30, rowAB, host).follows).toBe(false);
  });

  it("never follows on a row the host says nothing of, whatever its keys", () => {
    expect(keysAtStamp(computed([frame(10, [point("a"), point("b")])]), 10, rowAB).follows).toBe(
      false,
    );
  });

  it("is the full circle at a host's follower key, which the row does not hold", () => {
    const host: HostCurve = { follows: [[10, 10]], followerKeys: [[10, 0.5]] };
    const s = keysAtStamp(computed([]), 10, rowAB, host);
    expect(s).toMatchObject({ follows: true, followerKey: true, keyState: "full" });
    expect(s.targetPoints).toHaveLength(0);
  });

  it("is the outlined circle between follower keys", () => {
    const host: HostCurve = {
      follows: [[0, 20]],
      followerKeys: [
        [0, 0],
        [20, 0],
      ],
    };
    expect(keysAtStamp(computed([]), 10, rowAB, host)).toMatchObject({
      follows: true,
      followerKey: false,
      keyState: "none",
    });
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

  it("finds a host's follower key at that frame", () => {
    const host: HostCurve = { follows: [[1000, 1000]], followerKeys: [[1000, 0]] };
    expect(keysAtStamp(computed([]), snapped, rowAB, host)).toMatchObject({
      follows: true,
      followerKey: true,
      keyState: "full",
    });
  });
});
