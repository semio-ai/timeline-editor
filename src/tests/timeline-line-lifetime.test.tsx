// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type ComponentProps, type ReactElement } from "react";
import { Vector2, Vector3 } from "three";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import {
  TimelineLine,
  TimelineLineRender,
  useLineResources,
} from "../components/_internal/timeline-line";

const { invalidate } = vi.hoisted(() => ({ invalidate: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: unknown) => unknown) =>
    selector({
      size: { width: 800, height: 400 },
      invalidate,
    }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  invalidate.mockClear();
});

describe("timeline line resource lifetimes", () => {
  it("replaces and frees edited geometry without disposing the line material", () => {
    const disposeGeometry = vi.spyOn(LineGeometry.prototype, "dispose");
    const disposeMaterial = vi.spyOn(LineMaterial.prototype, "dispose");
    const { result, rerender, unmount } = renderHook(({ points }) => useLineResources(points), {
      initialProps: {
        points: [
          [0, 0, 0],
          [1, 1, 0],
        ] as [number, number, number][],
      },
    });
    const { line, geometry, material } = result.current;
    for (let edit = 1; edit <= 20; edit++) {
      rerender({
        points: [
          [0, 0, 0],
          [1, edit + 1, 0],
        ],
      });
      expect(result.current.line).toBe(line);
      expect(result.current.material).toBe(material);
      expect(line.geometry).toBe(result.current.geometry);
      expect(line.geometry.getAttribute("instanceEnd").getY(0)).toBe(edit + 1);
      expect(line.geometry.getAttribute("instanceDistanceEnd").getX(0)).toBeCloseTo(
        Math.hypot(1, edit + 1),
      );
    }
    expect(result.current.geometry).not.toBe(geometry);
    expect(disposeGeometry).toHaveBeenCalledTimes(20);
    expect(disposeMaterial).not.toHaveBeenCalled();
    console.info(
      "20 geometry edits: 20 old geometries disposed, 0 materials disposed, 1 stable line/material",
    );
    unmount();
    expect(disposeGeometry).toHaveBeenCalledTimes(21);
    expect(disposeMaterial).toHaveBeenCalledExactlyOnceWith();
  });

  it("accepts the timeline's 2D and 3D point forms", () => {
    const { result } = renderHook(() =>
      useLineResources([new Vector2(1, 2), new Vector3(3, 4, 5), [6, 7], [8, 9, 10]]),
    );
    const start = result.current.geometry.getAttribute("instanceStart");
    const end = result.current.geometry.getAttribute("instanceEnd");
    expect([start.getX(0), start.getY(0), start.getZ(0)]).toEqual([1, 2, 0]);
    expect([end.getX(0), end.getY(0), end.getZ(0)]).toEqual([3, 4, 5]);
    expect([end.getX(1), end.getY(1), end.getZ(1)]).toEqual([6, 7, 0]);
    expect([end.getX(2), end.getY(2), end.getZ(2)]).toEqual([8, 9, 10]);
  });

  it("forwards line styles and interaction props and invalidates changed geometry in demand mode", () => {
    const onClick = vi.fn();
    const props: ComponentProps<typeof TimelineLine> = {
      points: [
        [0, 0],
        [1, 1],
      ],
      color: "#123456",
      lineWidth: 3,
      dashed: false,
      opacity: 0.5,
      transparent: true,
      depthWrite: false,
      onClick,
    };
    // Exercise the primitive's production render function without a WebGL root.
    const { result, rerender } = renderHook(
      (next: ComponentProps<typeof TimelineLine>) => TimelineLineRender(next, null),
      { initialProps: props },
    );
    const primitive = result.current;
    const materialProps = (primitive.props.children as ReactElement<Record<string, unknown>>).props;
    const material = materialProps.object as LineMaterial;
    expect(materialProps).toMatchObject({
      color: "#123456",
      linewidth: 3,
      dashed: false,
      opacity: 0.5,
      transparent: true,
      depthWrite: false,
      resolution: [800, 400],
    });
    expect(primitive.props.onClick).toBe(onClick);
    expect(material.defines.USE_DASH).toBeUndefined();
    expect(invalidate).toHaveBeenCalledTimes(1);
    const version = material.version;
    rerender({ ...props, linewidth: 5, dashed: true });
    expect(
      (result.current.props.children as ReactElement<Record<string, unknown>>).props.linewidth,
    ).toBe(5);
    expect(material.defines.USE_DASH).toBe("");
    expect(material.version).toBeGreaterThan(version);
    expect(invalidate).toHaveBeenCalledTimes(1);
    rerender({
      ...props,
      points: [
        [0, 0],
        [2, 3],
      ],
    });
    expect(material.defines.USE_DASH).toBeUndefined();
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(
      (result.current.props.children as ReactElement<Record<string, unknown>>).props.object,
    ).toBe(material);
  });
});
