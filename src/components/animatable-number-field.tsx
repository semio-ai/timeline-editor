import { SliderNumberField, Size } from "@semio/ui";
import { type AnimatableNumber } from "@semio/data";
import { fieldUnitDisplay } from "../functions/field-unit-display";

export interface AnimatableNumberFieldProps {
  animatable: AnimatableNumber;
  /** The STORED value: radians, a fraction for a percentage. */
  value: number;
  /** Called with the STORED value for what the person entered. */
  onChange: (stored: number) => void;
  color?: string;
  disabled?: boolean;
  label?: string;
  wrapperClassName?: string;
  className?: string;
}

/**
 * A numeric animatable's value as an editable field, in the units a person reads.
 *
 * The one place a field converts between stored and displayed values (see
 * `fieldUnitDisplay`): it shows radians in degrees, a percentage's fraction as
 * 0–100 and a small range in metres in millimetres, converts the animatable's
 * limits the same way, and hands `onChange` the stored value back. Every surface
 * editing a numeric animatable's value directly renders this rather than wiring
 * the conversion itself, so none of them can show one unit and store another.
 */
/** The decimals the field shows a value to (`SliderNumberField`'s display). */
const SHOWN_DECIMALS = 2;

/**
 * `value`, unless it shows as zero, which is then zero: a value a hair below
 * zero (a drag's float residue, or -0) would otherwise read "-0.00".
 */
export function withoutNegativeZero(value: number): number {
  return Number(value.toFixed(SHOWN_DECIMALS)) === 0 ? 0 : value;
}

export function AnimatableNumberField({
  animatable,
  value,
  onChange,
  color,
  disabled,
  label,
  wrapperClassName,
  className,
}: AnimatableNumberFieldProps) {
  const constraints = animatable.constraints;
  const display = fieldUnitDisplay(
    animatable.pub?.units,
    typeof constraints?.min === "number" ? constraints.min : undefined,
    typeof constraints?.max === "number" ? constraints.max : undefined,
  );
  const min = typeof constraints?.min === "number" ? display.toDisplay(constraints.min) : undefined;
  const max = typeof constraints?.max === "number" ? display.toDisplay(constraints.max) : undefined;
  const hasFiniteBounds =
    min !== undefined && max !== undefined && min !== -Infinity && max !== Infinity;

  return (
    <SliderNumberField
      size={Size.Sm}
      strictText={false}
      strictSlider={hasFiniteBounds}
      disabled={disabled}
      value={withoutNegativeZero(display.toDisplay(value))}
      min={min}
      max={max}
      relativeDragRange={hasFiniteBounds ? undefined : display.relativeDragRange}
      color={color}
      onChange={(shown) => onChange(display.fromDisplay(shown))}
      units={display.label}
      label={label}
      wrapperClassName={wrapperClassName}
      className={className}
    />
  );
}
