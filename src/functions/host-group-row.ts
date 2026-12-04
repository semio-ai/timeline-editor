import { isFilteredSourceRowId } from "./view-filtered-source-row";

/**
 * Marks the last segment of a host control group's row id. A host group's id
 * is the host's own and can equal an animatable's axis-group id (both
 * `color`, say); without a separate id space the two rows would share one id
 * and one overwrite the other.
 */
const HOST_GROUP_SEGMENT = "host:";

/** The last segment of the row id for host control group `groupId`. */
export function hostGroupSegment(groupId: string): string {
  return `${HOST_GROUP_SEGMENT}${groupId}`;
}

/**
 * The host control group a row id belongs to, or undefined for any other row,
 * a view-filtered copy of a host group's row included.
 */
export function hostGroupIdOfRow(rowId: string): string | undefined {
  if (isFilteredSourceRowId(rowId)) return undefined;
  const segment = rowId.slice(rowId.lastIndexOf("/") + 1);
  return segment.startsWith(HOST_GROUP_SEGMENT)
    ? segment.slice(HOST_GROUP_SEGMENT.length)
    : undefined;
}
