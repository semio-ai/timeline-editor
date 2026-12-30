/**
 * Playback gate on selection actions: tests that setEntityControlMode and
 * focusSelectionInstance respect the "no swapping which animation instance
 * drives an entity during playback" rule. The rig must not retarget
 * mid-frame; user must pause to change the entity↔instance pairing.
 *
 * focusSelectionInstance is a partial gate — selection focus still updates
 * during playback (so the user can inspect a different instance's
 * keypoints) but the entityStates mutation is skipped.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { namespaceEntity } from "@semio/data";
import {
  INSTANCE_IDS,
  NAMESPACE_IDS,
  createTestAnimationStore,
} from "../../test-fixtures/animation-store-factory";
import type { AnimationStore } from "../../store";
import { PlayerDirection } from "../../player/player";
import { corpusSteps, createCorpusStore } from "../derived/parity/edit-corpus";
import { flushMicrotasks } from "../utils/flush-microtasks";

/**
 * Lie to the gate about the store's player without moving it, so nothing that
 * follows the player reacts — irrelevant to what we're testing.
 */
const withPlayerRunning = (store: AnimationStore, running: boolean, fn: () => void): void => {
  const player = store.getState().playerStore;
  const realState = player.getState();
  const spy = vi
    .spyOn(player, "getState")
    .mockReturnValue({ ...realState, player: { ...realState.player, running } });
  try {
    fn();
  } finally {
    spy.mockRestore();
  }
};

describe("selection actions playback gate", () => {
  let store: AnimationStore;
  let cleanup: (() => void) | undefined;
  const entityId = namespaceEntity(NAMESPACE_IDS.ALPHA);

  beforeEach(async () => {
    store = createTestAnimationStore({
      includeNamespaceA: true,
      includeNamespaceB: false,
      activeInstance: INSTANCE_IDS.ALPHA_SHARED,
    });
    cleanup = store.getState().initAnimationSubscriptions();
    await flushMicrotasks();

    // Bootstrap entityStates so the gated assertions have something to
    // diff against — the test fixture itself doesn't populate it.
    store.getState().setEntityControlMode(entityId, "animation", INSTANCE_IDS.ALPHA_SHARED);
  });

  afterEach(() => {
    cleanup?.();
    cleanup = undefined;
  });

  describe("setEntityControlMode", () => {
    it("changes the entity↔instance pairing when the player is stopped", () => {
      store.getState().setEntityControlMode(entityId, "animation", INSTANCE_IDS.ALPHA_EXCLUSIVE);

      expect(store.getState().entityStates[entityId]?.activeInstanceId).toBe(
        INSTANCE_IDS.ALPHA_EXCLUSIVE,
      );
    });

    it("no-ops when the player is running", () => {
      const before = store.getState().entityStates[entityId]?.activeInstanceId;

      withPlayerRunning(store, true, () => {
        store.getState().setEntityControlMode(entityId, "animation", INSTANCE_IDS.ALPHA_EXCLUSIVE);
      });

      expect(store.getState().entityStates[entityId]?.activeInstanceId).toBe(before);
    });
  });

  describe("focusSelectionInstance", () => {
    it("updates the entity's active instance AND mirrors selection scope when stopped", () => {
      store.getState().focusSelectionInstance(INSTANCE_IDS.ALPHA_EXCLUSIVE);

      expect(store.getState().entityStates[entityId]?.activeInstanceId).toBe(
        INSTANCE_IDS.ALPHA_EXCLUSIVE,
      );
      // Unified contract: selectionState.instanceId is a strict mirror of
      // entityStates[activeEntityId].activeInstanceId.
      expect(store.getState().selectionState.instanceId).toBe(INSTANCE_IDS.ALPHA_EXCLUSIVE);
    });

    it("switches the focused entity to the clicked instance's owning entity", () => {
      // Pre: focused entity is the same as ALPHA's owning entity (set by
      // fixture). After clicking ALPHA_EXCLUSIVE the focused entity remains
      // ALPHA's owning entity, but the ID lookup proves the writer set it.
      store.getState().focusSelectionInstance(INSTANCE_IDS.ALPHA_EXCLUSIVE);
      expect(store.getState().activeEntityId).toBe(entityId);
    });

    it("during playback: leaves entityStates pairing unchanged (gated)", () => {
      const beforeActive = store.getState().entityStates[entityId]?.activeInstanceId;

      withPlayerRunning(store, true, () => {
        store.getState().focusSelectionInstance(INSTANCE_IDS.ALPHA_EXCLUSIVE);
      });

      // Pairing didn't change — the rig keeps following the old instance.
      expect(store.getState().entityStates[entityId]?.activeInstanceId).toBe(beforeActive);
      // selectionState mirrors entityStates, so it also didn't move.
      expect(store.getState().selectionState.instanceId).toBe(beforeActive);
    });

    it("during playback: still switches focused entity (allowed mid-playback)", () => {
      withPlayerRunning(store, true, () => {
        store.getState().focusSelectionInstance(INSTANCE_IDS.ALPHA_EXCLUSIVE);
      });
      // Entity focus follows clicks even during playback, per the
      // user's design rule that entity switching is allowed mid-playback.
      expect(store.getState().activeEntityId).toBe(entityId);
    });
  });
});

describe("guards paired edits", () => {
  const REASON = "A robot is playing";
  const player = (store: AnimationStore) => store.getState().playerStore.getState();
  const content = (store: AnimationStore) => {
    const { animations, tracks, duration } = store.getState();
    return { animations, tracks, duration };
  };
  /** Runs one seeded sequence of every kind of edit, and says whether any step changed the content. */
  const editsChange = (store: AnimationStore, seed: number): boolean => {
    let changed = false;
    for (const step of corpusSteps(seed, 40)) {
      const before = content(store);
      try {
        step.run(store);
      } catch {
        // A refused step changes nothing, which is what is compared.
      }
      const after = content(store);
      changed ||= before.animations !== after.animations || before.tracks !== after.tracks;
    }
    return changed;
  };

  it.each(["syncing", "playing"])("leaves the animation as it is while %s", (phase) => {
    const store = createCorpusStore();
    player(store).updateRunLock(REASON);
    player(store).playPlayer();
    if (phase === "syncing") player(store).updateWaitingFor("Waiting for the arm");
    expect(editsChange(store, 1)).toBe(false);
  });

  it.each([
    ["unlocked run", undefined, true],
    ["paused player whose runs lock", REASON, false],
  ])("makes the same edits on an %s", (_name, runLock, running) => {
    const store = createCorpusStore();
    player(store).updateRunLock(runLock);
    if (running) player(store).playPlayer();
    expect(editsChange(store, 1)).toBe(true);
  });

  it("leaves an edited source as it is, and says so", () => {
    const store = createTestAnimationStore();
    const [trackId] = Object.keys(store.getState().tracks);
    const rename = () =>
      store.getState().editSource({ kind: "track", trackId } as never, { name: "Renamed" });
    player(store).updateRunLock(REASON);
    player(store).playPlayer();
    const before = store.getState().tracks;
    expect(rename()).toBe(false);
    expect(store.getState().tracks).toBe(before);
    player(store).pausePlayer();
    expect(rename()).toBe(true);
    expect(store.getState().tracks[trackId].name).toBe("Renamed");
  });

  it("ends a drag that Play overtook without its change", () => {
    const store = createTestAnimationStore();
    const row = Object.values(store.getState().instancedTrackSources).find(
      ({ isGroup, data }) => !isGroup && data.length === 1 && data[0].editable,
    )!;
    const [datum] = row.data;
    const drag = () => {
      store.getState().startValueDrag({
        rowId: row.id,
        trackId: datum.trackId,
        namespaceId: datum.namespaceId,
        instanceId: datum.instanceId,
        worldStamp: 730,
      });
      store.getState().updateValueDrag({
        currentValue: 42,
        modifiers: { alt: false, shift: false, meta: false },
      });
    };
    const before = JSON.stringify(store.getState().tracks);
    drag();
    player(store).updateRunLock(REASON);
    player(store).playPlayer();
    store.getState().commitValueDrag();
    expect(store.getState().dragState).toBeFalsy();
    expect(JSON.stringify(store.getState().tracks)).toBe(before);

    player(store).pausePlayer();
    drag();
    store.getState().commitValueDrag();
    expect(JSON.stringify(store.getState().tracks)).not.toBe(before);
  });

  it.each([
    ["Play is pressed", (store: AnimationStore) => player(store).playPlayer()],
    ["a device follows mid-run", (store: AnimationStore) => player(store).updateRunLock(REASON)],
  ])("ends a drag whose release is never heard, when %s", (_name, lock) => {
    const store = createTestAnimationStore();
    const cleanup = store.getState().initAnimationSubscriptions();
    const row = Object.values(store.getState().instancedTrackSources).find(
      ({ isGroup, data }) => !isGroup && data.length === 1 && data[0].editable,
    )!;
    const [datum] = row.data;
    const move = () =>
      store.getState().updateValueDrag({
        currentValue: 42,
        modifiers: { alt: false, shift: false, meta: false },
      });
    const before = JSON.stringify(store.getState().tracks);
    if (_name === "Play is pressed") player(store).updateRunLock(REASON);
    else player(store).playPlayer();
    store.getState().startValueDrag({
      rowId: row.id,
      trackId: datum.trackId,
      namespaceId: datum.namespaceId,
      instanceId: datum.instanceId,
      worldStamp: 730,
    });
    move();
    expect(store.getState().dragState).toBeTruthy();
    lock(store);
    expect(store.getState().dragState).toBeFalsy();

    // The pointer, still down, moves and is released once the run has ended.
    player(store).pausePlayer();
    move();
    store.getState().commitValueDrag();
    expect(JSON.stringify(store.getState().tracks)).toBe(before);
    cleanup();
  });

  it("is locked by a reason without words", () => {
    const store = createTestAnimationStore();
    player(store).updateRunLock("");
    player(store).playPlayer();
    const before = player(store).player;
    player(store).updateSpeed(2);
    expect(player(store).player).toBe(before);
  });

  it("leaves speed, direction, bounds and playhead; loop, bounce and Pause still work", () => {
    const store = createTestAnimationStore();
    player(store).updateRunLock(REASON);
    player(store).playPlayer();
    const before = player(store).player;

    player(store).updateSpeed(2);
    player(store).updateDirection(PlayerDirection.Reverse);
    player(store).reverseDirection();
    player(store).playPlayer(3, PlayerDirection.Reverse);
    player(store).resetPlayer(400);
    player(store).updatePlayerBounds(100, 200);
    player(store).updatePlayerBound("start", 300);
    player(store).updateDuration(9000);
    store.getState().skipToStart();
    store.getState().skipToEnd();
    expect(player(store).player).toBe(before);

    player(store).updateLooping(!before.looping);
    player(store).updateBounce(!before.bounce);
    expect(player(store).player).toEqual({
      ...before,
      looping: !before.looping,
      bounce: !before.bounce,
    });

    player(store).pausePlayer();
    player(store).updateSpeed(2);
    player(store).resetPlayer(400);
    expect(player(store).player).toMatchObject({ running: false, speed: 2, stamp: 400 });
  });

  it("takes a longer animation's duration once the run ends", async () => {
    const store = createTestAnimationStore();
    const longer = Object.fromEntries(
      Object.entries(store.getState().animations).map(([id, animation]) => [
        id,
        { ...animation, defaultViewportExtent: 60_000 },
      ]),
    );
    player(store).updateRunLock(REASON);
    player(store).playPlayer();
    const { duration, bounds } = player(store).player;
    store.setState({ animations: longer });
    expect(player(store).player).toMatchObject({ duration, bounds });
    expect(store.getState().duration).toBe(duration);

    player(store).pausePlayer();
    await flushMicrotasks();
    expect(player(store).player.duration).toBeGreaterThanOrEqual(60_000);
    expect(store.getState().duration).toBe(player(store).player.duration);
  });
});
