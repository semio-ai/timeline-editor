// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { AnimatableNumber } from "@semio/data";
import {
  AnimatableNumberField,
  withoutNegativeZero,
} from "../../components/animatable-number-field";

afterEach(cleanup);

const yaw = {
  id: "yaw",
  name: "Yaw",
  type: "number",
  default: 0,
  constraints: {},
} as unknown as AnimatableNumber;

describe("a control's number", () => {
  it("reads zero for a value a hair below zero, and keeps every other value", () => {
    expect(Object.is(withoutNegativeZero(-0), 0)).toBe(true);
    expect(Object.is(withoutNegativeZero(-0.004), 0)).toBe(true);
    expect(withoutNegativeZero(-0.005)).toBe(-0.005);
    expect(withoutNegativeZero(0.25)).toBe(0.25);
  });

  it("shows 0.00, not -0.00, after a drag leaves a float residue", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    render(
      <AnimatableNumberField animatable={yaw} value={-1e-12} onChange={() => {}} color="#f00" />,
    );
    expect(screen.getByDisplayValue("0.00")).toBeDefined();
    expect(screen.queryByDisplayValue("-0.00")).toBeNull();
    vi.unstubAllGlobals();
  });
});
