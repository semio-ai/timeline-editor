import type { AnimatableValue } from "@semio/data";
import type { StoreSubscribeWithSelector, Write } from "@semio/utils";
import { TimeDisplay } from "@semio/ui";
import type { StoreApi } from "zustand";
import type { PlayerStore } from "./player/player-store";
import type { PersistedAnimation } from "./functions/stored-animation-format";
import type { ControlOverride, ControlOverrides } from "./functions/control-appearance";
import type { ControlListGroup } from "./types/data/control-group";
import type {
  Animation,
  StoredAnimation,
  Preview,
  Source,
  DragState,
  DragStartInput,
  DragUpdateInput,
  ValueDragStartInput,
  ValueDragUpdateInput,
  ValueDragsStartInput,
  ValueDragsUpdateInput,
  HandleDragStartInput,
  HandleDragUpdateInput,
  SourceRef,
  SourcePatch,
  SourceRow,
  MarkerPoint,
  View,
  VisibleSourceRowIds,
  Namespace,
  DerivedSnapshot,
  TransitionInfo,
  TrackKey,
  Violation,
  ViolationType,
} from "./types";
import { StandardTransitionType, TransitionDirective, TransitionPairing } from "./types";
import type { SelectionState } from "./types/util/selection-state";
import type { SimpleKeypoint, SimpleRawValue, SimpleTrack } from "./types/data/simple-track";
import type { TrackEvaluator } from "./functions/track-curve";
import type { FeedbackProvider } from "./functions/feedback-provider";
import type { MetaCurve } from "./types/data/meta-curve";
import type { SimulationSpan } from "./types/data/simulation-span";
import type { EmphasisTarget } from "./functions/emphasis";

export { TransitionDirective };

export type TransitionPreference = StandardTransitionType | TransitionDirective;
export type TransitionPatch = Partial<{
  in: TransitionPreference;
  out: TransitionPreference;
  pairing: TransitionPairing;
}>;

export interface EditorViewState {
  activeViewId?: string;
  viewOrder: string[];
  views: (Partial<View> & { id: string })[];
}

export interface NewKeyTransitionPreferences {
  in: TransitionPreference;
  out: TransitionPreference;
  pairing: TransitionPairing;
}

export interface NewKeyPreferences {
  transitions: NewKeyTransitionPreferences;
}

/**
 * Per-entity animation state: control mode and which instance is active.
 * Populated from `projectDoc.configuration.entities` via a one-directional subscription.
 */
export interface EntityAnimationState {
  /** Whether this entity is in "direct" or "animation" control mode. */
  controlMode: "direct" | "animation";
  /** The animation instance ID currently active for this entity. Null in direct mode. */
  activeInstanceId: string | null;
}

/**
 * Derived context for the active entity's animation state.
 * Computed from animation store data only (activeEntityId, entityStates, namespaces).
 * Studio-specific concerns (asset labels, scene animatables) are resolved by the consumer.
 */
export interface ActiveEntityContext {
  /** Active entity ID. */
  entityId: string;
  /** The entity's namespace, whose entity `namespaceEntity` (`@semio/data`) resolves. */
  namespaceId: string;
  /** Control mode for the active entity. */
  controlMode: "direct" | "animation";
  /** Active animation instance ID, if in animation mode. */
  activeInstanceId: string | null;
  /** Available animation instance IDs for this entity (from the namespace). */
  instanceIds: string[];
}

/**
 * Transient state for an in-progress box-select (marquee) gesture.
 * Lives separate from SelectionState — selection is only updated on commit.
 */
export interface BoxSelectState {
  /** Where the gesture originated — determines which canvas area owns the interaction. */
  origin: "tracks" | "timeline";
  /** World-space stamp where the drag started. */
  startStamp: number;
  /** Y position where the drag started (world units). */
  startY: number;
  /** Current world-space stamp during drag. */
  currentStamp: number;
  /** Current Y position during drag (world units). */
  currentY: number;
  /** Selection mode determined by modifier keys at drag start. */
  mode: "replace" | "add" | "toggle";
  /** Snapshot of the selection keypoints at drag start — used for toggle mode
   *  so incremental updates compute the diff against the original state. */
  initialKeypoints: Map<string, Set<string>>;
  /** Layout params captured at activation, used for Y hit-testing on each update. */
  layout: {
    viewId: string;
    canvasHeight: number;
    topOffsetPx: number;
    bottomOffsetPx: number;
    trackHeightPx: number;
  };
}

/** A single keypoint stored in the clipboard, with world-time offset from anchor. */
export interface ClipboardKeypointEntry {
  /** World-time ms offset from the anchor keypoint (earliest = 0). */
  stampOffset: number;
  /** Exact value — no rescaling or clamping. */
  value: SimpleRawValue;
  /** Full transition/handle data. */
  transitions?: TransitionInfo;
}

/** A track's keypoints in the clipboard. */
export interface ClipboardTrackEntry {
  /** Composite track key (namespace/instance/track) for same-instance paste. */
  sourceTrackKey: string;
  /** Relative ordering (0 = first track in clipboard) for cross-track paste. */
  trackIndex: number;
  /** Keypoints with stamps as world-time offsets from anchor. */
  keypoints: ClipboardKeypointEntry[];
}

/** Internal clipboard state for cut/copy/paste. */
export interface ClipboardState {
  /** Tracks and their keypoints. */
  tracks: ClipboardTrackEntry[];
  /** Instance ID at copy time (for same-instance detection). */
  instanceId: string | null;
}

/**
 * Controls when bezier handles are visible in spline mode.
 * - TrackSelection: Handles show on all keys in any track that has a selection.
 * - SingleTrack: Handles show only when exactly one track is selected.
 * - KeySelection: Handles show only on individually selected keys.
 */
export enum HandleVisibility {
  TrackSelection = "track-selection",
  SingleTrack = "single-track",
  KeySelection = "key-selection",
}

/**
 * Controls when violation overlays are rendered.
 * - Visible: Violations show on every track.
 * - Selection: Violations show only on tracks with selected keypoints.
 * - Hidden: Violations are not rendered.
 */
export enum ViolationVisibility {
  Visible = "visible",
  Selection = "selection",
  Hidden = "hidden",
}

/**
 * How strongly violation bands draw. Medium is the plain band; Low fades it;
 * High strengthens it, edges it, and moves a track colour too close to the
 * background away from it in lightness.
 */
export enum ViolationSalience {
  High = "high",
  Medium = "medium",
  Low = "low",
}

/**
 * Controls which controls appear in the right-side strip of each track row.
 * - KeySkip: Skip-back, keypoint add/remove, skip-forward (default).
 * - Properties: Visibility, mute, lock toggles.
 */
export enum ControlStripMode {
  KeySkip = "keySkip",
  Properties = "properties",
}

export interface AnimationPreferencesPatch {
  controlStripMode?: ControlStripMode;
  handleVisibility?: HandleVisibility;
  violationVisibility?: ViolationVisibility;
  violationSalience?: ViolationSalience;
  hiddenViolationTypes?: ViolationType[];
  newKeyDefaults?: {
    transitions?: Partial<NewKeyTransitionPreferences>;
  };
}

/**
 * Interface representing the data structure for animation.
 */
export interface AnimationData {
  /**
   * Everything derived from the tracks for display, rebuilt after each write
   * that changes its inputs. Read-only: a snapshot is replaced, never edited.
   * Its top-level object is frozen (see `sealDerivedSnapshot`); its inner
   * objects are not, but must be treated as if they were.
   */
  derivedSnapshot?: DerivedSnapshot;
  /** Host evaluator for exact curves, readouts and velocities in clip-local time. */
  trackEvaluator?: TrackEvaluator;
  /**
   * Judges the motion for violations. Without one, the store uses the editor's
   * own limit and velocity checks, cached per track. Actions deep-freeze the
   * plain objects in the store's state, so a provider keeps the state it
   * changes in its closure or in a class instance's fields (see
   * `FeedbackProvider`).
   */
  feedbackProvider?: FeedbackProvider;
  /**
   * The player the timeline shows and commands: its playhead, bounds and
   * transport. The host passes the one it drives (Studio, the player its
   * `Transport` plays the devices from) when it creates the store; a store
   * created without one has a player of its own. The store's subscriptions
   * take it when they start, so it is the store's for its life.
   */
  playerStore: PlayerStore;
  /**
   * The namespaces the animation instances play under, by namespace id: each
   * instance's tracks are keyed `namespaceId/instanceId/trackId`.
   */
  namespaces: Record<string, Namespace>;
  /**
   * All animations loaded in the project.
   */
  animations: Record<string, Animation>;
  /**
   * All tracks loaded in the project. Each track must be scalar-only (number, string, or boolean)
   * after flattening composite animatables into per-component records.
   */
  tracks: Record<string, SimpleTrack>;
  /**
   * Values the host derived from tracks, by track id, each drawn over its
   * track's row in spline mode: one curve, or several, each told apart by its
   * style (`MetaCurve.dashed`). The host writes it with `setState` and keeps
   * it in step with `tracks`; the editor only reads it, and a track with no
   * entry draws none.
   */
  metaCurves?: Record<string, MetaCurve | readonly MetaCurve[]>;
  /**
   * Violations a host computed, by track key (`namespace/instance/track`,
   * `buildTrackKey`). A key present here, even with no violation, is a track
   * the host checks: the editor runs none of its own checks there and shows
   * the host's violations, for the stored tracks and for a drag's preview
   * alike, so the host keeps it in step with both. The editor only reads it.
   */
  hostViolations?: Partial<Record<TrackKey, Violation[]>>;
  /**
   * Violations a host computed of an entity as a whole, by namespace id: where
   * no track applies, as when a robot's joint no track moves breaks its torque
   * limit (see {@link Violation}). Each names its `subject` and no track, in
   * the timeline's time. A namespace present here, even with no violation, is
   * an entity the host checks as a whole: the timeline always shows its
   * entity's row, where these violations sit, so its rows keep their place as
   * violations come and go. The editor only reads it.
   */
  hostEntityViolations?: Partial<Record<string, Violation[]>>;
  /**
   * How far the host's simulation of the timeline's motion follows it: the
   * stretches it simulates, each simulated or invalidated, on the timeline's
   * clock. The top ruler draws them as a line along its foot, an invalidated
   * stretch over a simulated one where they overlap; with none, it draws no
   * line. The editor only reads it.
   */
  simulationSpans?: readonly SimulationSpan[];
  /**
   * The kinds of violation the host could not check, each with why: torque on
   * a robot whose GLB gives no masses, say. The toolbar's Types menu marks
   * each as not checked, with its reasons. The editor only reads it.
   */
  uncheckedViolationTypes?: Partial<Record<ViolationType, string[]>>;
  /**
   * Whether the host's violation inspector is open. The toolbar's violation
   * count opens and closes it; the host shows it, as the violation list or,
   * with `inspectedViolationId` set, one violation's detail.
   */
  violationListOpen?: boolean;
  /**
   * The violation the host's inspector shows in detail, by its id — stable
   * across edits that keep its interval overlapping (`withStableIds`). The
   * timeline's popover opens one with Show Details and shows it as selected.
   * An id no current violation has is the host's to show as nothing selected.
   */
  inspectedViolationId?: string;
  /**
   * Duration of the playback region, in milliseconds.
   */
  duration: number;
  /**
   * Overall Framerate of all animations.
   */
  framerate: number;
  /**
   * Whether the sheet is expanded.
   */
  expanded: boolean;
  /**
   * Whether to show times as frames or seconds.
   */
  timeDisplay: TimeDisplay;
  /**
   * Previews for parts of the animation other than the current time.
   */
  previews: Preview[];

  /**
   * Keypoint-based selection state scoped to a single animation instance.
   * Replaces the previous combination of `selectionState` + `activeAnimationInstance`.
   */
  selectionState: SelectionState;

  /**
   * Source row ID under the pointer, in the track list, the controls or the
   * canvas. Transient, single-row, no hierarchy. What shows as emphasized is
   * worked out from this, the drag in progress and `linkedEmphasis`
   * (`isRowEmphasized`, `isAnimatableEmphasized`).
   */
  emphasisRowId: string | null;
  /**
   * Animatables a control under the pointer emphasizes beyond its row's, such
   * as a direct control with no track. Set with `emphasisRowId`.
   */
  emphasisTargets: readonly EmphasisTarget[];
  /**
   * Animatables the host reports hovered on its own surfaces, such as a scene
   * gizmo. Every row and control showing one of them shows as emphasized.
   */
  linkedEmphasis: readonly EmphasisTarget[];

  /**
   * Some configurable preferences.
   */
  preferences: {
    newKeyDefaults: NewKeyPreferences;
    /** Which controls appear in the right-side strip of each track row. */
    controlStripMode: ControlStripMode;
    /** Controls when bezier handles are visible in spline mode. */
    handleVisibility: HandleVisibility;
    /** Controls when violation overlays are rendered. */
    violationVisibility: ViolationVisibility;
    /** How strongly violation bands draw; Medium when unset. */
    violationSalience?: ViolationSalience;
    /**
     * The kinds of violation the timeline leaves out — of its bands, its
     * violation count and its track markers; none when unset. A kind added
     * later shows until someone hides it.
     */
    hiddenViolationTypes?: ViolationType[];
  };
  animatables: Record<string, AnimatableValue>;
  /**
   * The colour and name a person gave each control, keyed by animatable id,
   * ahead of what its model and animations say (`controlColor`,
   * `controlName`). A host that persists them supplies them here.
   */
  controlOverrides?: ControlOverrides;

  /**
   * How each namespace's controls are organized, keyed by namespace id. A
   * namespace with groups here shows its tracks in them, in place of the
   * groups an animation saves: the structure belongs to the controls, which
   * a person does not rearrange, so every animation reads the same.
   */
  controlGroups?: Record<string, ControlListGroup[]>;

  /**
   * Current drag state for virtual dragging functionality.
   */
  dragState?: DragState;
  /**
   * Views for different windows of the animation editor
   */
  editorViews: Record<string, View>;
  /**
   * Ordered editor view ids for toolbar/dropdown rendering.
   */
  editorViewOrder: string[];
  /**
   * Currently active editor view id.
   */
  activeEditorViewId?: string;
  /**
   * Global set of instanced track sources
   */
  instancedTrackSources: Record<string, SourceRow>;
  /** Host-only computed rows; never part of animation storage or playback. */
  computedRows?: readonly import("./computed-rows").ComputedValueRow[];
  /**
   * Full hierarchical source tree (entity → instance → groups → tracks).
   * Used by rendering pipeline, sourceRowIds, and derived snapshot.
   * Entity/instance groups are included when multiple entities or instances exist.
   */
  globalSourceTree: Source[];
  /**
   * Global source row IDs shared across all views
   */
  sourceRowIds: VisibleSourceRowIds;
  /**
   * View-specific source row visibility derived from each view's hidden track settings.
   */
  sourceRowIdsByView: Record<string, VisibleSourceRowIds>;
  /**
   * Incremented whenever track metadata changes so subscriptions can detect updates
   * without diffing the entire track map.
   */
  tracksRevision?: number;

  /**
   * Animation-level readonly map, written by studio-side wiring when an
   * asset's permissions deny edit. Distinct from the per-track `readonly`
   * flag in `globalSourceTree`: the per-track flag only marks tracks that
   * actually exist, but mutations like `createTrack` (where the new track
   * doesn't exist yet) and the "Add Track" button on empty animations
   * need an animation-wide signal. Both flags are kept in lockstep by
   * `setAnimationReadonly`.
   */
  readonlyAnimations: Record<string, boolean>;

  /**
   * Currently active entity ID in the editor. Null when none selected.
   * Replaces `activeEntity` in the studio store for animation-scoped concerns.
   */
  activeEntityId: string | null;

  /**
   * Per-entity control mode and active instance configuration.
   * Populated from projectDoc.configuration.entities via a one-directional subscription.
   * Only contains entries for entities that participate in animation.
   */
  entityStates: Record<string, EntityAnimationState>;

  /**
   * Derived context for the active entity's animation state.
   * Null when no entity is active. Computed by a store subscription from
   * activeEntityId, entityStates, and namespaces.
   */
  activeEntityContext: ActiveEntityContext | null;

  /**
   * Transient box-select (marquee) gesture state. Null when no box-select is active.
   * Separate from selectionState — selection is only updated when the gesture commits.
   */
  boxSelectState: BoxSelectState | null;
  /**
   * True when a box-select pointerdown has been received but the gesture hasn't
   * ended yet. Prevents multiple R3F scenes (HUD + main) from both starting
   * box-select on the same pointer event.
   */
  boxSelectPending: boolean;
  /**
   * Internal clipboard for cut/copy/paste. Null when empty.
   */
  clipboard: ClipboardState | null;
}

/**
 * Interface representing the actions that can be performed on the animation data.
 */
export interface AnimationActions {
  /**
   * Click a marker - Points-based with automatic instance handling.
   * @param clickedPoints - Selection points for the marker (pre-filtered for selectable).
   * @param rowId - The source row containing the marker.
   * @param markerId - The marker identifier within the row.
   * @param shift - Whether the shift key is pressed.
   * @param mod - Whether a modifier key (ctrl/cmd) is pressed.
   */
  clickMarker: (
    clickedPoints: MarkerPoint[],
    rowId: string,
    markerId: string,
    shift?: boolean,
    mod?: boolean,
  ) => void;
  /**
   * Click a transition segment (row-wide selection).
   * Operates on the entire set of foreground keypoints in the row for the current selectionState.instanceId.
   * Segment clicks never modify the selection reference. Shift acts like a plain click.
   * @param rowId - The source row being clicked.
   * @param segmentId - The identifier of the segment clicked (used for telemetry; selection is row-wide).
   * @param shift - Whether the shift key is pressed.
   * @param mod - Whether a modifier key (ctrl/cmd) is pressed.
   */
  clickLine: (rowId: string, segmentId: string, shift?: boolean, mod?: boolean) => void;
  /**
   *
   */
  clearSelection: () => void;
  /** Copy selected keypoints to the internal clipboard. No-op if selection is empty. */
  copySelection: () => void;
  /** Copy selected keypoints to clipboard and delete them (single undo frame). */
  cutSelection: () => void;
  /** Paste clipboard keypoints at the given world-space stamp. No-op if clipboard is empty. */
  pasteAtStamp: (worldStamp: number) => void;
  /** Delete all selected keypoints (respects locked tracks). Clears selection. */
  deleteSelection: () => void;
  /** Select all keypoints across all tracks in the active instance. */
  selectAll: () => void;
  /** Select all keypoints in the specified tracks. */
  selectAllInTracks: (trackKeys: string[]) => void;
  /**
   * Force-focus a particular animation instance by clearing the current selection (keypoints +
   * reference) and seeding the selection state with the provided instance id.
   */
  focusSelectionInstance: (instanceId: string) => void;
  /**
   * Set the active entity. Derives the active instance from entityStates and updates
   * selectionState.instanceId accordingly. All updates are atomic (single set() call).
   */
  setActiveEntity: (entityId: string | null) => void;
  /**
   * Set control mode for an entity. When switching to "animation", resolves the active instance.
   * If this is the currently active entity, also updates selectionState.instanceId.
   * Persisting to projectDoc is the caller's responsibility.
   */
  setEntityControlMode: (
    entityId: string,
    mode: "direct" | "animation",
    instanceId?: string,
  ) => void;
  /**
   * Bulk-initialize or update entityStates from external data (e.g. projectDoc subscription).
   * Merges incoming entries; does not remove existing entries not in the patch.
   */
  setEntityStates: (states: Record<string, EntityAnimationState>) => void;
  /**
   * Set the source row under the pointer, and any animatables the control
   * under it emphasizes beyond the row's. Pass null to clear both.
   */
  setEmphasis: (rowId: string | null, targets?: readonly EmphasisTarget[]) => void;
  /**
   * Clear the pointer's emphasis if it is still on `rowId`. For a surface that
   * cannot order its leave before the next surface's enter.
   */
  releaseEmphasis: (rowId: string) => void;
  /** Set the animatables the host reports hovered on its own surfaces. */
  setLinkedEmphasis: (targets: readonly EmphasisTarget[]) => void;
  /**
   * Select a track (replace selection with this track's trackIds, each with empty keypoint set).
   * Sets the reference anchor for subsequent range operations.
   */
  selectTrack: (rowId: string, trackIds: string[]) => void;
  /**
   * Toggle a track in/out of the current selection (for Ctrl/Cmd+click).
   * Adds trackIds with empty keypoint sets, or removes if all already present.
   */
  toggleTrackInSelection: (rowId: string, trackIds: string[]) => void;
  /**
   * Range-select tracks between reference and rowId in display order (for Shift+click).
   * Replaces selection with all tracks in range, each with empty keypoint set.
   */
  rangeSelectTracks: (fromRowId: string, toRowId: string) => void;
  /**
   * Start a box-select gesture. Called when pointer movement exceeds the activation threshold.
   */
  startBoxSelect: (state: BoxSelectState) => void;
  /**
   * Update the current position of an active box-select gesture.
   * Performs hit-testing and updates selectionState live during the drag.
   */
  updateBoxSelect: (currentStamp: number, currentY: number) => void;
  /**
   * Cancel an active box-select gesture, restoring the initial selection.
   */
  cancelBoxSelect: () => void;
  /**
   * Commit the current box-select: finalize the selection and clear boxSelectState.
   */
  commitBoxSelect: () => void;
  /**
   * Set whether a box-select gesture is pending (pointerdown received, awaiting threshold).
   * Prevents multiple R3F scenes from starting box-select on the same pointer event.
   */
  setBoxSelectPending: (pending: boolean) => void;
  /**
   * Update the expanded and hidden state of a source group globally.
   * @param groupId - The ID of the source group to update.
   * @param expanded - Whether the group is expanded or collapsed.
   * Note: This affects all views since sources are now globally managed.
   */
  updateSource: (groupId: string, expanded?: boolean) => void;
  /**
   * Update multiple source groups' expanded state globally at once.
   * @param groupStates - A record mapping group IDs to their expanded state.
   * Note: This affects all views since sources are now globally managed.
   */
  updateSources: (groupStates: Record<string, { expanded?: boolean }>) => void;
  /**
   * Update per-view track visibility state.
   * `hidden` applies to leaf source track ids; group ids will be expanded to their descendant tracks.
   */
  updateViewTrackVisibility: (
    viewId: string,
    updates: Record<string, { hidden?: boolean }>,
  ) => void;
  /**
   * Creates a new view
   */
  addView: (view: Partial<View> & { id: string }) => void;
  /**
   * Replaces all editor views and selection state in one operation.
   */
  replaceEditorViews: (state: EditorViewState) => void;
  /**
   * Sets the active editor view id.
   */
  setActiveEditorView: (viewId: string) => void;
  /**
   * Updates a view
   */
  updateView: (viewId: string, view: Partial<View>) => void;
  /**
   * Removes a view
   */
  removeView: (viewId: string) => void;
  /**
   * Set the vertical viewport for a view (spline mode). Pass undefined to auto-fit.
   */
  setVerticalViewport: (
    viewId: string,
    viewport: { top: number; bottom: number } | undefined,
  ) => void;
  /**
   * Insert a keypoint at the given world (player) stamp for a specific instance.
   * Computes the local stamp using instance transforms and derives value from the derived snapshot's compiled curve when available.
   */
  insertKeypointAtWorldStamp: (trackId: string, worldStamp: number, instanceId: string) => void;
  /**
   * Insert keypoints across multiple tracks at one world stamp as a single
   * atomic, undoable edit (one history entry). Prefer this over looping
   * {@link insertKeypointAtWorldStamp} when adding keys for a multi-track
   * selection, so undo reverts the whole insertion at once.
   */
  insertKeypointsAtWorldStamp: (
    inserts: { trackId: string; instanceId: string }[],
    worldStamp: number,
  ) => void;
  /**
   * Create a new animation, empty animation in the store.
   */
  createNewDefaultAnimation: () => void;
  /**
   * Update the animation data.
   * @param animation - The animation data to add.
   */
  addAnimation: (animation: StoredAnimation | PersistedAnimation) => void;
  /**
   * Update transition defaults used for newly inserted keypoints.
   */
  updateNewKeyTransitionDefaults: (patch: TransitionPatch) => void;
  /**
   * Update transitions for the currently selected keypoints.
   */
  updateSelectedKeyTransitions: (patch: TransitionPatch) => void;
  /**
   * Flatten the handles of the currently selected keypoints — set each
   * handle's derivative to zero while preserving its Euclidean length.
   * Standard easings that already resolve to flat handles are left alone;
   * non-flat sides (Back, Linear, explicit handles with y≠0, etc.) are
   * converted to explicit horizontal deltas and the keypoint's pairing is
   * set to Paired (handles are now collinear by construction).
   */
  flattenSelectedKeyHandles: () => void;
  /**
   * Set multiple animations at once, replacing existing animations.
   * @param animations - Record of animation ID to StoredAnimation
   */
  setAnimations: (animations: Record<string, StoredAnimation | PersistedAnimation>) => void;
  /**
   * Remove an animation by its ID.
   * @param animationId - The ID of the animation to remove.
   */
  removeAnimation: (animationId: string, removeTracks?: boolean) => void;
  /**
   * Update a keypoint by track and keyframe/time in the animation.
   * @param trackId - The ID of the track.
   * @param keypoint - The keypoint data to update.
   * @param canMerge - Whether to allow merging of keypoints by stamp.
   */
  updateKeypoint: (trackId: string, keypoint: Partial<SimpleKeypoint>, canMerge?: boolean) => void;
  /**
   * Update multiple keypoints at once.
   * @param keypoints - An array of keypoints to update.
   * @param canMerge - Whether to allow merging of keypoints by stamp
   */
  updateKeypoints: (
    keypoints: { trackId: string; keypoint: Partial<SimpleKeypoint> }[],
    canMerge?: boolean,
  ) => void;
  /**
   * Add a new keypoint to a track.
   * @param trackId - The ID of the track.
   * @param keypoint - The keypoint data to create.
   */
  createKeypoint: (trackId: string, keypoint: Partial<SimpleKeypoint>) => void;
  /**
   * Create multiple keypoints at once.
   * @param keypoints - An array of keypoints to create.
   */
  createKeypoints: (keypoints: { trackId: string; keypoint: Partial<SimpleKeypoint> }[]) => void;
  /**
   * Update a track's data (other than id and points).
   * @param track - The track data to update.
   */
  updateTrack: (track: Partial<SimpleTrack>) => void;
  /**
   * Update the group label associated with one or more tracks (leaves remain unchanged).
   */
  updateTrackGroupName: (trackIds: string[], name: string) => void;
  /**
   * Apply a property change (currently `name`) to whatever a row derives from,
   * resolved as a {@link SourceRef}. The default implementation handles the
   * sources the animation package owns — tracks (`updateTrack`), local group
   * labels (`updateTrackGroupName`), and animatables (`updateAnimatable`) — and
   * returns `false` for sources it cannot own (`entity`, `animation`). A host
   * application can override this in its store composition to route those kinds to
   * the real source records, delegating the rest back here. Returns whether the
   * edit was applied. See {@link resolveSourceRef}.
   */
  editSource: (ref: SourceRef, patch: SourcePatch) => boolean;
  /**
   * Whether {@link editSource} would actually apply a change for this source —
   * the render-time companion to `editSource` (which mutates). The UI uses it
   * to disable rename for sources nothing handles yet, so a field never accepts
   * an edit that would no-op. Mirrors `editSource`'s routing: the default
   * reports the kinds the animation package owns; a host overrides it to report
   * the kinds it additionally supports.
   */
  canEditSource: (ref: SourceRef) => boolean;
  /**
   * Remove a keypoint from the animation.
   * @param trackId - The ID of the track.
   * @param keypointId - The ID of the keypoint to remove.
   */
  removeKeypoint: (trackId: string, keypointId: string) => void;
  /**
   * Remove multiple keypoints at once.
   * @param keypoints - An array of keypoints to remove.
   */
  removeKeypoints: (keypoints: { trackId: string; keypointId: string }[]) => void;
  /**
   * Add a track to the animation.
   * @param track - The track data to create.
   * @param animationId - The ID of the animation to add the track to.
   */
  createTrack: (track: Partial<SimpleTrack>, animatableId: string, animationId: string) => void;
  /**
   * Set multiple tracks at once, replacing existing tracks.
   * @param tracks - Record of track ID to Track
   */
  setTracks: (tracks: Record<string, SimpleTrack>) => void;
  /**
   * Remove a track from the animation.
   * @param trackId - The ID of the track to remove.
   * @param animationId - The ID of the animation to remove the track from.
   */
  removeTrack: (trackId: string, animationId: string) => void;
  /**
   * Skip to the next keyframe (optionally filter by track).
   * @param animationId - The ID of the animation.
   * @param namespaceIds - An array of namespace IDs to filter by.
   * @param trackIds - An array of track IDs to filter by.
   * @param respectBounds - Whether to respect bounds.
   */
  skipToNextKeyframe: (sourceRow: SourceRow, respectBounds?: boolean) => void;
  /**
   * Skip to the previous keyframe (optionally filter by track).
   * @param animationId - The ID of the animation.
   * @param namespaceIds - An array of namespace IDs to filter by.
   * @param trackIds - An array of track IDs to filter by.
   * @param respectBounds - Whether to respect bounds.
   */
  skipToPrevKeyframe: (sourceRow: SourceRow, respectBounds?: boolean) => void;
  /**
   * Skip to the start of the current bounds.
   */
  skipToStart: () => void;
  /**
   * Skip to the end of the current bounds.
   */
  skipToEnd: () => void;
  /**
   * Set the duration of the animation.
   * @param duration - The duration to set.
   * @param animationId - The ID of the animation to update.
   */
  updateDuration: (duration: number, animationId?: string) => void;
  /**
   * Set the frame rate of the animation.
   * @param framerate - The frame rate to set.
   */
  updateFramerate: (framerate: number) => void;
  /**
   * Set the expanded state of the sheet.
   * @param expanded - Whether the sheet is expanded.
   */
  setExpanded: (expanded: boolean) => void;
  /**
   * Set the time display mode.
   * @param mode - The time display mode to set.
   */
  setTimeDisplay: (mode: TimeDisplay) => void;
  /**
   * Starts the store's own subscriptions, which keep its source rows and its
   * derived snapshot current, after stopping any set already running. Returns
   * a function that stops this set.
   *
   * While it starts, each subscription brings its part of the state up to date
   * with a write of its own, and the snapshot is built once all of them have.
   * A host listener notified by one of those writes sees the source rows ahead
   * of the snapshot. Once it has returned, a host listener sees the snapshot
   * for the inputs it is notified of.
   */
  initAnimationSubscriptions: () => () => void;
  /**
   * Stop the subscriptions the latest `initAnimationSubscriptions` call started,
   * including their timers and queued writes. A no-op when none are running.
   */
  stopAnimationSubscriptions: () => void;
  /**
   * Add an animation to the visualized set.
   * @param animationId - The ID of the animation to visualize.
   */
  addPreview: (preview: Preview) => void;
  /**
   * Remove a preview from the animation.
   * @param evaluator - A function to evaluate which preview to remove.
   */
  removePreview: (evaluator: (preview: Preview) => boolean) => void;
  /**
   * Update a preview in the animation.
   * @param evaluator - A function to evaluate which preview to update.
   * @param preview - The preview data to update.
   */
  updatePreview: (evaluator: (preview: Preview) => boolean, preview: Partial<Preview>) => void;
  /**
   * Macro for updating/removing the hoverpoint preview.
   * @param value - The value to set for the hoverpoint preview.
   */
  updateHoverpointPreview: (value: number | null) => void;
  /**
   * Getter for the stored animation.
   * @param animationId - The ID of the animation to get.
   */
  getStorableAnimation: (animationId: string) => PersistedAnimation | StoredAnimation;
  /**
   * Getter for all stored animations.
   */
  getAnimationsToSave: () => (PersistedAnimation | StoredAnimation)[];
  /**
   * Sets or clears a control's override (`ControlOverride`): the one write
   * behind every recolour and rename of a control or of its tracks, so each
   * surface shows the same thing. A field set to `undefined` clears it. A
   * host that persists overrides replaces this to write its own record.
   */
  setControlOverride: (animatableId: string, patch: ControlOverride) => void;
  /**
   * Set the muted state of a source track. Mute is the user's per-track
   * toggle; the clip an entity plays on its devices leaves out the muted
   * tracks of its active animation instance. The "at most one track per
   * animatable can drive the rig" rule is enforced structurally by playing
   * only the entity's active animation instance — non-active instances do
   * not play regardless of mute state, so no cross-instance auto-mute
   * happens here.
   * @param sourceId - Source track id (`namespaceId/instanceId/trackId`) to update.
   * @param muted - Whether the track is muted.
   */
  setTracksMuted: (sourceIds: string | string[], muted: boolean) => void;
  /**
   * Set the visible state of source track(s). Affects canvas rendering.
   * @param sourceIds - Source track id(s) to update.
   * @param visible - Whether the track's keypoints/splines render in the canvas.
   */
  setTracksVisible: (sourceIds: string | string[], visible: boolean) => void;
  /**
   * Set the user-toggle locked state of source track(s). Prevents editing.
   * No-op for tracks whose `readonly` (document-permission) flag is true —
   * permission-locked tracks remain locked regardless of this call.
   * @param sourceIds - Source track id(s) to update.
   * @param locked - Whether the track is locked from editing.
   */
  setTracksLocked: (sourceIds: string | string[], locked: boolean) => void;
  /**
   * Set the document-permission `readonly` flag on source track(s). Used by
   * studio-side load paths to reflect the current user's edit permission;
   * unlike `setTracksLocked`, this is not user-toggleable from the editor.
   * @param sourceIds - Source track id(s) to update.
   * @param readonly - Whether the track is read-only by document permission.
   */
  setSourcesReadonly: (sourceIds: string | string[], readonly: boolean) => void;
  /**
   * Mark every track belonging to a given animation as readonly (or clear
   * the flag). Convenience over `setSourcesReadonly` for permission flips
   * coming from a per-asset subscription that doesn't know about
   * individual track ids.
   * @param animationId - Animation whose tracks should be flagged.
   * @param readonly - Whether the tracks are read-only by document permission.
   */
  setAnimationReadonly: (animationId: string, readonly: boolean) => void;
  /**
   * Set animatables in bulk, replacing existing animatables.
   * @param animatables - Record of animatable ID to AnimatableValue
   */
  setAnimatables: (animatables: Record<string, AnimatableValue>) => void;
  /**
   * Add or replace a single animatable.
   * @param animatable - Animatable to add/update
   */
  addAnimatable: (animatable: AnimatableValue) => void;
  /**
   * Update a single animatable by id.
   * @param id - Animatable id to update
   * @param animatable - Partial animatable payload
   */
  updateAnimatable: (id: string, animatable: Partial<AnimatableValue>) => void;
  /**
   * Remove a single animatable by id.
   * @param id - Animatable id to remove
   */
  removeAnimatable: (id: string) => void;
  /**
   * Set the namespaces for the animation data.
   * @param namespaces - Record of namespace ID to Namespace
   */
  setNamespaces: (namespaces: Record<string, Namespace>) => void;
  /**
   * Add or replace a single namespace entry.
   * @param namespace - Namespace to add/update
   */
  addNamespace: (namespace: Namespace) => void;
  /**
   * Set the preferences for the animation data.
   * @param preferences - The preferences to set.
   */
  setPreferences: (preferences: AnimationPreferencesPatch) => void;
  /**
   * Opens or closes the host's violation inspector (`violationListOpen`).
   * Closing it also lets go of the violation it showed in detail.
   */
  setViolationListOpen: (open: boolean) => void;
  /**
   * Shows a violation's detail in the host's inspector, opening it, or, given
   * `undefined`, goes back to the list (`inspectedViolationId`).
   */
  inspectViolation: (violationId: string | undefined) => void;
  /**
   * Update the duration of an animation.
   * @param animationId - The ID of the animation.
   * @param duration - The duration to set.
   * @param rescale - Whether to rescale the animation.
   */
  updateAnimationDuration: (animationId: string, duration: number, rescale: boolean) => void;

  /**
   * Start a drag operation anchored to the provided marker.
   */
  startDrag: (input: DragStartInput) => void;

  /**
   * Start a value-driven drag (slider-driven vertical drag).
   */
  startValueDrag: (input: ValueDragStartInput) => void;

  /**
   * Start a value drag over several tracks of one instance at one stamp, which
   * previews them together and commits them as one write.
   */
  startValueDrags: (input: ValueDragsStartInput) => void;

  /**
   * Start a handle drag and return its pairing intent measured in screen units.
   */
  startHandleDrag: (input: HandleDragStartInput) => TransitionPairing | undefined;

  /**
   * Update the active drag with pointer deltas.
   */
  updateDrag: (input: DragUpdateInput) => void;

  /**
   * Update the active value-driven drag with a new value.
   */
  updateValueDrag: (input: ValueDragUpdateInput) => void;

  /**
   * Update the active value drag with a value for each of its tracks.
   */
  updateValueDrags: (input: ValueDragsUpdateInput) => void;

  /**
   * Update the active handle drag with pointer deltas.
   */
  updateHandleDrag: (input: HandleDragUpdateInput) => void;

  /**
   * Commit the current drag operation, applying all changes.
   */
  commitDrag: () => void;

  /**
   * Commit the current value-driven drag, applying all changes.
   */
  commitValueDrag: () => void;

  /**
   * Cancel the current drag operation without applying changes.
   */
  cancelDrag: () => void;

  /**
   * Cancel the current value-driven drag without applying changes.
   */
  cancelValueDrag: () => void;
}

/**
 * Type representing the setter function for the animation store.
 */
export type AnimationStoreSetter = (
  partial:
    | (AnimationData & AnimationActions)
    | Partial<AnimationData & AnimationActions>
    | ((
        state: AnimationData & AnimationActions,
      ) => (AnimationData & AnimationActions) | Partial<AnimationData & AnimationActions>),
  replace?: false,
) => void;

/**
 * Type representing the getter function for the animation store.
 */
export type AnimationStoreGetter = () => AnimationData & AnimationActions;

export type AnimationApi = Write<
  StoreApi<AnimationData & AnimationActions>,
  StoreSubscribeWithSelector<AnimationData & AnimationActions>
>;
