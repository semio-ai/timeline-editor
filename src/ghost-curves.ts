import { useSyncExternalStore } from "react";

/**
 * A curve the host computes for a track, drawn over the track's own curve as
 * a dashed line: what the track's value is where its own keys are not what
 * plays. `points` are [stamp, value] pairs in the track's units. `inactive`
 * lists the stamp spans where the track's own keys are not in use, which are
 * drawn dimmed.
 */
export interface GhostCurve {
  points: [number, number][];
  inactive: [number, number][];
}

let ghosts: ReadonlyMap<string, GhostCurve> = new Map();
const listeners = new Set<() => void>();

/** Replaces every ghost curve, keyed by source row id. */
export function setGhostCurves(next: ReadonlyMap<string, GhostCurve>): void {
  ghosts = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useGhostCurve(rowId: string | undefined): GhostCurve | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (rowId ? ghosts.get(rowId) : undefined),
    () => undefined,
  );
}
