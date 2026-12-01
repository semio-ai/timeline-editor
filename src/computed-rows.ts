import type { SourceRow, VisibleSourceRowIds } from "./types";

/** A host-owned numeric trace, independent of authored animation tracks. */
export interface ComputedValueRow {
  /** Stable host id, scoped by computedRowId before use in the row/curve APIs. */
  id: string;
  name: string;
  color?: string;
  /** Omit or set true to show; false excludes the row in every view. */
  visible?: boolean;
}

/** Row id used by setHostCurves and a view's hiddenSourceTrackIds. */
export function computedRowId(id: string): string {
  return `computed:${id}`;
}

/** Empty data is intentional: computed rows own no tracks or selectable keys. */
export function computedSourceRows(
  rows: readonly ComputedValueRow[] = [],
): Record<string, SourceRow> {
  return Object.fromEntries(
    rows.map((row) => {
      const id = computedRowId(row.id);
      return [
        id,
        { id, kind: "computed", name: row.name, computed: row, data: [], depth: 0, isGroup: false },
      ];
    }),
  );
}

export function appendComputedRowIds(
  ids: VisibleSourceRowIds,
  rows: readonly ComputedValueRow[] = [],
  hiddenIds: ReadonlySet<string> = new Set(),
): VisibleSourceRowIds {
  const visible = [
    ...new Set(
      rows
        .filter((row) => row.visible !== false)
        .map((row) => computedRowId(row.id))
        .filter((id) => !hiddenIds.has(id)),
    ),
  ];
  if (!visible.length) return ids;
  return { flat: [...ids.flat, ...visible], spline: [...ids.spline, ...visible] };
}
