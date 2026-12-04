import { createContext, useContext, useMemo } from "react";
import type { SourceRow } from "../../types";

/**
 * How much a host's statement about a track weighs. A warning says the track
 * will not play as authored (a paired device will not take its input as it
 * is); a note says something worth knowing that changes nothing about how it
 * plays (an arming track kept but ignored). A limit's violation outranks both.
 */
export type RowStatusSeverity = "warning" | "note";

/** One statement a host makes about a track, in its own words. */
export interface RowStatusItem {
  severity: RowStatusSeverity;
  text: string;
}

/** A host's statement about one of a row's tracks. */
export interface RowStatusEntry extends RowStatusItem {
  /** The track it is about, or for a control with no track, the control's animatable id. */
  trackId: string;
}

/**
 * What a host says about what a track animates on one instance —
 * `namespaceId` the instance's namespace, `animatableId` what the track
 * animates — as statements the row's status marker lists, or nothing.
 */
export type RowNotice = (
  namespaceId: string,
  animatableId: string,
) => readonly RowStatusItem[] | undefined;

/**
 * The host's {@link RowNotice}, which every track row of one animatable shows
 * through its status marker, in the timeline as in a controls list. None by
 * default.
 */
export const RowNoticeContext = createContext<RowNotice | undefined>(undefined);

/**
 * The host's statements about a row's tracks, each with the track it is
 * about: a track row's own, and a group or aggregate row's children's, rolled
 * up. A statement shared by two entries of one track is listed once.
 */
export function useRowStatusItems(sourceRow: SourceRow): RowStatusEntry[] {
  const rowNotice = useContext(RowNoticeContext);
  return useMemo(() => {
    if (!rowNotice) return [];
    const seen = new Set<string>();
    const entries: RowStatusEntry[] = [];
    for (const datum of sourceRow.data) {
      if (!datum.trackId) continue;
      for (const item of rowNotice(datum.namespaceId, datum.animatableId) ?? []) {
        const key = `${datum.trackId}\n${item.severity}\n${item.text}`;
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push({ ...item, trackId: datum.trackId });
      }
    }
    return entries;
  }, [rowNotice, sourceRow.data]);
}

/**
 * The host's statements about a control drawn without its track row (a
 * direct control): what it says about `animatableId` on `namespaceId`, each
 * listed as about `trackId`, the control's track when it has one.
 */
export function useControlStatusItems(
  namespaceId: string | undefined,
  animatableId: string,
  trackId: string,
): RowStatusEntry[] {
  const rowNotice = useContext(RowNoticeContext);
  return useMemo(
    () =>
      namespaceId === undefined || !rowNotice
        ? []
        : (rowNotice(namespaceId, animatableId) ?? []).map((item) => ({ ...item, trackId })),
    [rowNotice, namespaceId, animatableId, trackId],
  );
}

/**
 * The host's statements a controls list's group row rolls up: its track
 * row's ({@link useRowStatusItems}), and those about each of its controls
 * that row does not carry — a control with no track, or every control while
 * the group is direct and has no track row — each listed as about the
 * control. A collapsed group so still shows what its hidden rows would.
 */
export function useGroupStatusItems(
  sourceRow: SourceRow,
  namespaceId: string | undefined,
  childAnimatableIds: readonly string[],
): RowStatusEntry[] {
  const rowNotice = useContext(RowNoticeContext);
  const rowItems = useRowStatusItems(sourceRow);
  return useMemo(() => {
    if (namespaceId === undefined || !rowNotice) return rowItems;
    const tracked = new Set(sourceRow.data.map((datum) => datum.animatableId));
    const untracked = childAnimatableIds
      .filter((animatableId) => !tracked.has(animatableId))
      .flatMap((animatableId) =>
        (rowNotice(namespaceId, animatableId) ?? []).map((item) => ({
          ...item,
          trackId: animatableId,
        })),
      );
    return untracked.length === 0 ? rowItems : [...rowItems, ...untracked];
  }, [rowNotice, rowItems, namespaceId, sourceRow.data, childAnimatableIds]);
}
