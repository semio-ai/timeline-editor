import { Theme } from "@semio/ui";
import { formatHex, oklab } from "culori";
import { ViolationSalience } from "../store-types";
import { LayerBand } from "../types";

/** The track area's background, by theme, as the sheet paints it (`TRACK_MAIN_BG`). */
export const TRACK_BACKGROUND: Record<Theme.Light | Theme.Dark, string> = {
  [Theme.Dark]: "#202020",
  [Theme.Light]: "#efefef",
};

/** A Medium band's stripe opacity — the diagonal lines — by layer. */
export const BAND_STRIPE_OPACITY: Record<LayerBand, number> = {
  [LayerBand.Background]: 0.18,
  [LayerBand.ForegroundLocked]: 0.25,
  [LayerBand.ForegroundUnselected]: 0.35,
  [LayerBand.ForegroundSelected]: 0.5,
};

/** A Medium band's fill opacity — the tint between the stripes — by layer. */
export const BAND_FILL_OPACITY: Record<LayerBand, number> = {
  [LayerBand.Background]: 0.06,
  [LayerBand.ForegroundLocked]: 0.08,
  [LayerBand.ForegroundUnselected]: 0.1,
  [LayerBand.ForegroundSelected]: 0.15,
};

/** What each salience multiplies a band's stripe and fill opacity by; Medium is the plain band. */
export const SALIENCE_OPACITY_MULTIPLIER: Record<ViolationSalience, number> = {
  [ViolationSalience.High]: 1.6,
  [ViolationSalience.Medium]: 1,
  [ViolationSalience.Low]: 0.5,
};

/** The most a High band's opacity reaches. */
export const MAX_HIGH_OPACITY = 0.9;

/** How far a High band's colour stands from the background in OKLab lightness, at least. */
export const MIN_HIGH_LIGHTNESS_GAP = 0.25;

/** A band's opacity at `salience`: scaled, and capped for High. */
export function salientOpacity(opacity: number, salience: ViolationSalience): number {
  const scaled = opacity * SALIENCE_OPACITY_MULTIPLIER[salience];
  return salience === ViolationSalience.High ? Math.min(scaled, MAX_HIGH_OPACITY) : scaled;
}

/**
 * A band's colour at `salience`. A High band whose track colour is too close
 * to the background in OKLab lightness moves away from it until the two
 * differ by `MIN_HIGH_LIGHTNESS_GAP` — lighter on the dark theme, darker on
 * the light one — keeping its hue and chroma (its `a` and `b`), so the band
 * still reads as its track. Every other band keeps its colour.
 */
export function salientColor(
  color: string,
  salience: ViolationSalience,
  theme: Theme.Light | Theme.Dark,
): string {
  if (salience !== ViolationSalience.High) return color;
  const band = oklab(color);
  const background = oklab(TRACK_BACKGROUND[theme]);
  if (!band || !background) return color;
  if (Math.abs(band.l - background.l) >= MIN_HIGH_LIGHTNESS_GAP) return color;
  // A saturated colour moved in lightness can leave the sRGB gamut, and the
  // clamp back into it undoes part of the move, so the lightness steps on until
  // the colour as drawn stands far enough from the background.
  const direction = theme === Theme.Dark ? 1 : -1;
  let candidate = color;
  for (let step = 0; step <= 20; step++) {
    const l = Math.min(
      1,
      Math.max(0, background.l + direction * (MIN_HIGH_LIGHTNESS_GAP + step * 0.01)),
    );
    candidate = formatHex({ ...band, l });
    if (Math.abs(oklabLightness(candidate) - background.l) >= MIN_HIGH_LIGHTNESS_GAP) break;
  }
  return candidate;
}

/** OKLab lightness of a colour; for tests and the salience story. */
export function oklabLightness(color: string): number {
  return oklab(color)?.l ?? 0;
}
