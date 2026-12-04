import { Theme } from "@semio/ui";
import { computeOklabMix } from "../../../functions";

/**
 * How a key is drawn at rest: the hexagon, the backdrop behind it, and the
 * colours both take from the key's track colour; and a buffer segment's colour. `DataPoint` (a key of its
 * own) and `DenseRowKeys` (a dense row's batch) draw keys from these, so a row
 * crossing between the two keeps its look.
 */

/** The hexagon's `CylinderGeometry` arguments: radius 5 at both ends, height 1, six sides. */
export const KEY_HEXAGON_ARGS = [5, 5, 1, 6] as const;

/** The backdrop's size as a multiple of the hexagon's. */
export const KEY_BACKDROP_SCALE = 1.2;

/** The backdrop's size for a selected key. */
export const KEY_SELECTED_BACKDROP_SCALE = KEY_BACKDROP_SCALE * 1.1;

/** The backdrop's colour for a key of `base` colour at rest. */
export const keyBackdropColor = (base: string, theme: Theme.Light | Theme.Dark) =>
  computeOklabMix(base, theme === Theme.Dark ? "#202020" : "#EFEFEF", 0.7);

/** The hexagon's colour for a hovered key. */
export const keyHoverColor = (base: string, theme: Theme.Light | Theme.Dark) =>
  computeOklabMix(base, theme === Theme.Dark ? "#FFFFFF" : "#000000", 0.4);

/** The selection colour: a selected key's backdrop, and the reference key's hexagon. */
export const keySelectionColor = (base: string, theme: Theme.Light | Theme.Dark) =>
  computeOklabMix(base, theme === Theme.Dark ? "#FFFFFF" : "#000000", 0.8);

/** A buffer segment's colour: the track's, muted toward the background. */
export const bufferSegmentColor = (base: string, theme: Theme.Light | Theme.Dark) =>
  computeOklabMix(base, theme === Theme.Dark ? "#202020" : "#EFEFEF", 0.4);
