import { Icon } from "@semio/ui";

export interface KeyIconProps {
  /** Render the dashed keyframe outline. */
  dashed?: boolean;
  /**
   * Glyph in the keyframe center: an add (`plus`), remove (`minus`) or take
   * the lead (`dot`) affordance. `dot` is what a follower key offers, since
   * clicking it changes which level leads rather than adding or removing a key.
   */
  center?: "plus" | "minus" | "dot";
  /** Fill opacity of the keyframe body (`0` = hollow/outline). */
  fillOpacity?: number;
  /** A row's own key (`hexagon`), or a value computed from another level (`circle`). */
  shape?: "hexagon" | "circle";
  /** Sizing preset; see `<Icon>`. */
  size?: "standard" | "larger" | "none";
  className?: string;
}

/**
 * Typed wrapper over the `key` role. Forwards its (typed) state props through
 * `<Icon name="key">`, so the keyframe glyph stays overrideable via the registry
 * while call sites keep checked props instead of reaching into the loose state
 * bag. The underlying default is `IconKey`, which owns the dashed/center/fill
 * rendering.
 */
export function KeyIcon({ size, className, ...state }: KeyIconProps) {
  return <Icon name="key" size={size} className={className} {...state} />;
}
