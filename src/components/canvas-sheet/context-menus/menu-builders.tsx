import { ReactNode } from "react";
import { useStore } from "zustand";
import { NestedSeparator, type CanvasContextMenuContext, TimeDisplay } from "@semio/ui";
import type { AnimationData, AnimationActions } from "../../../store-types";
import {
  findKeypointAtWorldStamp,
  resolveKeyTargets,
  type KeyMenuContext,
} from "../../../functions/key-edit-targets";
import { runLockOf, type PlayerStore } from "../../../player/player-store";
import { fitViewportToBounds, requestVerticalFit } from "../../../viewport-state";
import { AnimationActionsSection, type PlayerMenuActions } from "./animation-actions";
import { SelectionActionsSection } from "./selection-actions";
import { EditActionsSection } from "./edit-actions";
import { KeyEditActionsSection } from "./key-edit-actions";
import { KeyContextMenu } from "./key-actions";
import { AxisSettingsSection } from "./axis-settings";
import { ZoomActionsSection } from "./zoom-actions";

type AnimationStore = AnimationData & AnimationActions;

/**
 * Reads current animation store state imperatively.
 * Used by menu builders which are called at right-click time (inside the context tree)
 * to capture state before the content is portaled outside the tree.
 */
function getAnimationState(store: any): AnimationStore {
  return store.getState();
}

/** The "Animation" section's commands, on the store's player as it is when each is chosen. */
function playerMenuActions(animationStore: any): Omit<PlayerMenuActions, "runLock"> {
  const player = () => getAnimationState(animationStore).playerStore.getState();
  return {
    onMovePlayhead: (worldStamp) => player().resetPlayer(worldStamp),
    onMoveBound: (bound, worldStamp) => player().updatePlayerBound(bound, worldStamp),
  };
}

/**
 * Menu items that follow the lock on the player's run for as long as the menu is
 * open. The player is passed in because this renders outside the providers.
 */
function WithRunLock({
  animationStore,
  children,
}: {
  animationStore: any;
  children: (runLock: string | undefined) => ReactNode;
}): ReactNode {
  const playerStore: PlayerStore = getAnimationState(animationStore).playerStore;
  return children(useStore(playerStore, runLockOf));
}

/** Context menu items for the tracks area and timeline. */
export function buildTrackMenuItems(
  ctx: CanvasContextMenuContext,
  animationStore: any,
  /** Optional explicit track keys for targeted Select All (from per-row context menu). */
  trackKeys?: string[],
  /** Context for clicked-time Add/Remove Key (spline=selection, non-spline=row). */
  keyContext?: KeyMenuContext,
): ReactNode {
  const state = getAnimationState(animationStore);
  const hasSelection = state.selectionState.keypoints.size > 0;
  const hasClipboard = state.clipboard !== null;
  const playerActions = playerMenuActions(animationStore);

  const handleCopy = () => getAnimationState(animationStore).copySelection();
  const handleCut = () => getAnimationState(animationStore).cutSelection();
  const handlePaste = (worldStamp: number) =>
    getAnimationState(animationStore).pasteAtStamp(worldStamp);
  const handleDelete = () => getAnimationState(animationStore).deleteSelection();
  const handleSelectAll = () => getAnimationState(animationStore).selectAll();
  const handleSelectAllInTrack = trackKeys
    ? () => getAnimationState(animationStore).selectAllInTracks(trackKeys)
    : undefined;
  const handleDeselectAll = () => getAnimationState(animationStore).clearSelection();

  // Add/Remove Key at the clicked time. Per the rules: only the time (x) is
  // used — `insertKeypointAtWorldStamp` samples the spline value at that time.
  const worldStamp = ctx.worldPosition[0];
  const keyTargets = resolveKeyTargets(state, keyContext);
  const existingKeyIds = keyTargets.map((t) => findKeypointAtWorldStamp(state, t, worldStamp));
  const anyHasKey = existingKeyIds.some(Boolean);
  const allHaveKey = keyTargets.length > 0 && existingKeyIds.every(Boolean);
  // Add unless every target already has a key here; Remove if any does. Both can
  // be enabled when only some targets have a key (partial selection).
  const addEnabled = keyTargets.length > 0 && !allHaveKey;
  const removeEnabled = anyHasKey;

  const handleAddKey = () => {
    const s = getAnimationState(animationStore);
    const targets = resolveKeyTargets(s, keyContext).filter(
      (t) => !findKeypointAtWorldStamp(s, t, worldStamp),
    );
    if (targets.length > 0) s.insertKeypointsAtWorldStamp(targets, worldStamp);
  };
  const handleRemoveKey = () => {
    const s = getAnimationState(animationStore);
    const keypoints = resolveKeyTargets(s, keyContext)
      .map((t) => {
        const keypointId = findKeypointAtWorldStamp(s, t, worldStamp);
        return keypointId ? { trackId: t.trackId, keypointId } : null;
      })
      .filter((k): k is { trackId: string; keypointId: string } => k !== null);
    if (keypoints.length > 0) s.removeKeypoints(keypoints);
  };

  return (
    <WithRunLock animationStore={animationStore}>
      {(runLock) => (
        <>
          <EditActionsSection
            ctx={ctx}
            hasSelection={hasSelection}
            hasClipboard={hasClipboard}
            runLock={runLock}
            onCut={handleCut}
            onCopy={handleCopy}
            onPaste={handlePaste}
            onDelete={handleDelete}
          />
          <NestedSeparator />
          <SelectionActionsSection
            hasSelection={hasSelection}
            hasTrackContext={!!trackKeys}
            onSelectAll={handleSelectAll}
            onSelectAllInTrack={handleSelectAllInTrack}
            onDeselectAll={handleDeselectAll}
          />
          <NestedSeparator />
          <KeyEditActionsSection
            addEnabled={addEnabled}
            removeEnabled={removeEnabled}
            runLock={runLock}
            onAddKey={handleAddKey}
            onRemoveKey={handleRemoveKey}
          />
          <NestedSeparator />
          <AnimationActionsSection ctx={ctx} {...playerActions} runLock={runLock} />
        </>
      )}
    </WithRunLock>
  );
}

/** Context menu items for the ruler. */
export function buildRulerMenuItems(
  ctx: CanvasContextMenuContext,
  animationStore: any,
  timeDisplay: TimeDisplay,
  setTimeDisplay: (v: TimeDisplay) => void,
): ReactNode {
  return (
    <>
      <WithRunLock animationStore={animationStore}>
        {(runLock) => (
          <AnimationActionsSection
            ctx={ctx}
            {...playerMenuActions(animationStore)}
            runLock={runLock}
          />
        )}
      </WithRunLock>
      <NestedSeparator />
      <AxisSettingsSection timeDisplay={timeDisplay} setTimeDisplay={setTimeDisplay} />
    </>
  );
}

/** Context menu items for the minimap. */
export function buildMinimapMenuItems(
  ctx: CanvasContextMenuContext,
  animationStore: any,
): ReactNode {
  const handleFitToViewport = () => {
    const { playerStore } = getAnimationState(animationStore);
    fitViewportToBounds(playerStore.getState().player.bounds);
    requestVerticalFit();
  };

  return (
    <>
      <WithRunLock animationStore={animationStore}>
        {(runLock) => (
          <AnimationActionsSection
            ctx={ctx}
            {...playerMenuActions(animationStore)}
            runLock={runLock}
          />
        )}
      </WithRunLock>
      <NestedSeparator />
      <ZoomActionsSection onFitToViewport={handleFitToViewport} />
    </>
  );
}

/** Context menu items for right-clicking a specific keypoint. */
export function buildKeyMenuItems(
  ctx: CanvasContextMenuContext,
  animationStore: any,
  /** Track keys for the right-clicked marker. Used as the fallback scope for
   * "Select All in Track" when no selection exists. */
  trackKeys?: string[],
): ReactNode {
  const state = getAnimationState(animationStore);
  const hasClipboard = state.clipboard !== null;
  const hasSelection = state.selectionState.keypoints.size > 0;

  // Scope for "Select All in Track(s)": match the convention used by
  // Cut/Copy/Delete (selection-centric). When a multi-track selection
  // exists, widen the scope to every track represented in it; otherwise
  // fall back to the right-clicked marker's tracks. This makes the
  // operation match user intent when working with a cross-track selection
  // ("expand the current scope") instead of silently collapsing it.
  //
  // The `ids.size > 0` filter exists because the selection map can carry
  // track-key entries with empty Sets — that's the post-state of a
  // partial-clear (e.g. deselecting the last key in a track without
  // pruning the entry). Counting those as "represented" would widen the
  // scope to ghost tracks.
  const selectionTrackKeys = [...state.selectionState.keypoints.entries()]
    .filter(([, ids]) => ids.size > 0)
    .map(([trackKey]) => trackKey);
  const effectiveTrackKeys = selectionTrackKeys.length > 0 ? selectionTrackKeys : trackKeys;
  const selectAllInTrackLabel =
    (effectiveTrackKeys?.length ?? 0) > 1 ? "Select All in Tracks" : "Select All in Track";

  const handleSelectAll = () => getAnimationState(animationStore).selectAll();
  const handleSelectAllInTrack = effectiveTrackKeys
    ? () => getAnimationState(animationStore).selectAllInTracks(effectiveTrackKeys)
    : () => getAnimationState(animationStore).selectAll();
  const handleDeselectAll = () => getAnimationState(animationStore).clearSelection();
  const handleCopy = () => getAnimationState(animationStore).copySelection();
  const handleCut = () => getAnimationState(animationStore).cutSelection();
  const handlePaste = (worldStamp: number) =>
    getAnimationState(animationStore).pasteAtStamp(worldStamp);
  const handleDelete = () => getAnimationState(animationStore).deleteSelection();
  const handleFlattenHandles = () => getAnimationState(animationStore).flattenSelectedKeyHandles();

  return (
    <WithRunLock animationStore={animationStore}>
      {(runLock) => (
        <KeyContextMenu
          ctx={ctx}
          hasClipboard={hasClipboard}
          hasSelection={hasSelection}
          onSelectAll={handleSelectAll}
          onSelectAllInTrack={handleSelectAllInTrack}
          selectAllInTrackLabel={selectAllInTrackLabel}
          onDeselectAll={handleDeselectAll}
          onCut={handleCut}
          onCopy={handleCopy}
          onPaste={handlePaste}
          onDelete={handleDelete}
          onFlattenHandles={handleFlattenHandles}
          playerActions={{ ...playerMenuActions(animationStore), runLock }}
        />
      )}
    </WithRunLock>
  );
}
