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
 * - `follows`: stamp spans, each end included, across which the row follows
 *   another level of control: its key button is the follower circle there.
 *   Which level leads is the host's to decide, so the timeline takes it from
 *   here and has no rule of its own.
 * - `followerKeys`: [stamp, value] pairs, each a key the row follows at,
 *   computed by the host and stored nowhere: drawn as a circle where the
 *   row's own keys are hexagons, and a filled circle on the key button while
 *   the playhead is at one. A value that is not finite marks the stamp for
 *   the key button and draws nothing, as for a group row.
 */
export interface HostCurve {
  trace?: [number, number][];
  unused?: [number, number][];
  follow?: [number, number][];
  notes?: [number, string][];
  follows?: [number, number][];
  followerKeys?: [number, number][];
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

/** The host curve for `rowId` now, for an event handler that reads it outside a render. */
export function hostCurveFor(rowId: string | undefined): HostCurve | undefined {
  return rowId ? curves.get(rowId) : undefined;
}

export function useHostCurve(rowId: string | undefined): HostCurve | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (rowId ? curves.get(rowId) : undefined),
    () => undefined,
  );
}

/** Whether `stamp` falls in one of `spans`, or within `within` of one. */
export function inSpans(
  spans: readonly [number, number][] | undefined,
  stamp: number,
  within = 0,
): boolean {
  return !!spans?.some(([from, to]) => stamp >= from - within && stamp <= to + within);
}

/** Whether `keys` holds a follower key within `within` of `stamp`. */
export function followerKeyAt(
  keys: readonly [number, number][] | undefined,
  stamp: number,
  within: number,
): boolean {
  return !!keys?.some(([at]) => Math.abs(at - stamp) <= within);
}

/** The note in `notes` for the key at `stamp`, if any. */
export function noteAt(
  notes: readonly [number, string][] | undefined,
  stamp: number,
): string | undefined {
  return notes?.find(([at]) => Math.abs(at - stamp) < 1e-6)?.[1];
}
