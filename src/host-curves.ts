import { useSyncExternalStore } from "react";

/**
 * What a host computes for one row, beyond the row's own keys.
 *
 * - `trace`: [stamp, value] pairs, drawn as the row's curve. A row that holds
 *   no keys of its own, such as the values a robot was actually sent, is
 *   drawn from its trace alone.
 * - `unused`: stamp spans where the row's own keys are not what plays, across
 *   which the row's curve and keys are drawn faded.
 * - `follow`: [stamp, value] pairs for what does play in the unused spans,
 *   drawn there, faded, in place of the row's own curve.
 * - `notes`: [stamp, text] pairs, a short note on the row's key at that stamp,
 *   shown in a tooltip while the pointer rests on the key. What a key means
 *   beyond its value is the host's to say, so the timeline shows the text as
 *   given; a key with no note has no tooltip.
 */
export interface HostCurve {
  trace?: [number, number][];
  unused?: [number, number][];
  follow?: [number, number][];
  notes?: [number, string][];
}

let curves: ReadonlyMap<string, HostCurve> = new Map();
const listeners = new Set<() => void>();

/** Replaces every row's host curve, keyed by source row id. */
export function setHostCurves(next: ReadonlyMap<string, HostCurve>): void {
  curves = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useHostCurve(rowId: string | undefined): HostCurve | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (rowId ? curves.get(rowId) : undefined),
    () => undefined,
  );
}

/** Whether `stamp` falls in one of `spans`. */
export function inSpans(spans: readonly [number, number][] | undefined, stamp: number): boolean {
  return !!spans?.some(([from, to]) => stamp >= from && stamp <= to);
}

/** The note in `notes` for the key at `stamp`, if any. */
export function noteAt(notes: readonly [number, string][] | undefined, stamp: number): string | undefined {
  return notes?.find(([at]) => Math.abs(at - stamp) < 1e-6)?.[1];
}
