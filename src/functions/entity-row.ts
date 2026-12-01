import { parseFilteredSourceRowId } from "./view-filtered-source-row";

const ENTITY_ROW_PREFIX = "entity:";

/** The track list's row for an entity (namespace): the group above its instances and tracks. */
export function entityRowId(namespaceId: string): string {
  return `${ENTITY_ROW_PREFIX}${namespaceId}`;
}

/**
 * The namespace whose entity row `rowId` is, or a view's filtered copy of it;
 * `undefined` for any other row.
 */
export function entityOfRow(rowId: string): string | undefined {
  const base = parseFilteredSourceRowId(rowId)?.rowId ?? rowId;
  return base.startsWith(ENTITY_ROW_PREFIX) ? base.slice(ENTITY_ROW_PREFIX.length) : undefined;
}
