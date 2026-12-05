import type { AnimatableValue, DeprecatedComplexAnimatableValue, RawValue } from "@semio/data";
import type { Track } from "../types";

/**
 * How a host shows one control in place of what its model says: the colour
 * and name a person chose, stored by the host rather than in the model or an
 * animation. A track and its control are one thing to a person, so this is
 * also the colour and name of every track of that control.
 *
 * Keyed by animatable id because that is what identifies a control today.
 * When animatables give way to profile entries, this becomes an override of a
 * profile entry's label and colour, keyed by the entry's id.
 */
export interface ControlOverride {
  color?: string;
  name?: string;
}

export type ControlOverrides = Record<string, ControlOverride>;

type AnimatableLike = AnimatableValue | DeprecatedComplexAnimatableValue;

/** What the appearance of a control is resolved from. */
export interface ControlAppearanceSource {
  animatables: Record<string, AnimatableLike | undefined>;
  controlOverrides?: ControlOverrides;
}

/**
 * The colour a control shows, or `undefined` for the caller's default. A
 * person's override comes first, then a colour the track's animation brings,
 * then the model's own.
 */
export function controlColor(
  source: ControlAppearanceSource,
  animatableId: string | undefined,
  track?: Pick<Track<RawValue>, "settings">,
): string | undefined {
  // An empty id is a track of no control; it has no override of its own, and
  // reading one under "" would give every such track the same colour.
  const own = animatableId ? source.animatables[animatableId] : undefined;
  return (
    (animatableId ? source.controlOverrides?.[animatableId]?.color : undefined) ||
    track?.settings?.color ||
    own?.pub?.color ||
    undefined
  );
}

/**
 * What a Controls row reads as: a label the host gives it, else a person's
 * name for the control, an axis's included, so a rename made from the track
 * row shows here too; else the axis it is of a vector, else the model's name.
 */
export function controlRowLabel(parts: {
  label?: string;
  overrideName?: string;
  axis?: string;
  name?: string;
}): string {
  return parts.label || parts.overrideName || parts.axis || parts.name || "";
}

/**
 * The control an axis belongs to: an animatable id up to its last dot, so
 * "arm.position.x" is an axis of "arm.position", or the id itself for a
 * control with no axes. A composite control's name and colour are stored
 * under this id.
 */
export function controlParentId(animatableId: string): string {
  const dot = animatableId.lastIndexOf(".");
  return dot > 0 ? animatableId.slice(0, dot) : animatableId;
}

/**
 * The name a control shows, or `undefined` when neither an override nor the
 * model names it. An override also names a group whose parent is the control,
 * ahead of the group name an animation stores, since that is a copy of the
 * control's name taken when the track was made.
 */
export function controlName(
  source: ControlAppearanceSource,
  animatableId: string | undefined,
): string | undefined {
  if (animatableId === undefined) return undefined;
  return (
    source.controlOverrides?.[animatableId]?.name ||
    source.animatables[animatableId]?.name ||
    undefined
  );
}

/** An override's name for a control, or `undefined` when there is none. */
export function overriddenName(
  overrides: ControlOverrides | undefined,
  animatableId: string | undefined,
): string | undefined {
  return (animatableId === undefined ? undefined : overrides?.[animatableId]?.name) || undefined;
}

/**
 * `overrides` with `patch` applied to one control. A field set to `undefined`
 * or an empty string is removed, and a control left with no fields drops out,
 * so clearing an override returns the control to its model's appearance.
 */
export function withControlOverride(
  overrides: ControlOverrides | undefined,
  animatableId: string,
  patch: ControlOverride,
): ControlOverrides {
  const merged: ControlOverride = { ...overrides?.[animatableId], ...patch };
  const kept = Object.fromEntries(
    Object.entries(merged).filter(([, value]) => value !== undefined && value !== ""),
  ) as ControlOverride;
  const next = { ...overrides };
  if (Object.keys(kept).length === 0) delete next[animatableId];
  else next[animatableId] = kept;
  return next;
}
