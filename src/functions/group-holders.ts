import type { ControlListGroup } from "../types/data/control-group";
import type { SourceRow } from "../types/util/source";
import { hostGroupIdOfRow } from "./host-group-row";
import { parseFilteredSourceRowId } from "./view-filtered-source-row";

/** A host control group in one instance's rows, as `Violation.group` names it. */
export interface InstanceGroup {
  id: string;
  instanceId: string;
}

/**
 * The ids of the control groups from a root of `groups` down to group `id`,
 * the group itself last; empty when no group has that id.
 */
function pathTo(groups: readonly ControlListGroup[], id: string): string[] {
  for (const group of groups) {
    if (group.id === id) return [id];
    const below = pathTo(group.children ?? [], id);
    if (below.length > 0) return [group.id, ...below];
  }
  return [];
}

/**
 * Whether row `rowId` holds host control group `group` of namespace
 * `namespaceId`: it is the row of that group in the group's instance (a
 * view-filtered copy of it included) or any row above one, through
 * `parentId`. A group draws a row only where the instance's animation keys
 * one of its controls, so for a group without a row the closest group
 * enclosing it in `controlGroups` that has one stands in: it holds every
 * control the group does. The rows holding each group are found once, on
 * first asking.
 */
export function groupHolders(
  rows: Record<string, SourceRow>,
  controlGroups: Partial<Record<string, readonly ControlListGroup[]>> = {},
): (rowId: string, namespaceId: string, group: InstanceGroup) => boolean {
  const holders = new Map<string, Set<string>>();
  const rowsOf = (namespaceId: string, instanceId: string, groupId: string) =>
    Object.values(rows).filter(
      (row) =>
        // A track whose id reads like a group segment draws a row named like
        // one: only the host's own group rows are groups.
        row.hostOwned === true &&
        hostGroupIdOfRow(parseFilteredSourceRowId(row.id)?.rowId ?? row.id) === groupId &&
        row.data.some(
          (datum) => datum.namespaceId === namespaceId && datum.instanceId === instanceId,
        ),
    );
  return (rowId, namespaceId, group) => {
    // Two entities of one model share group ids, so the namespace is part of the key.
    const key = JSON.stringify([namespaceId, group.instanceId, group.id]);
    let held = holders.get(key);
    if (!held) {
      held = new Set();
      const path = pathTo(controlGroups[namespaceId] ?? [], group.id);
      const candidates = path.length > 0 ? path.reverse() : [group.id];
      const drawn =
        candidates
          .map((groupId) => rowsOf(namespaceId, group.instanceId, groupId))
          .find((found) => found.length > 0) ?? [];
      for (const row of drawn) {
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
