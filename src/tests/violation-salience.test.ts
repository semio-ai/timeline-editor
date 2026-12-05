import { describe, expect, it } from "vitest";
import { Theme } from "@semio/ui";
import {
  MAX_HIGH_OPACITY,
  MIN_HIGH_LIGHTNESS_GAP,
  TRACK_BACKGROUND,
  oklabLightness,
  salientColor,
  salientOpacity,
} from "../functions/violation-salience";
import { ViolationSalience } from "../store-types";

/** Twelve hues around the wheel at a mid lightness, as tracks take them. */
const HUES = Array.from({ length: 12 }, (_, i) => `hsl(${(i * 30).toString()} 70% 50%)`);

describe("salience's opacities", () => {
  it("halves Low, keeps Medium, and multiplies High by 1.6 up to 0.9", () => {
    expect(salientOpacity(0.5, ViolationSalience.Low)).toBe(0.25);
    expect(salientOpacity(0.5, ViolationSalience.Medium)).toBe(0.5);
    expect(salientOpacity(0.1, ViolationSalience.High)).toBeCloseTo(0.16, 10);
    expect(salientOpacity(0.5, ViolationSalience.High)).toBeCloseTo(0.8, 10);
    expect(salientOpacity(0.6, ViolationSalience.High)).toBe(MAX_HIGH_OPACITY);
  });
});

describe("a High band's colour", () => {
  it("stands at least 0.25 from the background in lightness, for every hue on both themes", () => {
    for (const theme of [Theme.Dark, Theme.Light] as const) {
      const background = oklabLightness(TRACK_BACKGROUND[theme]);
      for (const hue of [...HUES, "#202020", "#efefef", "#808080"]) {
        const gap = Math.abs(
          oklabLightness(salientColor(hue, ViolationSalience.High, theme)) - background,
        );
        expect(gap, `${hue} on ${theme}`).toBeGreaterThanOrEqual(MIN_HIGH_LIGHTNESS_GAP);
      }
    }
  });

  it("moves lighter on the dark theme and darker on the light one, only when it must", () => {
    const grey = "#303030";
    expect(oklabLightness(salientColor(grey, ViolationSalience.High, Theme.Dark))).toBeGreaterThan(
      oklabLightness(grey),
    );
    const pale = "#e0e0e0";
    expect(oklabLightness(salientColor(pale, ViolationSalience.High, Theme.Light))).toBeLessThan(
      oklabLightness(pale),
    );
    // Far enough from the background already: unchanged.
    expect(salientColor("#ffffff", ViolationSalience.High, Theme.Dark)).toBe("#ffffff");
  });

  it("keeps a Medium or Low band's colour as it is", () => {
    expect(salientColor("#303030", ViolationSalience.Medium, Theme.Dark)).toBe("#303030");
    expect(salientColor("#303030", ViolationSalience.Low, Theme.Dark)).toBe("#303030");
  });
});
