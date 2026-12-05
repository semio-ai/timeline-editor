/**
 * Drag lifecycle types.
 *
 * Canonical data lives in `tracks` and derived snapshots. During a drag:
 * - We take a snapshot of canonical points per track (`trackSnapshots`).
 * - We record deltas in `dragState` (stamp/value/handle diffs).
 * - Derived previews overlay `handleDiffs`/marker deltas onto canonical points to render a
 *   temporary view. No canonical mutation occurs until commit.
 * - On commit, the deltas are replayed against canonical tracks and a fresh derived snapshot
 *   is rebuilt; `dragState` is cleared.
 */
import type { RawValue, RawVector2 } from "@semio/data";
import type { Keypoint, TransitionPairing } from "../data/keypoint";
import type { Track } from "../data/track";
import type { DiffOp, SelectionCleanup, TrackDiffOp } from "./diff";
import type { WorldCP } from "./segment-geometry";
import type { SelectionState } from "./selection-state";

/** Axis constraint for drags. */
export type DragAxis = "horizontal" | "vertical" | "both";

/** Instance offset/timescale used to convert between world/local stamps during drag. */
export interface DragStampTransform {
  /** Instance offset applied to stamps when converting between world/local. */
  offset: number;
  /** Instance timescale applied to stamps when converting between world/local. */
  timescale: number;
}

/** Vertical/value scale used for clamping and precision during drags. */
export interface ValueScale {
  /** Inclusive domain for vertical/value movement. */
  domain: [number, number];
  /** Whether to clamp values to the domain. */
  clamp: boolean;
  /** Optional rounding precision for vertical/value edits. */
  precision?: number;
}

/** Anchor metadata identifying what is being dragged. */
export interface DragAnchorRef {
  /** Id of the keypoint being dragged/anchored. */
  keypointId: string;
  /** Track containing the keypoint. */
  trackId: string;
  /** Row containing the keypoint (for UI scoping). */
  rowId: string;
  /** Optional vertical/value scale for the drag. */
  valueScale?: ValueScale;
}

/**
 * Central drag state captured at drag start and updated during pointer movement.
 * Holds snapshot references, deltas, and handle-specific context for preview;
 * canonical data remains untouched until commit applies these deltas.
 */
export interface DragState {
  /** Axis constraint for the drag. */
  axis: DragAxis;
  /** Active instance id (drag is scoped to a single instance). */
  instanceId: string;
  /** Instance transform captured at drag start. */
  instanceTransform: DragStampTransform;
  /** Anchor metadata for the drag. */
  anchor: DragAnchorRef;
  /** Stable frame id for the anchor during drag to avoid React remounts. */
  anchorFrameId?: string;
  /**
   * Canonical stamp/value at drag start; deltas are relative to these.
   * Not written back until commit.
   */
  stampOrigin?: number;
  stampDelta?: {
    /** Raw stamp delta (pre-snapping). */
    raw: number;
    /** Snapped stamp delta, if snapping applied. */
    snapped?: number;
  };
  /** Canonical value at drag start (if vertical dragging). */
  anchorValueOrigin?: number;
  /**
   * Vertical delta in normalized value space; preview uses this to project marker movement.
   */
  normalizedValueDelta?: number;
  /** Active modifier keys at last update. */
  modifiers: {
    alt: boolean;
    shift: boolean;
    meta: boolean;
  };
  /**
   * Marker handle offsets captured at drag start (world deltas). Used to keep handles attached
   * to markers during marker moves in preview.
   */
  markerHandleOffsets?: Record<string, DragMarkerHandleOffsets>;
  /**
   * Keypoint created at drag start for value-driven drags.
   * When seeded via diffs, the canonical insert happens on commit.
   */
  insertedKeypoint?: { trackId: string; keypointId: string };
  /**
   * A value drag's tracks, in the order the drag was started with: the key each
   * one sets at the drag's stamp, resolved when the drag began.
   */
  valueTracks?: ValueDragTrack[];
  /**
   * The value each track of a value drag is set to, by track id. A track of
   * `valueTracks` without one keeps its stored points: it is neither previewed
   * nor written.
   */
  valueTargets?: Record<string, ValueDragTarget>;
  /** The id the host gave a value drag, so it can tell its drag from one that replaced it. */
  valueDragId?: string;
  /** The selection a value drag gives back when it ends ({@link ValueDragsStartInput.restoreSelection}). */
  valueSelectionBefore?: SelectionState;
  /**
   * Canonical track snapshots at drag start. Preview overlays deltas onto these without mutating
   * the live tracks.
   */
  trackSnapshots?: Record<string, TrackSnapshot>;
  /**
   * Pending diff ops computed during preview; replay these for commit to avoid recompute skew.
   */
  pendingDiffs?: DiffOp[];
  /**
   * Seed diffs applied before drag deltas (e.g. keypoint insertions for slider drags).
   * These are merged with preview/commit diffs to keep the pipeline consistent.
   */
  seedDiffs?: TrackDiffOp[];
  /** Selection cleanup emitted alongside pending diffs. */
  pendingSelectionCleanups?: SelectionCleanup[];
  /** Active handle id when a handle drag is in progress. */
  activeHandleId?: string;
  /**
   * Handle deltas/pairing emitted during handle drags. Applied only in preview until commit.
   */
  handleDiffs?: Record<string, { in?: RawVector2; out?: RawVector2; pairing?: TransitionPairing }>;
  /** Context captured at handle-drag start for mirroring/math during preview. */
  handleAnchor?: {
    /** Which side is being dragged. */
    side: "in" | "out";
    /** Track/keypoint context. */
    trackId: string;
    keypointId: string;
    /** Segment endpoints (anchor vs neighbor). */
    startStamp: number;
    endStamp: number;
    startValue: number;
    endValue: number;
    valueScale?: ValueScale;
    basePairing?: TransitionPairing;
    hasIn?: boolean;
    hasOut?: boolean;
  };
}

/** Payload for starting a marker drag. */
export interface DragStartInput {
  /** Axis constraint for the drag. */
  axis: DragAxis;
  /** Marker being dragged. */
  markerId: string;
  /** Row containing the marker. */
  rowId: string;
  /**
   * Optional view-specific value scale to use for vertical drags.
   * When provided, this takes precedence over row-derived vertical bounds.
   */
  valueScale?: ValueScale;
}

/** Payload for updating a marker drag. */
export interface DragUpdateInput {
  /** @legacy Named "normalized" for historical reasons; values are in milliseconds since v2. */
  normalizedStamp?: {
    /** Current stamp in ms including raw movement. */
    current: number;
    /** Snapped stamp in ms if frame-snapping applied. */
    snapped?: number;
  };
  /** Vertical delta (normalized to the visible value range, not time). */
  normalizedValueDelta?: number;
  /** Current modifier keys. */
  modifiers: DragState["modifiers"];
}

/** Payload for starting a value-driven drag (slider-driven vertical drags). */
export interface ValueDragStartInput {
  /** Row context for the value drag. */
  rowId: string;
  /** Track containing the value being dragged. */
  trackId: string;
  /** Namespace/instance context for the track. */
  namespaceId: string;
  instanceId: string;
  /** Player/world stamp used to resolve the local keypoint. */
  worldStamp: number;
  /**
   * Optional override for the drag value scale; when omitted, row vertical bounds are used.
   * These are literal data bounds and do not include view padding/offset from spline rendering.
   */
  valueScale?: ValueScale;
}

/** Payload for updating a value-driven drag. */
export interface ValueDragUpdateInput {
  /** Current value in canonical units (not view-transformed). */
  currentValue: number;
  /** Modifier keys at the time of update. */
  modifiers: DragState["modifiers"];
}

/** One track of a value drag over several tracks. */
export interface ValueDragTrackInput {
  /** Track whose value at the drag's stamp is set. */
  trackId: string;
  /** Row showing the track (for UI scoping and the default value scale). */
  rowId: string;
  /** Optional override for the track's value scale, as on {@link ValueDragStartInput}. */
  valueScale?: ValueScale;
  /**
   * The transitions of the key the drag inserts when the track holds no key
   * yet, for a host whose first key on a track has transitions of its own.
   * Without them the key takes the new-key transition preferences.
   */
  firstKeyTransitions?: Keypoint<RawValue>["transitions"];
}

/**
 * Payload for starting a value drag over several tracks of one instance at one
 * stamp: the gesture sets each track's value there, previews them together and
 * commits them as one write. A one-track drag ({@link ValueDragStartInput}) is
 * this with a single track.
 */
export interface ValueDragsStartInput {
  /** Namespace/instance context of every track. */
  namespaceId: string;
  instanceId: string;
  /** Player/world stamp used to resolve each track's key. */
  worldStamp: number;
  /**
   * The instance-local stamp a key inserted by the drag takes, for a host that
   * holds the stamp in local time and must key exactly there. Without it a new
   * key takes `worldStamp` converted to local time. An existing key within the
   * key tolerance of `worldStamp` is edited either way.
   */
  localStamp?: number;
  /** The tracks, in the order the drag reports them. */
  tracks: ValueDragTrackInput[];
  /** An id for the drag, kept on its `dragState` as `valueDragId`. */
  dragId?: string;
  /**
   * Whether the drag gives the selection back as it found it when it ends,
   * for a gesture made outside the timeline. The drag selects the keys it
   * sets while it runs either way: its preview is the selection's.
   */
  restoreSelection?: boolean;
}

/** Payload for updating a value drag over several tracks. */
export interface ValueDragsUpdateInput {
  /**
   * The value of each track, in canonical units, by track id. A track left out
   * (or given a non-finite value) keeps its stored points.
   */
  values: Record<string, number>;
  /** Modifier keys at the time of update. */
  modifiers: DragState["modifiers"];
}

/** A value drag's track as the drag resolved it at its start. */
export interface ValueDragTrack {
  trackId: string;
  rowId: string;
  /** The key the drag sets: the track's key at the stamp, or the one it inserts there. */
  keypointId: string;
  /** Whether the drag inserts `keypointId` (the track held no key at the stamp). */
  inserted: boolean;
  /** The track's points with the drag's key in place. */
  points: Keypoint<RawValue>[];
  /** The ops inserting the drag's key (and splitting its segment) when `inserted`. */
  seedDiffs?: TrackDiffOp[];
  /** Handle offsets of the track's points, held while its key moves. */
  markerHandleOffsets?: Record<string, DragMarkerHandleOffsets>;
  valueScale?: ValueScale;
}

/** The value a value drag sets one track's key to. */
export interface ValueDragTarget {
  keypointId: string;
  value: number;
  /** Rounds the value when it carries a precision. */
  valueScale?: ValueScale;
}

/** Payload for starting a handle drag. */
export interface HandleDragStartInput {
  /** Handle side being dragged. */
  side: "in" | "out";
  /** Row context for the handle. */
  rowId: string;
  /** Track/keypoint context. */
  trackId: string;
  keypointId: string;
  neighborKeypointId: string;
  /** Optional value scale supplied by UI. */
  valueScale?: ValueScale;
  /** Segment endpoints (stamps/values) around the handle. */
  startStamp: number;
  endStamp: number;
  startValue: number;
  endValue: number;
  /** Pixels per local millisecond/value unit, used for the pairing angle. */
  viewScaleX?: number;
  viewScaleY?: number;
  /** Optional resolved pairing at drag start. */
  pairing?: TransitionPairing;
}

/** Payload for updating a handle drag. */
export interface HandleDragUpdateInput {
  /** Normalized vertical delta since drag start. */
  normalizedValueDelta?: number;
  /** Raw pointer movements in pixels (for view-space pairing). */
  movementX?: number;
  movementY?: number;
  /** Optional precomputed handle deltas from the UI (data space). */
  handleDeltas: {
    in?: RawVector2;
    out?: RawVector2;
    pairing?: TransitionPairing;
    withinSnapTolerance?: boolean;
  };
  /** Current modifier keys. */
  modifiers: DragState["modifiers"];
}

/** Snapshot of canonical points taken at drag start for a track. */
export interface TrackSnapshot {
  /** Canonical keypoints at drag start. */
  points: Keypoint<RawValue>[];
}

/** Changes applied to a keypoint when computing diffs. */
export interface TrackDiffChanges {
  /** Optional new stamp. */
  stamp?: number;
  /** Optional new value. */
  value?: RawValue;
  /** Optional transition updates. */
  transitions?: Track<RawValue>["points"][number]["transitions"];
}

/** Minimal diff operations used during drag preview/commit. */
export type TrackDiff =
  | {
      /** Update a single keypoint. */
      type: "updateKeypoint";
      /** Track containing the keypoint. */
      trackId: string;
      /** Target keypoint id. */
      keypointId: string;
      /** Partial changes to apply. */
      changes: TrackDiffChanges;
    }
  | {
      /** Reorder keypoints within a track. */
      type: "reorderKeypoints";
      /** Track whose ordering changes. */
      trackId: string;
      /** Ordered list of keypoint ids. */
      order: string[];
    };

/** Marker handle offsets captured at drag start to keep handles attached to markers. */
export interface DragMarkerHandleOffsets {
  out?: DragHandleOffset;
  in?: DragHandleOffset;
}

/** Handle offset detail (world delta + neighbor info). */
export interface DragHandleOffset {
  /** World-space delta from the anchor keypoint to the handle. */
  delta: Pick<WorldCP, "x" | "y">;
  /** Neighbor keypoint id the handle points toward. */
  neighborKeypointId: string;
}
