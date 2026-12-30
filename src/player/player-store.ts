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
 * Actions available for controlling the player
 */
export interface PlayerActions {
  /** Updates the total duration of the animation */
  updateDuration: (duration: number) => void;
  /** Updates the playback speed */
  updateSpeed: (speed: number) => void;
  /** Updates the playback direction */
  updateDirection: (direction: PlayerDirection) => void;
  /** Reverses the current playback direction */
  reverseDirection: () => void;
  /**
   * Resets the player to initial state or specified time. With `scrubbing`, as
   * one move of a playhead being dragged.
   */
  resetPlayer: (time?: number, options?: { scrubbing?: boolean }) => void;
  /** Plays the animation */
  playPlayer: (speed?: number, direction?: PlayerDirection) => void;
  /** Pauses the animation, or, once it is paused, stops what the host still moves to the playhead */
  pausePlayer: () => void;
  /** States what a play that has not started waits for, `undefined` once it does not */
  updateWaitingFor: (waitingFor: string | undefined) => void;
  /** States how to stop what the host moves to the playhead of a paused player, `undefined` once nothing moves */
  updateStopMotion: (stopMotion: (() => void) | undefined) => void;
  /** Sets the player bounds */
  updatePlayerBounds: (start: number, end: number) => void;
  /** Updates one bound of the player */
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

export const PlayerSlice = (set: PlayerStoreSetter) => ({
  player: newPlayer(),
  // Set the duration of the player. Also rescales bounds if they were at
  // the old default. Uses `produce` (rather than the spread+`withX` pattern
  // the other actions use) because the bounds rescaling is a multi-field
  // atomic conditional write. Viewport rescaling is handled separately by
  // the viewport-follow subscription.
  updateDuration: (duration: number) => {
    set(
      produce((state: PlayerData) => {
        const oldDuration = state.player.duration;
        state.player.duration = duration;
        // Scale bounds proportionally if they matched the old duration
        if (oldDuration > 0 && duration > 0) {
          const b = state.player.bounds;
          // Only rescale if bounds appear to be at the default [0, oldDuration]
          if (Math.abs(b[1] - oldDuration) < 1) {
            state.player.bounds = [b[0], duration];
          }
        }
      }),
    );
  },
  // Set the speed of the animation playback
  updateSpeed: (speed: number) => {
    set((state: PlayerData) => ({
      player: withSpeed(state.player, speed),
    }));
  },
  // Set the direction of the animation playback
  updateDirection: (direction: PlayerDirection) => {
    set((state: PlayerData) => ({
      player: withDirection(state.player, direction),
    }));
  },
  // Reverse the current direction of the animation playback
  reverseDirection: () => {
    set((state: PlayerData) => ({
      player: reversed(state.player),
    }));
  },
  // Set the time of the animation
  resetPlayer: (time?: number, { scrubbing = false }: { scrubbing?: boolean } = {}) => {
    set((state: PlayerData) => ({ player: reset(state.player, time), scrubbing }));
  },
  // Play the animation
  playPlayer: (speed?: number, direction?: PlayerDirection) => {
    set((state: PlayerData) => ({
      player: play(state.player, speed, direction),
      scrubbing: false,
    }));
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
  // State how to stop what the host moves to the playhead
  updateStopMotion: (stopMotion: (() => void) | undefined) => {
    set({ stopMotion });
  },
  // Set the player bounds
  updatePlayerBounds: (start: number, end: number) => {
    set((state: PlayerData) => ({
      player: withBounds(state.player, [start, end]),
    }));
  },
  updatePlayerBound: (bound: "start" | "end", time?: number) => {
    set((state: PlayerData) => {
      const t = time ?? state.player.stamp;
      if (bound === "start" && state.player.bounds[1] <= t) {
        return {
          player: withBounds(state.player, [state.player.bounds[1], t]),
        };
      } else if (bound === "end" && state.player.bounds[0] >= t) {
        return {
          player: withBounds(state.player, [t, state.player.bounds[0]]),
        };
      } else if (bound === "start") {
        return {
          player: withBounds(state.player, [t, state.player.bounds[1]]),
        };
      } else {
        return {
          player: withBounds(state.player, [state.player.bounds[0], t]),
        };
      }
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
