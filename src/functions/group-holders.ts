import type { SourceRow } from "../types/util/source";
import { hostGroupIdOfRow } from "./host-group-row";
import { parseFilteredSourceRowId } from "./view-filtered-source-row";

/** A host control group in one instance's rows, as `Violation.group` names it. */
export interface InstanceGroup {
  id: string;
  instanceId: string;
}

/**
 * Whether row `rowId` holds host control group `group` of namespace
 * `namespaceId`: it is that group's row in the group's instance (a
 * view-filtered copy of it included) or any row above one, through
 * `parentId`. The rows holding each group are found once, on first asking.
 */
export function groupHolders(
  rows: Record<string, SourceRow>,
): (rowId: string, namespaceId: string, group: InstanceGroup) => boolean {
  const holders = new Map<string, Set<string>>();
  return (rowId, namespaceId, group) => {
    const key = JSON.stringify([namespaceId, group.instanceId, group.id]);
    let held = holders.get(key);
    if (!held) {
      held = new Set();
      for (const row of Object.values(rows)) {
        const baseId = parseFilteredSourceRowId(row.id)?.rowId ?? row.id;
        if (hostGroupIdOfRow(baseId) !== group.id) continue;
        const inInstance = row.data.some(
          (datum) => datum.namespaceId === namespaceId && datum.instanceId === group.instanceId,
        );
        if (!inInstance) continue;
        for (let at: SourceRow | undefined = row; at && !held.has(at.id); ) {
          held.add(at.id);
          at = at.parentId === undefined ? undefined : rows[at.parentId];
        }
      }
      holders.set(key, held);
    }
    return held.has(rowId);
  };
}
