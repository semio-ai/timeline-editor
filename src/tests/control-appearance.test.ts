import { describe, expect, it } from "vitest";
import type { AnimatableValue } from "@semio/data";
import {
  controlColor,
  controlName,
  withControlOverride,
  type ControlAppearanceSource,
} from "../functions/control-appearance";

const animatable = { id: "joint", name: "Joint", pub: { color: "#111111" } } as AnimatableValue;

function source(overrides?: ControlAppearanceSource["controlOverrides"]): ControlAppearanceSource {
  return { animatables: { joint: animatable }, controlOverrides: overrides };
}

describe("controlColor", () => {
  it("takes an override ahead of the track's colour and the model's", () => {
    const track = { settings: { color: "#222222" } };
    expect(controlColor(source({ joint: { color: "#333333" } }), "joint", track)).toBe("#333333");
  });

  it("takes the track's colour ahead of the model's when nothing overrides it", () => {
    expect(controlColor(source(), "joint", { settings: { color: "#222222" } })).toBe("#222222");
    expect(
      controlColor(source({ joint: { name: "Only a name" } }), "joint", {
        settings: { color: "#222222" },
      }),
    ).toBe("#222222");
  });

  it("falls back to the model's colour, then to nothing", () => {
    expect(controlColor(source(), "joint")).toBe("#111111");
    expect(controlColor(source(), "missing")).toBeUndefined();
    expect(controlColor(source(), undefined)).toBeUndefined();
  });
});

describe("controlName", () => {
  it("takes an override ahead of the model's name", () => {
    expect(controlName(source({ joint: { name: "Elbow" } }), "joint")).toBe("Elbow");
    expect(controlName(source(), "joint")).toBe("Joint");
    expect(controlName(source(), "missing")).toBeUndefined();
  });
});

describe("withControlOverride", () => {
  it("merges fields and drops a control once every field is cleared", () => {
    const named = withControlOverride(undefined, "joint", { name: "Elbow" });
    const both = withControlOverride(named, "joint", { color: "#333333" });
    expect(both).toEqual({ joint: { name: "Elbow", color: "#333333" } });
    const colourOnly = withControlOverride(both, "joint", { name: undefined });
    expect(colourOnly).toEqual({ joint: { color: "#333333" } });
    expect(withControlOverride(colourOnly, "joint", { color: "" })).toEqual({});
    // The input is never changed in place.
    expect(both).toEqual({ joint: { name: "Elbow", color: "#333333" } });
  });
});
