import type { ControlListGroup } from "../types/data/control-group";
import type { Violation } from "../types/data/violation";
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
 * The rows holding host control group `group` of namespace `namespaceId`:
 * the row of that group in the group's instance (a view-filtered copy of it
 * included) and every row above one, through `parentId`. A group draws a row
 * only where the instance's animation keys one of its controls, so for a
 * group without a row the closest group enclosing it in `controlGroups` that
 * has one stands in: it holds every control the group does. The host's group
 * rows are indexed on first asking, and each group's holders once.
 */
export function groupHolders(
  rows: Record<string, SourceRow>,
  controlGroups: Partial<Record<string, readonly ControlListGroup[]>> = {},
): (namespaceId: string, group: InstanceGroup) => ReadonlySet<string> {
  let byGroup: Map<string, SourceRow[]> | undefined;
  const groupRows = (groupId: string) => {
    if (!byGroup) {
      byGroup = new Map();
      for (const row of Object.values(rows)) {
        // A track whose id reads like a group segment draws a row named like
        // one: only the host's own group rows are groups.
        if (row.hostOwned !== true) continue;
        const id = hostGroupIdOfRow(parseFilteredSourceRowId(row.id)?.rowId ?? row.id);
        if (id !== undefined) byGroup.set(id, [...(byGroup.get(id) ?? []), row]);
      }
    }
    return byGroup.get(groupId) ?? [];
  };
  const holders = new Map<string, Set<string>>();
  return (namespaceId, group) => {
    // Two entities of one model share group ids, so the namespace is part of the key.
    const key = JSON.stringify([namespaceId, group.instanceId, group.id]);
    let held = holders.get(key);
    if (!held) {
      held = new Set();
      const path = pathTo(controlGroups[namespaceId] ?? [], group.id);
      const candidates = path.length > 0 ? path.reverse() : [group.id];
      const drawn =
        candidates
          .map((groupId) =>
            groupRows(groupId).filter((row) =>
              row.data.some(
                (datum) =>
                  datum.namespaceId === namespaceId && datum.instanceId === group.instanceId,
              ),
            ),
          )
          .find((found) => found.length > 0) ?? [];
      for (const row of drawn) {
        for (let at: SourceRow | undefined = row; at && !held.has(at.id); ) {
          held.add(at.id);
          at = at.parentId === undefined ? undefined : rows[at.parentId];
        }
      }
      holders.set(key, held);
    }
    return held;
  };
}

/**
 * The entity violations naming a control group (`Violation.group`) that each
 * row holds, by row id, then namespace, from `hostEntityViolations` by
 * namespace; each list keeps its namespace's order.
 */
export function groupedViolationsByRow(
  rows: Record<string, SourceRow>,
  controlGroups: Partial<Record<string, readonly ControlListGroup[]>> | undefined,
  hostEntityViolations: Partial<Record<string, readonly Violation[]>> | undefined,
): Map<string, Map<string, Violation[]>> {
  const byRow = new Map<string, Map<string, Violation[]>>();
  const holdersOf = groupHolders(rows, controlGroups);
  for (const [namespaceId, own] of Object.entries(hostEntityViolations ?? {})) {
    for (const violation of own ?? []) {
      if (!violation.group) continue;
      for (const rowId of holdersOf(namespaceId, violation.group)) {
        let held = byRow.get(rowId);
        if (!held) byRow.set(rowId, (held = new Map()));
        const list = held.get(namespaceId);
        if (list) list.push(violation);
        else held.set(namespaceId, [violation]);
      }
    }
  }
  return byRow;
}
