import { AnimatableValue } from "@semio/data";
import type { LayerBand } from "./layer-band";

/**
 * Base interface for all source types containing common identification properties.
 * Sources represent animation data organized hierarchically for rendering and controls.
 */
interface SourceBase {
  /** Animation id this source belongs to. */
  animationId: string;
  /** Namespace id for grouping related sources. */
  namespaceId: string;
  /** Instance id for the animation instance. */
  instanceId: string;
  /**
   * Whether this source is read-only because the loaded animation document
   * does not grant the current user edit permission. Document-driven and
   * not user-toggleable. See `SourceTrack.locked` for the user-toggle
   * counterpart.
   */
  readonly?: boolean;
}

/**
 * Group of sources that can contain nested groups or tracks.
 */
export interface SourceGroup extends SourceBase {
  /** Unique source id for this group. */
  id: string;
  /** TrackGroup id referenced by this source. */
  groupId: string;
  /** Display name for the group. */
  name: string;
  /**
   * Composite type for the group.
   * - Composite types ("vector3", "euler", etc.) group derived component tracks.
   * - "group" is structural only (no composite semantics).
   * - "entity" groups all instances for one entity/namespace.
   * - "instance" groups all tracks for one animation instance.
   */
  type: "vector3" | "vector2" | "euler" | "rgb" | "hsl" | "group" | "entity" | "instance";
  /** Whether the group is expanded in the UI. */
  expanded: boolean;
  /** Optional icon code for UI rendering. */
  iconCode?: string;
  /** Child sources contained in this group. */
  children: Source[];
  /**
   * The group comes from the host's control groups (`controlGroups`): its
   * structure and name are the host's, not the animation's, so the track list
   * does not edit them.
   */
  hostOwned?: boolean;
  /**
   * Optional layout hint for row flattening.
   * - "nested": show child rows independently.
   * - "interleave": interleave children by stamp.
   * - "overlay": merge sibling tracks into a composite row.
   */
  layout?: "nested" | "interleave" | "overlay";
}

/**
 * Leaf source representing an individual animation track.
 */
export interface SourceTrack extends SourceBase {
  /** Unique source id for this track. */
  id: string;
  /** Track id this source points to. */
  trackId: string;
  /** Animatable id owning the track. */
  animatableId: string;
  /** Scalar value type stored by the track. */
  type: "string" | "number" | "boolean";
  /** Whether this track is muted from playback. */
  muted: boolean;
  /** Whether this track's keypoints/splines render in the canvas. Default: true. */
  visible: boolean;
  /** Whether this track is locked from editing. Default: false. */
  locked: boolean;
  /** Optional icon code for UI rendering. */
  iconCode?: string;
  /**
   * Optional channel label (target/feedback/sim). Not yet used by row
   * flattening; intended to order or pair tracks for future layouts.
   */
  channel?: string;
}

/** Union type representing any source in the animation hierarchy. */
export type Source = SourceGroup | SourceTrack;

/**
 * Flattened source row used for rendering and controls.
 */
export interface SourceRow {
  /** Computed rows carry no track entries or authoring controls. */
  kind?: "computed";
  /** Host-owned display metadata for a computed row. */
  computed?: import("../../computed-rows").ComputedValueRow;
  /** Unique id for this row. */
  id: string;
  /** Whether the row is expanded (for group rows). */
  expanded?: boolean;
  /** Optional display name for the row. */
  name?: string;
  /** Row entries representing tracks or grouped components. */
  data: SourceRowData[];
  /** Nesting depth in the tree hierarchy (0 = top-level). */
  depth?: number;
  /** Whether this row is the last child of its parent group. */
  isLastChild?: boolean;
  /** Whether this row is a group (has children) vs a leaf track. */
  isGroup?: boolean;
  /**
   * For group rows, the source group's kind (entity / instance / composite /
   * structural). Carried from {@link SourceGroup.type} during flattening so
   * consumers can resolve the row's underlying source (see `resolveSourceRef`)
   * without parsing the row id. Undefined for leaf track rows.
   */
  sourceType?: SourceGroup["type"];
  /** For group rows, whether the group is the host's ({@link SourceGroup.hostOwned}). */
  hostOwned?: boolean;
  /** Parent row ID, if this row is nested inside a group. */
  parentId?: string;
}

/**
 * Row entry describing a single track or grouped component for rendering.
 */
export interface SourceRowData {
  /** Whether this entry is editable in the UI. */
  editable: boolean;
  /** Whether this entry is selectable in the UI. */
  selectable: boolean;
  /** Layer band used for z-ordering in the row. */
  layerBand: LayerBand;

  /** Animation id this entry belongs to. */
  animationId: string;
  /** Namespace id for this entry. */
  namespaceId: string;
  /** Instance id for this entry. */
  instanceId: string;
  /** Value type for this entry (or "group" for grouped rows). */
  type: AnimatableValue["type"] | "group";
  /** Whether this entry is muted from playback. */
  muted?: boolean;
  /** Whether this entry's keypoints/splines render in the canvas. */
  visible?: boolean;
  /** Whether this entry is locked from editing by the user (toggleable). */
  locked?: boolean;
  /**
   * Whether this entry is read-only because the source document does not
   * grant the current user edit permission. Distinct from `locked`: a user
   * can toggle `locked` on or off, but `readonly` is permission-driven and
   * cannot be cleared from the UI. Both flags surface as the same visual
   * "locked" affordance and both block authoring edits.
   */
  readonly?: boolean;
  /** Track id for this entry. */
  trackId: string;
  /** Animatable id for this entry. */
  animatableId: string;
  /** Optional icon code for UI rendering. */
  iconCode?: string;
}

/**
 * A property change to apply to whatever a row/element derives from. Only
 * `name` is wired today; `color`/`limits` are intended to flow through the
 * same channel once the pattern is proven.
 */
export interface SourcePatch {
  name?: string;
}

/**
 * Describes the upstream "source" a row/element derives its display info from.
 *
 * Rows in the track list don't own their own name/color/limits — they mirror
 * an entity, an animation (asset), an animatable, or a track. Editing such a
 * property must mutate that source and let the derived value re-propagate,
 * rather than writing a local override. The store's `editSource` action
 * (overridable by a host such as studio) consumes one of these; resolve it
 * from a {@link SourceRow} with `resolveSourceRef`.
 */
export type SourceRef =
  // `namespaceId` is resolved to its entity by the host's `editSource`
  // override, through `namespaceEntity` (`@semio/data`).
  | { kind: "entity"; namespaceId: string }
  | { kind: "animation"; animationId: string; instanceId: string; namespaceId: string }
  | { kind: "animatable"; animatableId: string }
  | { kind: "trackGroup"; trackIds: string[] }
  | { kind: "track"; trackId: string };
