import { RawValue, AnimatableValue } from "@semio/data";
import { TimeDisplay } from "@semio/ui";
import { subscribeWithSelector } from "zustand/middleware";
import { produce, enableMapSet } from "immer";
import { create } from "zustand";
import type { PersistedAnimation } from "./functions/stored-animation-format";
import type { EmphasisTarget } from "./functions/emphasis";
import {
  Track,
  StoredAnimation,
  Preview,
  SourceRow,
  Namespace,
  DragUpdateInput,
  DragStartInput,
  ValueDragStartInput,
  ValueDragUpdateInput,
  ValueDragsStartInput,
  ValueDragsUpdateInput,
  HandleDragStartInput,
  HandleDragUpdateInput,
  MarkerPoint,
} from "./types";
import type { SimpleTrack, SimpleKeypoint } from "./types/data/simple-track";
import type { SourceRef, SourcePatch } from "./types";
import {
  AnimationData,
  AnimationActions,
  AnimationPreferencesPatch,
  AnimationStoreGetter,
  AnimationStoreSetter,
  AnimationApi,
  TransitionPatch,
  EditorViewState,
  EntityAnimationState,
  BoxSelectState,
} from "./store-types";
import {
  createKeypoint,
  updateKeypoint,
  removeKeypoint,
  createTrack,
  removeTrack,
  createDefaultState,
  updateTrack,
  addAnimation,
  removeAnimation,
  createDefaultAnimation,
  insertKeypointAtWorldStamp as insertKeyAtWorldStampAction,
  updateNewKeyTransitionDefaults as updateNewKeyTransitionDefaultsAction,
  updateSelectedKeyTransitions as updateSelectedKeyTransitionsAction,
  flattenSelectedKeyHandles as flattenSelectedKeyHandlesAction,
  copySelection as copySelectionAction,
  cutSelection as cutSelectionAction,
  pasteAtStamp as pasteAtStampAction,
  deleteSelection as deleteSelectionAction,
  startBoxSelect as startBoxSelectAction,
  updateBoxSelect as updateBoxSelectAction,
  cancelBoxSelect as cancelBoxSelectAction,
  commitBoxSelect as commitBoxSelectAction,
  setBoxSelectPending as setBoxSelectPendingAction,
  updateViewTrackVisibility as updateViewTrackVisibilityAction,
  setTracksMuted as setTracksMutedAction,
  setTracksVisible as setTracksVisibleAction,
  setTracksLocked as setTracksLockedAction,
  setSourcesReadonly as setSourcesReadonlyAction,
  setAnimationReadonly as setAnimationReadonlyAction,
  setPreferences as setPreferencesAction,
  addView as addViewAction,
  replaceEditorViews as replaceEditorViewsAction,
  setActiveEditorView as setActiveEditorViewAction,
  updateView as updateViewAction,
  removeView as removeViewAction,
  setVerticalViewport as setVerticalViewportAction,
  selectAll as selectAllAction,
  selectAllInTracks as selectAllInTracksAction,
  focusSelectionInstance as focusSelectionInstanceAction,
  setActiveEntity as setActiveEntityAction,
  setEntityControlMode as setEntityControlModeAction,
  setEntityStates as setEntityStatesAction,
  setEmphasis as setEmphasisAction,
  releaseEmphasis as releaseEmphasisAction,
  setLinkedEmphasis as setLinkedEmphasisAction,
  selectTrack as selectTrackAction,
  toggleTrackInSelection as toggleTrackInSelectionAction,
  rangeSelectTracks as rangeSelectTracksAction,
  skipToNextKeyframe as skipToNextKeyframeAction,
  skipToPrevKeyframe as skipToPrevKeyframeAction,
  skipToStart as skipToStartAction,
  skipToEnd as skipToEndAction,
  updateDuration as updateDurationAction,
  updateAnimationDuration as updateAnimationDurationAction,
  updateFramerate as updateFramerateAction,
  addPreview as addPreviewAction,
  removePreview as removePreviewAction,
  updatePreview as updatePreviewAction,
  updateHoverpointPreview as updateHoverpointPreviewAction,
} from "./actions";
import { clickMarkerAction, clearSelectionAction } from "./actions/click-marker";
import {
  startDrag,
  startValueDrag,
  startValueDrags,
  updateDrag,
  updateValueDrag,
  updateValueDrags,
  commitDrag,
  commitValueDrag,
  cancelDrag,
  cancelValueDrag,
  startHandleDrag,
  updateHandleDrag,
} from "./actions/drag";
import {
  computeStoredAnimation,
  computeUpdatedSources,
  controlParentId,
  findKeypointAtWorldStamp,
  getNonEditableTrackIds,
  withControlOverride,
  type ControlOverride,
} from "./functions";
import {
  updateOverallDuration,
  updateInstancedTrackSources,
  updateViewFilteredSourceRows,
  updateGlobalSources,
  updateSourceRowIds,
  createDerivedOrchestrator,
  updateActiveEntityContext,
  viewportFollow,
} from "./subscriptions";
import { View } from "./types/util/view";
import { clickLineAction } from "./actions/click-line";
import { createInternalListeners } from "./subscriptions/internal-listeners";

enableMapSet();

export const AnimationSlice = (
  set: AnimationStoreSetter,
  get: AnimationStoreGetter,
  api: AnimationApi,
) => {
  const internal = createInternalListeners(api);
  return {
    ...createDefaultState(),
    updateSource: (groupId: string, expanded?: boolean) => {
      set(
        produce((state: AnimationData) => {
          const updates = { [groupId]: { expanded } };
          state.globalSourceTree = computeUpdatedSources(state.globalSourceTree, updates);
        }),
      );
    },
    updateSources: (updates: Record<string, { expanded?: boolean }>) => {
      set(
        produce((state: AnimationData) => {
          const expansionUpdates: Record<string, { expanded?: boolean }> = {};
          Object.entries(updates).forEach(([id, update]) => {
            if (update.expanded !== undefined) {
              expansionUpdates[id] = { expanded: update.expanded };
            }
          });
          if (Object.keys(expansionUpdates).length === 0) {
            return;
          }
          state.globalSourceTree = computeUpdatedSources(state.globalSourceTree, expansionUpdates);
        }),
      );
    },
    updateViewTrackVisibility: (viewId: string, updates: Record<string, { hidden?: boolean }>) =>
      updateViewTrackVisibilityAction(set, viewId, updates),
    createNewDefaultAnimation: () => {
      set(
        produce((state: AnimationData) => {
          const defaultAnimation = createDefaultAnimation();
          addAnimation(state, defaultAnimation);
        }),
      );
    },
    setAnimatables: (animatables: Record<string, AnimatableValue>) => {
      set(
        produce((state: AnimationData): void => {
          state.animatables = animatables;
        }),
      );
    },
    addAnimatable: (animatable: AnimatableValue) => {
      set(
        produce((state: AnimationData): void => {
          state.animatables = { ...state.animatables, [animatable.id]: animatable };
        }),
      );
    },
    updateAnimatable: (id: string, animatable: Partial<AnimatableValue>) => {
      set(
        produce((state: AnimationData): void => {
          const existing = state.animatables[id];
          if (!existing) return;
          const nextAnimatable = { ...existing, ...animatable, id } as AnimatableValue;
          state.animatables = {
            ...state.animatables,
            [id]: nextAnimatable,
          };
        }),
      );
    },
    removeAnimatable: (id: string) => {
      set(
        produce((state: AnimationData): void => {
          if (!(id in state.animatables)) return;
          const { [id]: _, ...rest } = state.animatables;
          state.animatables = rest;
        }),
      );
    },
    setNamespaces: (namespaces: Record<string, Namespace>) => {
      set(
        produce((state: AnimationData): void => {
          state.namespaces = namespaces;
        }),
      );
    },
    addNamespace: (namespace: Namespace) => {
      set(
        produce((state: AnimationData): void => {
          state.namespaces[namespace.id] = namespace;
        }),
      );
    },
    updateKeypoint: (trackId: string, keypoint: Partial<SimpleKeypoint>, canMerge?: boolean) => {
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      if (nonEditableIds.has(trackId)) return;
      set(
        produce((state: AnimationData): void => {
          updateKeypoint(state, trackId, keypoint, canMerge);
        }),
      );
    },
    updateKeypoints: (
      keypoints: { trackId: string; keypoint: Partial<SimpleKeypoint> }[],
      canMerge?: boolean,
    ) => {
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      const writable = keypoints.filter(({ trackId }) => !nonEditableIds.has(trackId));
      if (writable.length === 0) return;
      set(
        produce((state: AnimationData): void => {
          writable.forEach(({ trackId, keypoint }) => {
            updateKeypoint(state, trackId, keypoint, canMerge);
          });
        }),
      );
    },
    addView: (view: Partial<View> & { id: string }) => addViewAction(set, view),
    replaceEditorViews: (next: EditorViewState) => replaceEditorViewsAction(set, next),
    setActiveEditorView: (viewId: string) => setActiveEditorViewAction(set, viewId),
    updateView: (viewId: string, view: Partial<View>) => updateViewAction(set, viewId, view),
    removeView: (viewId: string) => removeViewAction(set, viewId),
    setVerticalViewport: (viewId: string, viewport: { top: number; bottom: number } | undefined) =>
      setVerticalViewportAction(set, viewId, viewport),
    addAnimation: (animation: StoredAnimation | PersistedAnimation) => {
      set(
        produce((state: AnimationData): void => {
          addAnimation(state, animation);
        }),
      );
    },
    setAnimations: (animations: Record<string, StoredAnimation | PersistedAnimation>) => {
      set(
        produce((state: AnimationData): void => {
          // Clear existing animations
          state.animations = {};
          // Add all animations
          Object.values(animations).forEach((animation) => {
            addAnimation(state, animation);
          });
        }),
      );
    },
    updateNewKeyTransitionDefaults: (patch: TransitionPatch) => {
      set(
        produce((state: AnimationData): void => {
          updateNewKeyTransitionDefaultsAction(state, patch);
        }),
      );
    },
    updateSelectedKeyTransitions: (patch: TransitionPatch) => {
      // Coarse short-circuit: when every selected track is non-editable
      // there's nothing to do, so skip the produce entirely. The action
      // itself filters per-context on `nonEditableIds` so mixed
      // selections (some readonly, some writable — possible when
      // permissions change mid-session) only mutate the writable ones.
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      const selected = get().selectionState.keypoints;
      const anyEditable = Array.from(selected.keys()).some((id) => !nonEditableIds.has(id));
      if (!anyEditable) return;
      set(
        produce((state: AnimationData): void => {
          updateSelectedKeyTransitionsAction(state, patch);
        }),
      );
    },
    flattenSelectedKeyHandles: () => {
      // Same coarse short-circuit as updateSelectedKeyTransitions — skip
      // the produce when every selected track is non-editable. Per-context
      // readonly filtering happens inside the action.
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      const selected = get().selectionState.keypoints;
      const anyEditable = Array.from(selected.keys()).some((id) => !nonEditableIds.has(id));
      if (!anyEditable) return;
      set(
        produce((state: AnimationData): void => {
          flattenSelectedKeyHandlesAction(state);
        }),
      );
    },
    removeAnimation: (animationId: string, removeTracks = true) => {
      set(
        produce((state: AnimationData): void => {
          removeAnimation(state, animationId, removeTracks);
        }),
      );
    },
    createKeypoint: (trackId: string, point: Partial<SimpleKeypoint>) => {
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      if (nonEditableIds.has(trackId)) return;
      set(
        produce((state: AnimationData): void => {
          createKeypoint(state, trackId, point);
        }),
      );
    },
    createKeypoints: (keypoints: { trackId: string; keypoint: Partial<SimpleKeypoint> }[]) => {
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      const writable = keypoints.filter(({ trackId }) => !nonEditableIds.has(trackId));
      if (writable.length === 0) return;
      set(
        produce((state: AnimationData): void => {
          writable.forEach(({ trackId, keypoint }) => {
            createKeypoint(state, trackId, keypoint);
          });
        }),
      );
    },
    updateTrack: (track: Partial<SimpleTrack>) => {
      if (track.id) {
        const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
        if (nonEditableIds.has(track.id)) return;
      }
      set(
        produce((state: AnimationData) => {
          updateTrack(state, track);
          if (track.id) {
            state.tracksRevision = (state.tracksRevision ?? 0) + 1;
          }
        }),
      );
    },
    updateTrackGroupName: (trackIds: string[], name: string) => {
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      const writable = trackIds.filter((id) => !nonEditableIds.has(id));
      if (writable.length === 0) return;
      set(
        produce((state: AnimationData) => {
          const nextTracks = { ...state.tracks };
          writable.forEach((id) => {
            const existing = nextTracks[id];
            if (existing) {
              nextTracks[id] = { ...existing, groupName: name };
            }
          });
          state.tracks = nextTracks;
          state.tracksRevision = (state.tracksRevision ?? 0) + 1;
        }),
      );
    },
    editSource: (ref: SourceRef, patch: SourcePatch) => {
      // Default implementation: handle only the sources the animation package
      // owns. A host (studio) overrides editSource in its store composition to
      // route `entity`/`animation` to the real source records and delegates the
      // remaining kinds back here. See store-types `editSource` docs.
      if (patch.name === undefined) return false;
      const name = patch.name;
      switch (ref.kind) {
        case "track": {
          // A track and its control are one thing to a person, and the
          // control's name leads the track's own, so a track's rename names
          // its control. A track of no control keeps its own name.
          const animatableId = get().tracks[ref.trackId]?.animatableId;
          if (animatableId) get().setControlOverride(animatableId, { name });
          else get().updateTrack({ id: ref.trackId, name });
          return true;
        }
        case "trackGroup": {
          // Likewise a group of one control's axis tracks names that control;
          // any other grouping keeps the group name its tracks store.
          const parents = new Set(
            ref.trackIds.map((id) => {
              const animatableId = get().tracks[id]?.animatableId;
              return animatableId ? controlParentId(animatableId) : undefined;
            }),
          );
          const [parent] = parents;
          if (parents.size === 1 && parent) get().setControlOverride(parent, { name });
          else get().updateTrackGroupName(ref.trackIds, name);
          return true;
        }
        case "animatable":
          // A control's name is an override, which every surface reads ahead
          // of the model's name and of the group name a track stores, so the
          // model and the animation stay as their authors left them.
          get().setControlOverride(ref.animatableId, { name });
          return true;
        case "entity":
        case "animation":
          return false;
        default:
          return false;
      }
    },
    canEditSource: (ref: SourceRef) => {
      // Mirror editSource's routing: report only the kinds the animation
      // package owns. A host overrides this to report the kinds it adds
      // (e.g. studio adds `entity`). Keep in sync with editSource above.
      switch (ref.kind) {
        case "track":
        case "trackGroup":
        case "animatable":
          return true;
        default:
          return false;
      }
    },
    removeKeypoint: (trackId: string, keypointId: string) => {
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      if (nonEditableIds.has(trackId)) return;
      set(
        produce((state: AnimationData): void => {
          removeKeypoint(state, trackId, keypointId);
        }),
      );
    },
    removeKeypoints: (keypoints: { trackId: string; keypointId: string }[]) => {
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      const writable = keypoints.filter((k) => !nonEditableIds.has(k.trackId));
      if (writable.length === 0) return;
      set(
        produce((state: AnimationData): void => {
          writable.forEach(({ trackId, keypointId }) => {
            removeKeypoint(state, trackId, keypointId);
          });
        }),
      );
    },
    createTrack: (track: Partial<SimpleTrack>, animatableId: string, animationId: string) => {
      // Document-permission gate at the action level so any caller (UI,
      // future programmatic paths) can't silently mutate a readonly
      // animation. The new track doesn't exist yet, so the per-track
      // `nonEditableIds` check used by keypoint actions can't apply
      // here — consult the animation-level map maintained by
      // `setAnimationReadonly`.
      if (get().readonlyAnimations[animationId]) {
        // Surfaces caller bugs: hitting this branch means a UI gate
        // failed to disable the action. Telemetry will replace this with
        // a structured event when the PostHog wiring lands.
        console.warn(
          `[animation] createTrack blocked: animation ${animationId} is readonly (animatable=${animatableId})`,
        );
        return;
      }
      set(
        produce((state: AnimationData): void => {
          createTrack(state, animatableId, animationId, track);
          state.tracksRevision = (state.tracksRevision ?? 0) + 1;
        }),
      );
    },
    setTracks: (tracks: Record<string, Track<RawValue>>) => {
      set(
        produce((state: AnimationData): void => {
          state.tracks = tracks as Record<string, SimpleTrack>;
          state.tracksRevision = (state.tracksRevision ?? 0) + 1;
        }),
      );
    },
    removeTrack: (trackId: string, animationId: string) => {
      // Gate on both the per-track readonly flag (the track itself was
      // marked non-editable) AND the animation-level map (the parent
      // animation is fully readonly — covers the empty-animation race
      // where the per-track flag hasn't propagated yet).
      if (get().readonlyAnimations[animationId]) {
        console.warn(
          `[animation] removeTrack blocked: animation ${animationId} is readonly (track=${trackId})`,
        );
        return;
      }
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      if (nonEditableIds.has(trackId)) {
        console.warn(
          `[animation] removeTrack blocked: track ${trackId} is non-editable (locked or readonly)`,
        );
        return;
      }
      set(
        produce((state: AnimationData) => {
          removeTrack(state, animationId, trackId);
          state.tracksRevision = (state.tracksRevision ?? 0) + 1;
        }),
      );
    },
    skipToNextKeyframe: (sourceRow: SourceRow, respectBounds?: boolean) =>
      skipToNextKeyframeAction(get, sourceRow, respectBounds),
    skipToPrevKeyframe: (sourceRow: SourceRow, respectBounds?: boolean) =>
      skipToPrevKeyframeAction(get, sourceRow, respectBounds),
    skipToStart: () => skipToStartAction(get),
    skipToEnd: () => skipToEndAction(get),
    updateDuration: (duration: number) => updateDurationAction(set, get, duration),
    updateAnimationDuration: (animationId: string, duration: number, rescale: boolean) =>
      updateAnimationDurationAction(set, animationId, duration, rescale),
    updateFramerate: (framerate: number) => updateFramerateAction(set, framerate),
    setExpanded: (expanded: boolean) => {
      set({ expanded });
    },
    setTimeDisplay: (timeDisplay: TimeDisplay) => {
      set({ timeDisplay });
    },
    getStorableAnimation: (animationId: string) => {
      const state = get();
      const stored = computeStoredAnimation(state.animations[animationId], state.tracks);
      return stored;
    },
    getAnimationsToSave: (): (PersistedAnimation | StoredAnimation)[] => {
      const state = get();
      return Object.keys(state.animations).map((animationId) =>
        state.getStorableAnimation(animationId),
      );
    },
    insertKeypointAtWorldStamp: (trackId: string, worldStamp: number, instanceId: string) => {
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      if (nonEditableIds.has(trackId)) return;
      set(
        produce((state: AnimationData) => {
          insertKeyAtWorldStampAction(state, trackId, worldStamp, instanceId);
        }),
      );
    },
    insertKeypointsAtWorldStamp: (
      inserts: { trackId: string; instanceId: string }[],
      worldStamp: number,
    ) => {
      const { nonEditableIds } = getNonEditableTrackIds(get().instancedTrackSources);
      const currentState = get();
      // Skip read-only tracks and any track that already has a key at this
      // stamp — re-inserting would stack a duplicate key at the same time
      // (e.g. pressing the add-key shortcut repeatedly at one playhead).
      const writable = inserts.filter(
        (entry) =>
          !nonEditableIds.has(entry.trackId) &&
          !findKeypointAtWorldStamp(currentState, entry, worldStamp),
      );
      if (writable.length === 0) return;
      // Single set() so a multi-track insertion is ONE atomic, undoable edit
      // (mirrors removeKeypoints). Inserting per-track via separate set()s would
      // split into multiple history entries — undo would peel them off one by one.
      set(
        produce((state: AnimationData) => {
          writable.forEach(({ trackId, instanceId }) => {
            insertKeyAtWorldStampAction(state, trackId, worldStamp, instanceId);
          });
        }),
      );
    },
    initAnimationSubscriptions: () => {
      // Stop the set already running. Its cleanup clears the handle itself.
      const existingCleanup = (api as any).__derivedCleanup as (() => void) | undefined;
      if (typeof existingCleanup === "function") existingCleanup();
      // Stopping it can run a provider's unsubscribe, which may have started
      // a set of its own. That set is current, so it is the one this call
      // answers with: starting another would leave it running with no handle.
      const startedMeanwhile = (api as any).__derivedCleanup as (() => void) | undefined;
      if (typeof startedMeanwhile === "function") return startedMeanwhile;

      // The derived orchestrator's listener runs after the other
      // subscriptions in every notification, so it builds the snapshot once
      // they have all answered a write.
      const derived = createDerivedOrchestrator(internal.api, set, get);
      const unsubs = [
        ...[
          viewportFollow,
          updateOverallDuration,
          updateInstancedTrackSources,
          updateGlobalSources,
          updateSourceRowIds,
          updateViewFilteredSourceRows,
          updateActiveEntityContext,
        ].map((fn) => fn(internal.api, set, get)),
        internal.api.subscribe(derived.writeSettled),
        derived.stop,
      ];

      // A cleanup stops only the set it was returned for, once. A later call
      // runs it before starting its own set, which spends the handle: running
      // it again must not stop the newer set's work, and
      // `stopAnimationSubscriptions` is how a host stops whatever is current.
      let active = true;
      const cleanup = () => {
        if (!active) return;
        active = false;
        // Stops being current before anything it stops runs: a provider's
        // release may start the subscriptions again, and that start must
        // find no set running, not this one. While active it is the current
        // handle: every later start spends the current one before it
        // installs its own.
        (api as any).__derivedCleanup = undefined;
        unsubs.forEach((unsub) => unsub());
      };
      // Installed before the first build: a provider or listener that build
      // calls may stop the store or start it again, and either must find
      // this set current.
      (api as any).__derivedCleanup = cleanup;
      try {
        derived.start();
      } catch (error) {
        // No handle reaches the caller, so nothing else could stop this set.
        cleanup();
        throw error;
      }
      return cleanup;
    },
    stopAnimationSubscriptions: () => {
      const current = (api as any).__derivedCleanup as (() => void) | undefined;
      if (typeof current === "function") current();
    },
    /**
     * Handle marker click with various modifier key behaviors for selection.
     *
     * Selection behaviors:
     * 1. A plain click replaces the current selection and sets the clicked marker as the reference.
     * 2. Ctrl/Cmd-click toggles a marker in the selection (cross-row allowed) and, when adding, updates the reference to that marker.
     * 3. Shift-click within the reference row selects the range between the anchor and clicked markers without updating the reference.
     * 4. Shift-click in any other row behaves like a plain click (replaces selection and moves the reference).
     * 5. If Ctrl/Cmd-click removes the reference marker, the reference is cleared until another marker is explicitly clicked.
     *
     * @param clickedPoints - Selection points for the marker (pre-filtered for selectable).
     * @param rowId - The source row containing the marker.
     * @param markerId - The marker identifier within the row.
     * @param shift - Whether shift key is held.
     * @param mod - Whether mod key (Cmd on Mac, Ctrl on PC) is held.
     */
    clickMarker: (
      clickedPoints: MarkerPoint[],
      rowId: string,
      markerId: string,
      shift?: boolean,
      mod?: boolean,
    ) => {
      set((state: AnimationData) => {
        const result = clickMarkerAction(state, clickedPoints, rowId, markerId, shift, mod);
        return {
          ...state,
          ...result,
        };
      });
    },
    clickLine: (rowId: string, segmentId: string, shift?: boolean, mod?: boolean) => {
      set((state: AnimationData) => {
        const result = clickLineAction(state, rowId, segmentId, shift, mod);
        return {
          ...state,
          ...result,
        };
      });
    },
    clearSelection: () => {
      set((state: AnimationData) => clearSelectionAction(state));
    },
    copySelection: () => copySelectionAction(set, get),
    cutSelection: () => cutSelectionAction(set, get),
    pasteAtStamp: (worldStamp: number) => pasteAtStampAction(set, get, worldStamp),
    deleteSelection: () => deleteSelectionAction(set, get),
    selectAll: () => selectAllAction(set),
    selectAllInTracks: (trackKeys: string[]) => selectAllInTracksAction(set, trackKeys),
    focusSelectionInstance: (instanceId: string) =>
      focusSelectionInstanceAction(set, get, instanceId),
    setActiveEntity: (entityId: string | null) => setActiveEntityAction(set, get, entityId),
    setEntityControlMode: (entityId: string, mode: "direct" | "animation", instanceId?: string) =>
      setEntityControlModeAction(set, get, entityId, mode, instanceId),
    setEntityStates: (states: Record<string, EntityAnimationState>) =>
      setEntityStatesAction(set, states),
    setEmphasis: (rowId: string | null, targets?: readonly EmphasisTarget[]) =>
      setEmphasisAction(set, rowId, targets),
    releaseEmphasis: (rowId: string) => releaseEmphasisAction(set, rowId),
    setLinkedEmphasis: (targets: readonly EmphasisTarget[]) =>
      setLinkedEmphasisAction(set, targets),
    selectTrack: (rowId: string, trackIds: string[]) => selectTrackAction(set, rowId, trackIds),
    toggleTrackInSelection: (rowId: string, trackIds: string[]) =>
      toggleTrackInSelectionAction(set, rowId, trackIds),
    rangeSelectTracks: (fromRowId: string, toRowId: string) =>
      rangeSelectTracksAction(set, fromRowId, toRowId),
    startBoxSelect: (boxState: BoxSelectState) => startBoxSelectAction(set, get, boxState),
    updateBoxSelect: (currentStamp: number, currentY: number) =>
      updateBoxSelectAction(set, get, currentStamp, currentY),
    cancelBoxSelect: () => cancelBoxSelectAction(set, get),
    commitBoxSelect: () => commitBoxSelectAction(set),
    setBoxSelectPending: (pending: boolean) => setBoxSelectPendingAction(set, pending),
    addPreview: (preview: Preview) => addPreviewAction(set, preview),
    removePreview: (evaluator: (preview: Preview) => boolean) =>
      removePreviewAction(set, evaluator),
    updatePreview: (evaluator: (preview: Preview) => boolean, preview: Partial<Preview>) =>
      updatePreviewAction(set, evaluator, preview),
    updateHoverpointPreview: (value: number | null) => updateHoverpointPreviewAction(set, value),
    setControlOverride: (animatableId: string, patch: ControlOverride) =>
      set({
        controlOverrides: withControlOverride(get().controlOverrides, animatableId, patch),
      }),
    setTracksMuted: (sourceIds: string | string[], muted: boolean) =>
      setTracksMutedAction(set, sourceIds, muted),
    setTracksVisible: (sourceIds: string | string[], visible: boolean) =>
      setTracksVisibleAction(set, sourceIds, visible),
    setTracksLocked: (sourceIds: string | string[], locked: boolean) =>
      setTracksLockedAction(set, get, sourceIds, locked),
    setSourcesReadonly: (sourceIds: string | string[], readonly: boolean) =>
      setSourcesReadonlyAction(set, get, sourceIds, readonly),
    setAnimationReadonly: (animationId: string, readonly: boolean) =>
      setAnimationReadonlyAction(set, get, animationId, readonly),
    setPreferences: (preferences: AnimationPreferencesPatch) =>
      setPreferencesAction(set, preferences),
    setViolationListOpen: (open: boolean) =>
      set(
        open
          ? { violationListOpen: true }
          : { violationListOpen: false, inspectedViolationId: undefined },
      ),
    inspectViolation: (violationId: string | undefined) =>
      set(
        violationId === undefined
          ? { inspectedViolationId: undefined }
          : { inspectedViolationId: violationId, violationListOpen: true },
      ),

    // Drag actions - ID-based with instance validation
    startDrag: (input: DragStartInput) => {
      set(
        produce((state: AnimationData): void => {
          // Cancel any in-progress box-select — keypoint drag takes priority.
          // Restore the selection snapshot from before the box-select started.
          if (state.boxSelectState) {
            state.selectionState.keypoints = state.boxSelectState.initialKeypoints;
            state.boxSelectState = null;
          }
          startDrag(state, input);
        }),
      );
    },
    startValueDrag: (input: ValueDragStartInput) => {
      set(
        produce((state: AnimationData): void => {
          if (state.boxSelectState) {
            state.selectionState.keypoints = state.boxSelectState.initialKeypoints;
            state.boxSelectState = null;
          }
          startValueDrag(state, input);
        }),
      );
    },
    startValueDrags: (input: ValueDragsStartInput) => {
      set(
        produce((state: AnimationData): void => {
          if (state.boxSelectState) {
            state.selectionState.keypoints = state.boxSelectState.initialKeypoints;
            state.boxSelectState = null;
          }
          startValueDrags(state, input);
        }),
      );
    },
    startHandleDrag: (input: HandleDragStartInput) => {
      set(
        produce((state: AnimationData): void => {
          if (state.boxSelectState) {
            state.selectionState.keypoints = state.boxSelectState.initialKeypoints;
            state.boxSelectState = null;
          }
          startHandleDrag(state, input);
        }),
      );
      return get().dragState?.handleAnchor?.basePairing;
    },
    updateDrag: (input: DragUpdateInput) => {
      set(
        produce((state: AnimationData): void => {
          updateDrag(state, input);
        }),
      );
    },
    updateValueDrag: (input: ValueDragUpdateInput) => {
      set(
        produce((state: AnimationData): void => {
          updateValueDrag(state, input);
        }),
      );
    },
    updateValueDrags: (input: ValueDragsUpdateInput) => {
      set(
        produce((state: AnimationData): void => {
          updateValueDrags(state, input);
        }),
      );
    },
    updateHandleDrag: (input: HandleDragUpdateInput) => {
      set(
        produce((state: AnimationData): void => {
          updateHandleDrag(state, input);
        }),
      );
    },
    commitDrag: () => {
      set(
        produce((state: AnimationData): void => {
          commitDrag(state);
        }),
      );
    },
    commitValueDrag: () => {
      set(
        produce((state: AnimationData): void => {
          commitValueDrag(state);
        }),
      );
    },
    cancelDrag: () => {
      set(
        produce((state: AnimationData): void => {
          cancelDrag(state);
        }),
      );
    },
    cancelValueDrag: () => {
      set(
        produce((state: AnimationData): void => {
          cancelValueDrag(state);
        }),
      );
    },
  };
};

export const useDefaultAnimationStore = create<AnimationData & AnimationActions>()(
  subscribeWithSelector((set, get, api) => ({
    ...AnimationSlice(set, get, api),
  })),
);

// Subscriptions on `useDefaultAnimationStore` are opt-in: initialised at module
// load, they would run for a store most pages never render. Standalone
// consumers that fall back to `useDefaultAnimationStore` (currently only
// `AnimationSheet`) call `initAnimationSubscriptions()` themselves on mount.

export function createAnimationStore(initial?: Partial<AnimationData>): AnimationStore {
  const store = create<AnimationData & AnimationActions>()(
    subscribeWithSelector((set, get, api) => {
      const slice = AnimationSlice(set, get, api);
      const mergedNewKeyDefaults = initial?.preferences?.newKeyDefaults
        ? {
            ...slice.preferences.newKeyDefaults,
            ...initial.preferences.newKeyDefaults,
            transitions: {
              ...slice.preferences.newKeyDefaults.transitions,
              ...initial.preferences.newKeyDefaults.transitions,
            },
          }
        : slice.preferences.newKeyDefaults;

      return {
        ...slice,
        ...initial,
        preferences: {
          ...slice.preferences,
          ...(initial?.preferences ?? {}),
          newKeyDefaults: mergedNewKeyDefaults,
        },
      };
    }),
  );
  store.getState().initAnimationSubscriptions();
  return store;
}

export type AnimationStore = typeof useDefaultAnimationStore;
