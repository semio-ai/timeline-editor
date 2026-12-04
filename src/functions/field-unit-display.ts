import { unitDisplay, type UnitDisplay } from "@semio/utils";

/** Widest declared range, in metres, shown in millimetres: two decimals of a metre cannot express a range this small. */
export const MILLIMETRE_DISPLAY_MAX_SPAN_M = 0.2;

/**
 * How far over the widest span a range may compute and still count as within
 * it: subtracting limits leaves rounding error (1.1 − 0.9 is
 * 0.20000000000000007), which must not decide the unit. A nanometre is far
 * below any span a person sets.
 */
const SPAN_TOLERANCE_M = 1e-9;

/**
 * How a number field shows a value with these units and declared limits: as
 * `unitDisplay` does, except that a number in metres whose finite range spans at
 * most {@link MILLIMETRE_DISPLAY_MAX_SPAN_M} is shown and edited in millimetres.
 * The field rounds what a drag or the wheel produces to two decimals of the unit
 * it shows, so a range of a few hundredths of a metre needs a smaller unit to be
 * reachable. Display only: the stored value stays in metres.
 */
export function fieldUnitDisplay(
  units: string | undefined,
  min: number | undefined,
  max: number | undefined,
): UnitDisplay {
  const display = unitDisplay(units);
  if (
    display.code !== "m" ||
    min === undefined ||
    max === undefined ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    max - min > MILLIMETRE_DISPLAY_MAX_SPAN_M + SPAN_TOLERANCE_M
  ) {
    return display;
  }
  return {
    ...display,
    label: "mm",
    toDisplay: (stored) => stored * 1000,
    fromDisplay: (shown) => shown / 1000,
  };
}
