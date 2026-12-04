/**
 * A host-defined group of controls: its sub-groups, then its own controls.
 *
 * The host owns this structure, not the animation: it describes how an
 * entity's controls are organized, so every animation of that entity shows
 * its tracks the same way, in both the control list and the track list.
 */
export interface ControlListGroup {
  /**
   * Stable across renders; it keys the group's expanded state and its track
   * row. It ends the row id, so it holds no "/".
   */
  id: string;
  label: string;
  children?: ControlListGroup[];
  animatableIds?: string[];
}
