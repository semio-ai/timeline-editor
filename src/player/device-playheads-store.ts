/**
 * @fileoverview
 * Store for the playheads of devices that play the same animation as the shared
 * player (`usePlayerStore`), each at a time of its own.
 */

import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";
import { shallow } from "zustand/shallow";

/** Where a device is in the animation the shared player plays. */
export interface DevicePlayhead {
  /** Identifies the device; unique among the playheads shown. */
  id: string;
  /** The device's name, shown beside its colour. */
  name: string;
  /** The colour of the device's line and of its entry in the legend, as CSS writes it. */
  color: string;
  /** The device's time on the timeline, in milliseconds, as `Player.stamp` is. */
  stamp: number;
}

export interface DevicePlayheadsData {
  /** The device playheads the timeline draws beside its own. Empty by default. */
  playheads: readonly DevicePlayhead[];
}

export interface DevicePlayheadsActions {
  /**
   * Replaces the device playheads. A host calls it as often as it learns the
   * devices' times, each frame included: playheads equal to the ones shown
   * notify nobody, and a change of stamps alone re-renders no component. The
   * store keeps copies, so a host may change its own objects and pass them again.
   */
  updateDevicePlayheads: (playheads: readonly DevicePlayhead[]) => void;
}

const samePlayheads = (a: readonly DevicePlayhead[], b: readonly DevicePlayhead[]) =>
  a.length === b.length && a.every((playhead, i) => shallow(playhead, b[i]));

/**
 * The device playheads. The host decides which devices have one: the timeline
 * draws every playhead it is given. They are times of the shared player, so a
 * sheet whose store has a player of its own draws none.
 */
export const useDevicePlayheadsStore = create<DevicePlayheadsData & DevicePlayheadsActions>()(
  subscribeWithSelector((set) => ({
    playheads: [],
    updateDevicePlayheads: (playheads) =>
      set((state) =>
        samePlayheads(state.playheads, playheads)
          ? state
          : { playheads: playheads.map((playhead) => ({ ...playhead })) },
      ),
  })),
);
