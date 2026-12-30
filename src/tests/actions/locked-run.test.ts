import { expect, it, vi } from "vitest";
import type { AnimationActions, AnimationStoreGetter } from "../../store-types";
import { createTestAnimationStore } from "../../test-fixtures/animation-store-factory";
import { editsHeldWhileLocked } from "../../actions/locked-run";

/**
 * The store's actions that a locked run leaves alone. An action in neither list
 * fails the test below: whoever adds one says here whether a run holds it.
 */
const OPEN = [
  "addAnimatable",
  "addAnimation",
  "addNamespace",
  "addPreview",
  "addView",
  "canEditSource",
  "cancelBoxSelect",
  "cancelDrag",
  "cancelValueDrag",
  "clearSelection",
  "clickLine",
  "clickMarker",
  "commitBoxSelect",
  "copySelection",
  "focusSelectionInstance",
  "getAnimationsToSave",
  "getStorableAnimation",
  "initAnimationSubscriptions",
  "playerStore",
  "rangeSelectTracks",
  "removeAnimatable",
  "removePreview",
  "removeView",
  "replaceEditorViews",
  "selectAll",
  "selectAllInTracks",
  "selectTrack",
  "setActiveEditorView",
  "setActiveEntity",
  "setAnimatables",
  "setAnimationReadonly",
  "setAnimations",
  "setBoxSelectPending",
  "setEmphasis",
  "setEntityControlMode",
  "setEntityStates",
  "setExpanded",
  "setNamespaces",
  "setPreferences",
  "setSourcesReadonly",
  "setTimeDisplay",
  "setTracks",
  "setTracksLocked",
  "setTracksMuted",
  "setTracksVisible",
  "setVerticalViewport",
  "skipToEnd",
  "skipToNextKeyframe",
  "skipToPrevKeyframe",
  "skipToStart",
  "startBoxSelect",
  "stopAnimationSubscriptions",
  "toggleTrackInSelection",
  "updateAnimatable",
  "updateBoxSelect",
  "updateHoverpointPreview",
  "updateNewKeyTransitionDefaults",
  "updatePreview",
  "updateSource",
  "updateSources",
  "updateView",
  "updateViewTrackVisibility",
];

const names = Object.entries(createTestAnimationStore().getState())
  .filter(([, value]) => typeof value === "function")
  .map(([name]) => name);

/** Every action as a spy, behind the lock of a player that is `locked` or not. */
function held(locked: boolean) {
  const actions = Object.fromEntries(names.map((name) => [name, vi.fn(() => true)]));
  const get = () => ({
    playerStore: {
      getState: () => ({
        player: { running: true },
        runLock: locked ? "A robot plays" : undefined,
      }),
    },
  });
  const edits = editsHeldWhileLocked(
    actions as unknown as AnimationActions,
    get as unknown as AnimationStoreGetter,
  );
  return { actions, edits: edits as unknown as Record<string, () => unknown> };
}

it("says of each action whether a locked run holds it", () => {
  const edits = Object.keys(held(true).edits);
  expect(names.filter((name) => !edits.includes(name)).sort()).toEqual([...OPEN].sort());
});

it("runs no edit while a run is locked, and each one otherwise", () => {
  const locked = held(true);
  const open = held(false);
  for (const name of Object.keys(locked.edits)) {
    locked.edits[name]();
    expect(locked.actions[name], name).not.toHaveBeenCalled();
    open.edits[name]();
    expect(open.actions[name], name).toHaveBeenCalledOnce();
  }
  expect(locked.actions.cancelDrag).toHaveBeenCalledOnce();
  expect(locked.actions.cancelValueDrag).toHaveBeenCalledOnce();
  expect(open.actions.cancelDrag).not.toHaveBeenCalled();
});
