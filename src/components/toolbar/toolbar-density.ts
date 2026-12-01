/**
 * The toolbar's three densities, chosen by the width its groups have (the
 * `@container` around them in `Toolbar`, which leaves out the host's items)
 * and switched for every group at the same two widths, so no group keeps its
 * labels while another has dropped them:
 *
 * - Labels, from 890 px: each control with its text.
 * - Icons, from 520 to 890 px: the text goes from every group at once and
 *   glyphs carry the controls; readings stay (the violation count, the zoom
 *   percentage).
 * - Menu, below 520 px: each group is one glyph button whose menu holds
 *   everything the group had.
 */
export const TOOLBAR_DENSITY = {
  /** Shown at the Labels density only: a control's text. */
  labels: "hidden @[890px]:inline",
  /** Shown at the Labels density only, as a flex box. */
  labelsFlex: "hidden @[890px]:flex",
  /** Shown at the Icons density only. */
  iconsFlex: "flex @[890px]:hidden",
  /** Shown at the Labels and Icons densities: a group's own controls. */
  groupFlex: "hidden @[520px]:flex",
  /** Shown at the Menu density only: a group's one menu button. */
  menuFlex: "flex @[520px]:hidden",
} as const;
