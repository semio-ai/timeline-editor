/**
 * @fileoverview
 * Store for handling player state and actions. Provides a centralized
 * way to manage animation playback time, direction, bounds, and looping.
 *
 * Viewport state lives separately (see `viewport-state` in @semio/timeline-editor)
 * so the playhead can advance without fanning re-renders out to every
 * viewport subscriber.
 */

import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";
import { enableMapSet, produce } from "immer";
import * as THREE from "three";
import {
  Player,
  newPlayer,
  reset,
  play,
  pause,
  withBounds,
  withSpeed,
  withDirection,
  reversed,
  withBounce,
  withLooping,
  PlayerDirection,
} from "./player";

THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
enableMapSet();

/**
 * Core data structure for player state
 */
export interface PlayerData {
  /** The player instance containing current state */
  player: Player;
  /**
   * What a play that has not started yet waits for, as its host words it: the
   * player runs from the press of Play, and a host may hold it there until a
   * device is ready. Shown in place of the time while the player runs; `undefined`
   * while nothing is waited for.
   */
  waitingFor?: string;
  /**
   * Why a play may not be changed while it runs, as its host words it: a host
   * whose devices follow the player states it for as long as they do. While it is
   * stated and the player runs, the animation, its history and the transport are
   * locked (see {@link runLockOf}); looping, bounce and Pause are not.
   */
  runLock?: string;
  /**
   * Whether the playhead was last put where it is by a drag, which sends it
   * through every place on its way, rather than taken there at once. A play
   * ends it.
   */
  scrubbing?: boolean;
  /**
   * Stops what the host moves to the playhead of a paused player, while it moves:
   * the time controls then offer a pause, which calls this. `undefined` while
   * nothing moves.
   */
  stopMotion?: () => void;
}

/**
 * The reason a player's run is locked: its {@link PlayerData.runLock} while it runs,
 * from the press of Play to Pause; `undefined` when nothing is locked.
 *
 * Every action the lock covers reads it here, and so does every control that
 * offers one, so a control is disabled exactly when its action would do nothing.
 */
export function runLockOf(state: PlayerData): string | undefined {
  return state.player.running ? state.runLock : undefined;
}

/**
 * Actions available for controlling the player
 */
export interface PlayerActions {
  /** Updates the total duration of the animation. Does nothing while the run is locked */
  updateDuration: (duration: number) => void;
  /** Updates the playback speed. Does nothing while the run is locked */
  updateSpeed: (speed: number) => void;
  /** Updates the playback direction. Does nothing while the run is locked */
  updateDirection: (direction: PlayerDirection) => void;
  /** Reverses the current playback direction. Does nothing while the run is locked */
  reverseDirection: () => void;
  /**
   * Resets the player to initial state or specified time. With `scrubbing`, as
   * one move of a playhead being dragged. Does nothing while the run is locked
   */
  resetPlayer: (time?: number, options?: { scrubbing?: boolean }) => void;
  /** Plays the animation. Does nothing while the run is locked */
  playPlayer: (speed?: number, direction?: PlayerDirection) => void;
  /** Pauses the animation, or, once it is paused, stops what the host still moves to the playhead */
  pausePlayer: () => void;
  /** States what a play that has not started waits for, `undefined` once it does not */
  updateWaitingFor: (waitingFor: string | undefined) => void;
  /** States why a run may not be changed, `undefined` once it may (see {@link runLockOf}) */
  updateRunLock: (runLock: string | undefined) => void;
  /** States how to stop what the host moves to the playhead of a paused player, `undefined` once nothing moves */
  updateStopMotion: (stopMotion: (() => void) | undefined) => void;
  /** Sets the player bounds. Does nothing while the run is locked */
  updatePlayerBounds: (start: number, end: number) => void;
  /** Updates one bound of the player. Does nothing while the run is locked */
  updatePlayerBound: (bound: "start" | "end", time?: number) => void;
  /** Update the player bounce setting */
  updateBounce: (bounce: boolean) => void;
  /** Update the player looping setting */
  updateLooping: (looping: boolean) => void;
}

export type PlayerStoreSetter = (
  partial:
    | (PlayerData & PlayerActions)
    | Partial<PlayerData & PlayerActions>
    | ((
        state: PlayerData & PlayerActions,
      ) => (PlayerData & PlayerActions) | Partial<PlayerData & PlayerActions>),
  replace?: false,
) => void;

/** Changes the player, unless its run is locked. */
function changeUnlocked(
  set: PlayerStoreSetter,
  change: (player: Player) => Player,
  along: Pick<PlayerData, "scrubbing"> = {},
): void {
  set((state) =>
    runLockOf(state) !== undefined ? state : { player: change(state.player), ...along },
  );
}

export const PlayerSlice = (set: PlayerStoreSetter) => ({
  player: newPlayer(),
  // Set the duration of the player. Also rescales bounds if they were at
  // the old default. Uses `produce` (rather than the spread+`withX` pattern
  // the other actions use) because the bounds rescaling is a multi-field
  // atomic conditional write. Viewport rescaling is handled separately by
  // the viewport-follow subscription.
  updateDuration: (duration: number) => {
    changeUnlocked(
      set,
      produce((player: Player) => {
        const oldDuration = player.duration;
        player.duration = duration;
        // Scale bounds proportionally if they matched the old duration
        if (oldDuration > 0 && duration > 0) {
          const b = player.bounds;
          // Only rescale if bounds appear to be at the default [0, oldDuration]
          if (Math.abs(b[1] - oldDuration) < 1) {
            player.bounds = [b[0], duration];
          }
        }
      }),
    );
  },
  // Set the speed of the animation playback
  updateSpeed: (speed: number) => {
    changeUnlocked(set, (player) => withSpeed(player, speed));
  },
  // Set the direction of the animation playback
  updateDirection: (direction: PlayerDirection) => {
    changeUnlocked(set, (player) => withDirection(player, direction));
  },
  // Reverse the current direction of the animation playback
  reverseDirection: () => {
    changeUnlocked(set, reversed);
  },
  // Set the time of the animation
  resetPlayer: (time?: number, { scrubbing = false }: { scrubbing?: boolean } = {}) => {
    changeUnlocked(set, (player) => reset(player, time), { scrubbing });
  },
  // Play the animation
  playPlayer: (speed?: number, direction?: PlayerDirection) => {
    changeUnlocked(set, (player) => play(player, speed, direction), { scrubbing: false });
  },
  // Pause the animation
  pausePlayer: () => {
    let stopMotion: (() => void) | undefined;
    set((state: PlayerData) => {
      stopMotion = state.player.running ? undefined : state.stopMotion;
      return { player: pause(state.player) };
    });
    stopMotion?.();
  },
  // State what the play that was pressed waits for
  updateWaitingFor: (waitingFor: string | undefined) => {
    set({ waitingFor });
  },
  // State why a run may not be changed
  updateRunLock: (runLock: string | undefined) => {
    set({ runLock });
  },
  // State how to stop what the host moves to the playhead
  updateStopMotion: (stopMotion: (() => void) | undefined) => {
    set({ stopMotion });
  },
  // Set the player bounds
  updatePlayerBounds: (start: number, end: number) => {
    changeUnlocked(set, (player) => withBounds(player, [start, end]));
  },
  // Set one bound; past the other, the two swap
  updatePlayerBound: (bound: "start" | "end", time?: number) => {
    changeUnlocked(set, (player) => {
      const t = time ?? player.stamp;
      const other = bound === "start" ? player.bounds[1] : player.bounds[0];
      return withBounds(player, [Math.min(t, other), Math.max(t, other)]);
    });
  },
  updateBounce: (bounce: boolean) => {
    set((state: PlayerData) => ({
      player: withBounce(state.player, bounce),
    }));
  },
  updateLooping: (looping: boolean) => {
    set((state: PlayerData) => ({
      player: withLooping(state.player, looping),
    }));
  },
});

export const usePlayerStore = createPlayerStore();

/**
 * A player of its own, shaped like {@link usePlayerStore}: for a timeline whose
 * host has no player to share with it (a story, a standalone sheet).
 */
export function createPlayerStore() {
  return create<PlayerData & PlayerActions>()(subscribeWithSelector(PlayerSlice));
}

export type PlayerStore = ReturnType<typeof createPlayerStore>;
