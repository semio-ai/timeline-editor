import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { AnimatePresence, motion } from "motion/react";
import { clsx } from "clsx";
import type { AnimatableValue } from "@semio/data";
import { flattenTree, TreeNavRoot, useCollapsibleTree, type TreeNode } from "@semio/ui";
import { useAnimationStore } from "../hooks";
import type { ControlListGroup } from "../types";
import {
  hostAxisGroupSegment,
  hostGroupIdOfRow,
  hostGroupSegment,
} from "../functions/host-group-row";
import { isFilteredSourceRowId } from "../functions/view-filtered-source-row";
import {
  controlParentId,
  overriddenName,
  type ControlOverrides,
} from "../functions/control-appearance";
import {
  AnimatableControl,
  type AnimatableControlMode,
  type AnimatableGroupControlProps,
  type AnimatableLeafControlProps,
} from "./animatable-control";
import { TrackMenuProvider } from "./track-menu-context";
import { cursorFollowingRows, RowNavContext, rowNavPositions } from "./controls/row-nav-item";

export interface AnimatableControlListProps {
  /** Restrict backing track rows to the host's namespace and animation instance. */
  sourceNamespaceId?: string;
  /** null explicitly selects direct controls, including for group rows. */
  sourceInstanceId?: string | null;
  animatableIds?: string[];
  animatables?: AnimatableValue[];
  className?: string;
  listClassName?: string;
  itemClassName?: string;
  defaultExpanded?: boolean;
  /**
   * Each group row's expanded flag, keyed by the row's node id: an animatable
   * group's id, a host group's id behind a `host:` prefix, or, for an
   * animatable group inside a host group, `hostAxisGroupSegment`'s scoped id.
   */
  expandedGroups?: Record<string, boolean>;
  onExpandedGroupsChange?: (next: Record<string, boolean>) => void;
  /** Called with the group's own id (a host group's as the host gave it). */
  onGroupToggle?: (groupId: string, expanded: boolean) => void;
  getLeafProps?: (context: LeafContext) => Partial<AnimatableLeafControlProps>;
  getGroupProps?: (context: GroupContext) => Partial<AnimatableGroupControlProps>;
  getGroupLabel?: (groupId: string, animatable: AnimatableValue) => string;
  sortGroups?: (left: GroupBucket, right: GroupBucket) => number;
  sortGroupChildren?: (left: AnimatableValue, right: AnimatableValue) => number;
  sortUngrouped?: (left: AnimatableValue, right: AnimatableValue) => number;
  /**
   * Host-defined groups, drawn in the given order in place of the default
   * grouping. Each draws as a group row over every control beneath it, then
   * its sub-groups, then its own controls; those still group by their
   * animatable's own group (a vector's axes), in the order given. An empty
   * list is no host groups: the list groups its controls itself.
   */
  tree?: ControlListGroup[];
  /**
   * Why the host takes no track for a control (an arming input, a person's
   * command), or nothing: one rule for the control's own Add Track, its
   * group's Add All Tracks (which skips it) and whether the group has any
   * track left to add.
   */
  addTrackRefusal?: (animatableId: string) => string | undefined;
}

export type { ControlListGroup };

/** What one node of the list draws; its depth and collapse come from the tree. */
type ControlNodeData =
  | {
      kind: "group";
      groupId: string;
      label: string;
      childAnimatableIds: string[];
      sourceRowId?: string;
      addable: boolean;
      /** One of the host's groups (`tree`), not an animatable's own group. */
      hostGroup?: boolean;
    }
  | {
      kind: "animatable";
      animatableId: string;
      sourceRowId?: string;
    };

interface GroupBucket {
  id: string;
  label: string;
  items: AnimatableValue[];
}

interface LeafContext {
  animatableId: string;
  sourceRowId?: string;
  mode: AnimatableControlMode;
}

interface GroupContext {
  groupId: string;
  label: string;
  childAnimatableIds: string[];
  sourceRowId?: string;
  expanded: boolean;
  addable: boolean;
  /**
   * The group is one of the host's (`tree`), its id the host's; otherwise it
   * is an animatable group, its id the animatables'. The two can share an id.
   */
  hostGroup: boolean;
}

export function AnimatableControlList({
  sourceNamespaceId,
  sourceInstanceId,
  animatableIds,
  animatables,
  className,
  listClassName,
  itemClassName,
  defaultExpanded = true,
  expandedGroups,
  onExpandedGroupsChange,
  onGroupToggle,
  getLeafProps,
  getGroupProps,
  getGroupLabel,
  sortGroups,
  sortGroupChildren,
  sortUngrouped,
  tree,
  addTrackRefusal,
}: AnimatableControlListProps): ReactNode {
  const rows = useAnimationStore(useShallow((state) => Object.values(state.instancedTrackSources)));
  const selectionInstanceId = useAnimationStore(
    useShallow((state) => state.selectionState.instanceId),
  );
  const storeAnimatables = useAnimationStore(useShallow((state) => state.animatables));
  const controlOverrides = useAnimationStore((state) => state.controlOverrides);

  const [localExpandedGroups, setLocalExpandedGroups] = useState<Record<string, boolean>>({});
  const expandedLookup = expandedGroups ?? localExpandedGroups;

  const resolvedAnimatables = useMemo(() => {
    if (animatables && animatables.length > 0) {
      return animatables;
    }
    if (animatableIds && animatableIds.length > 0) {
      return animatableIds
        .map((id) => storeAnimatables[id])
        .filter((value): value is AnimatableValue => Boolean(value));
    }
    return Object.values(storeAnimatables);
  }, [animatableIds, animatables, storeAnimatables]);

  const rowsForInstance = useMemo(() => {
    if (sourceInstanceId === null) return [];
    if (sourceNamespaceId !== undefined) {
      return rows.filter(
        (row) =>
          row.data.length > 0 &&
          row.data.every(
            (datum) =>
              datum.namespaceId === sourceNamespaceId &&
              (sourceInstanceId === undefined || datum.instanceId === sourceInstanceId),
          ),
      );
    }
    if (selectionInstanceId) {
      return rows.filter((row) =>
        row.data.every((datum) => datum.instanceId === selectionInstanceId),
      );
    }

    const foregroundRows = rows.filter((row) =>
      row.data.some(
        (datum) =>
          datum.layerBand === "foreground-selected" || datum.layerBand === "foreground-unselected",
      ),
    );

    return foregroundRows.length > 0 ? foregroundRows : rows;
  }, [rows, selectionInstanceId, sourceNamespaceId, sourceInstanceId]);

  const rowByAnimatableId = useMemo(() => {
    const lookup = new Map<string, string>();
    rowsForInstance.forEach((row) => {
      // A group holding a single track has a one-entry row too; its entry is
      // tagged as a group's, and the leaf's own row is the one to use.
      if (row.data.length !== 1 || row.data[0]?.type === "group") return;
      const animatableId = row.data[0]?.animatableId;
      if (animatableId) {
        lookup.set(animatableId, row.id);
      }
    });
    return lookup;
  }, [rowsForInstance]);

  const groupRowIdByChildKey = useMemo(() => {
    const lookup = new Map<string, string>();
    rowsForInstance.forEach((row) => {
      if (row.data.length <= 1) return;
      const key = row.data
        .map((datum) => datum.animatableId)
        .filter(Boolean)
        .sort()
        .join("|");
      if (key) {
        lookup.set(key, row.id);
      }
    });
    return lookup;
  }, [rowsForInstance]);

  const groupRowIdByGroupId = useMemo(() => {
    const lookup = new Map<string, string>();
    rowsForInstance.forEach((row) => {
      if (row.data.length <= 1) return;
      const groupId = row.id.split("/").pop();
      if (groupId) {
        lookup.set(groupId, row.id);
      }
    });
    return lookup;
  }, [rowsForInstance]);

  const { groups, ungrouped } = useMemo(() => {
    const groupLookup = new Map<string, GroupBucket>();
    const ungroupedAnimatables: AnimatableValue[] = [];

    resolvedAnimatables.forEach((animatable) => {
      const groupId = animatable.group?.id;
      if (!groupId) {
        ungroupedAnimatables.push(animatable);
        return;
      }
      const existing = groupLookup.get(groupId as string);
      if (existing) {
        existing.items.push(animatable);
        return;
      }
      groupLookup.set(groupId as string, {
        id: groupId,
        label: resolveGroupLabel(animatable, groupId as string, getGroupLabel),
        items: [animatable],
      });
    });

    const grouped = Array.from(groupLookup.values()).map((group) => ({
      ...group,
      // A host that labels groups itself keeps its label; a control's rename
      // replaces only the default one, as for a leaf's label.
      label: getGroupLabel
        ? group.label
        : (groupOverrideName(group.items, controlOverrides) ?? group.label),
      items: group.items.slice().sort(sortGroupChildren ?? defaultSortGroupChildren),
    }));

    grouped.sort(sortGroups ?? defaultSortGroups);
    ungroupedAnimatables.sort(sortUngrouped ?? defaultSortByName);

    return { groups: grouped, ungrouped: ungroupedAnimatables };
  }, [
    controlOverrides,
    getGroupLabel,
    resolvedAnimatables,
    sortGroupChildren,
    sortGroups,
    sortUngrouped,
  ]);

  // The list as a tree: host groups (or, without them, the animatables' own
  // groups), each over its sub-groups and controls. `flattenTree` turns it into
  // the rows drawn, honouring each group's collapse.
  const nodes: TreeNode<ControlNodeData>[] = useMemo(() => {
    const leaf = (animatableId: string): TreeNode<ControlNodeData> => ({
      id: animatableId,
      data: {
        kind: "animatable",
        animatableId,
        sourceRowId: rowByAnimatableId.get(animatableId),
      },
    });
    // Inside a host group, an axis group's node and row are scoped to it
    // (`scope`), since another host group can hold the same vector's other axes.
    const axisGroup = (
      bucket: GroupBucket,
      scope?: { nodeId: string; sourceRowId: string | undefined },
    ): TreeNode<ControlNodeData> => {
      const childIds = bucket.items.map((item) => item.id);
      return {
        id: scope?.nodeId ?? bucket.id,
        data: {
          kind: "group",
          groupId: bucket.id,
          label: bucket.label,
          childAnimatableIds: childIds,
          sourceRowId: scope
            ? scope.sourceRowId
            : (groupRowIdByChildKey.get(childIds.slice().sort().join("|")) ??
              groupRowIdByGroupId.get(bucket.id) ??
              resolveGroupRowId(bucket.id, childIds, rowByAnimatableId)),
          addable: childIds.some((id) => !rowByAnimatableId.has(id) && !addTrackRefusal?.(id)),
        },
        children: childIds.map(leaf),
      };
    };

    // No host groups (none given, or an empty list) means the list's own grouping,
    // as the track list's `controlGroups` does.
    if (tree && tree.length > 0) {
      const groupRowIdByTreeId = new Map<string, string>();
      // Each row by the last segment of its id, view-filtered copies aside: a
      // scoped axis group's row is found by its segment.
      const rowIdBySegment = new Map<string, string>();
      rowsForInstance.forEach((row) => {
        if (isFilteredSourceRowId(row.id)) return;
        rowIdBySegment.set(row.id.slice(row.id.lastIndexOf("/") + 1), row.id);
        const hostGroupId = hostGroupIdOfRow(row.id);
        if (hostGroupId !== undefined) groupRowIdByTreeId.set(hostGroupId, row.id);
      });
      // The tree draws only the controls the list is given (`animatableIds`,
      // `animatables`), as the default grouping does.
      const listed = new Map(resolvedAnimatables.map((animatable) => [animatable.id, animatable]));
      // A host group's own controls keep their animatable's group, so a
      // vector's axes still read as one row with its axes beneath; inside a
      // host group (`hostGroupId`) that axis group is scoped to it.
      const own = (ids: string[], hostGroupId?: string): TreeNode<ControlNodeData>[] => {
        const buckets = new Map<string, GroupBucket>();
        const order: (string | GroupBucket)[] = [];
        ids.forEach((id) => {
          const animatable = listed.get(id);
          if (!animatable) return;
          const groupId = animatable.group?.id as string | undefined;
          if (!groupId) {
            order.push(id);
            return;
          }
          const bucket = buckets.get(groupId);
          if (bucket) {
            bucket.items.push(animatable);
            return;
          }
          const created = {
            id: groupId,
            label: resolveGroupLabel(animatable, groupId, getGroupLabel),
            items: [animatable],
          };
          buckets.set(groupId, created);
          order.push(created);
        });
        return order.map((entry) =>
          typeof entry === "string"
            ? leaf(entry)
            : axisGroup(
                {
                  ...entry,
                  // A host that labels groups itself keeps its label; otherwise a
                  // control's rename names its axes' group, as in the default grouping.
                  label: getGroupLabel
                    ? entry.label
                    : (groupOverrideName(entry.items, controlOverrides) ?? entry.label),
                  items: entry.items.slice().sort(sortGroupChildren ?? defaultSortGroupChildren),
                },
                hostGroupId === undefined
                  ? undefined
                  : {
                      nodeId: hostAxisGroupSegment(hostGroupId, entry.id),
                      sourceRowId: rowIdBySegment.get(hostAxisGroupSegment(hostGroupId, entry.id)),
                    },
              ),
        );
      };
      const visit = (group: ControlListGroup): TreeNode<ControlNodeData> | undefined => {
        const children = [
          ...(group.children ?? []).flatMap((child) => visit(child) ?? []),
          ...own(group.animatableIds ?? [], group.id),
        ];
        if (children.length === 0) return undefined;
        const childIds = descendantAnimatableIds(children);
        return {
          id: hostGroupSegment(group.id),
          data: {
            kind: "group",
            groupId: group.id,
            label: group.label,
            childAnimatableIds: childIds,
            // The track list builds a row for each of the host's groups that
            // holds tracks (`controlGroups`), in the host groups' own id space.
            sourceRowId: groupRowIdByTreeId.get(group.id),
            addable: childIds.some((id) => !rowByAnimatableId.has(id) && !addTrackRefusal?.(id)),
            hostGroup: true,
          },
          children,
        };
      };
      // A control the host's groups do not place still shows, after the
      // groups, as the track list shows its track (`computeDefaultSourcesFromInstance`).
      const placed = new Set<string>();
      const place = (group: ControlListGroup) => {
        group.animatableIds?.forEach((id) => placed.add(id));
        group.children?.forEach(place);
      };
      tree.forEach(place);
      const unplaced = resolvedAnimatables
        .map((animatable) => animatable.id)
        .filter((id) => !placed.has(id));
      return [...tree.flatMap((group) => visit(group) ?? []), ...own(unplaced)];
    }

    return [
      ...groups.map((bucket) => axisGroup(bucket)),
      ...ungrouped.map((animatable) => leaf(animatable.id)),
    ];
  }, [
    controlOverrides,
    getGroupLabel,
    groupRowIdByChildKey,
    groupRowIdByGroupId,
    groups,
    resolvedAnimatables,
    rowByAnimatableId,
    rowsForInstance,
    addTrackRefusal,
    sortGroupChildren,
    tree,
    ungrouped,
  ]);

  // Collapse is kept as each group row's expanded flag (`expandedGroups`, or
  // the list's own), keyed by the row's node id so a host group and an axis
  // group sharing an id stay apart, and defaulting to `defaultExpanded`; the
  // tree hook reads it as the set of collapsed groups.
  const { collapsedIds, groupIdByNode } = useMemo(() => {
    const ids: string[] = [];
    const groupIds = new Map<string, string>();
    const walk = (list: TreeNode<ControlNodeData>[]) =>
      list.forEach((node) => {
        if (!node.children?.length) return;
        if (node.data.kind === "group") groupIds.set(node.id, node.data.groupId);
        if (!(expandedLookup[node.id] ?? defaultExpanded)) ids.push(node.id);
        walk(node.children);
      });
    walk(nodes);
    return { collapsedIds: ids, groupIdByNode: groupIds };
  }, [defaultExpanded, expandedLookup, nodes]);

  const handleToggle = (nodeId: string, expanded: boolean) => {
    const next = { ...expandedLookup, [nodeId]: expanded };
    if (expandedGroups && onExpandedGroupsChange) {
      onExpandedGroupsChange(next);
    } else {
      setLocalExpandedGroups(next);
      onExpandedGroupsChange?.(next);
    }
    // A host reads its own group id, not the row's node id.
    onGroupToggle?.(groupIdByNode.get(nodeId) ?? nodeId, expanded);
  };
  const collapse = useCollapsibleTree({
    collapsed: collapsedIds,
    onCollapsedChange: (next) => {
      const before = new Set(collapsedIds);
      for (const id of new Set([...before, ...next]))
        if (before.has(id) !== next.has(id)) handleToggle(id, !next.has(id));
    },
  });
  const controlRows = useMemo(
    () => flattenTree(nodes, { isCollapsed: collapse.isCollapsed }),
    [collapse.isCollapsed, nodes],
  );
  const navPositions = useMemo(
    () => rowNavPositions(controlRows.map((row) => row.depth)),
    [controlRows],
  );
  const [cursor, setCursor] = useState(0);
  const safeCursor = Math.min(cursor, Math.max(0, controlRows.length - 1));
  const nav = useMemo(() => ({ highlight: setCursor }), []);
  const followRows = useMemo(() => cursorFollowingRows(setCursor), []);

  const refusalsOf = (ids: readonly string[]) => {
    if (!addTrackRefusal) return undefined;
    const refusals = Object.fromEntries(
      ids.flatMap((id) => {
        const reason = addTrackRefusal(id);
        return reason ? [[id, reason]] : [];
      }),
    );
    return Object.keys(refusals).length ? refusals : undefined;
  };
  const hasRows = controlRows.length > 0;

  return (
    <TrackMenuProvider>
      <div className={clsx("flex h-full w-full flex-col", className)}>
        {hasRows && (
          <RowNavContext.Provider value={nav}>
            <TreeNavRoot
              highlightedIndex={safeCursor}
              onHighlightedIndexChange={followRows}
              total={controlRows.length}
              ariaLabel="Controls"
              className={clsx("flex flex-col gap-0 outline-none", listClassName)}
            >
              <AnimatePresence>
                {controlRows.map((flatRow, index) => {
                  const row = flatRow.data;
                  const navPosition = navPositions[index];
                  if (row.kind === "group") {
                    const groupOverrides = getGroupProps?.({
                      groupId: row.groupId,
                      label: row.label,
                      childAnimatableIds: row.childAnimatableIds,
                      sourceRowId: row.sourceRowId,
                      expanded: flatRow.expanded,
                      addable: row.addable,
                      hostGroup: row.hostGroup ?? false,
                    });
                    const {
                      sourceRowId: overrideSourceRowId,
                      label: overrideLabel,
                      expanded: overrideExpanded,
                      addable: overrideAddable,
                      onToggle: overrideOnToggle,
                      ...groupProps
                    } = groupOverrides ?? {};
                    const resolvedSourceRowId = overrideSourceRowId ?? row.sourceRowId;
                    const resolvedLabel = overrideLabel ?? row.label;
                    const resolvedExpanded = overrideExpanded ?? flatRow.expanded;
                    const resolvedAddable = overrideAddable ?? row.addable;

                    return (
                      <motion.div
                        key={`group-${flatRow.id}`}
                        initial={{ opacity: 0, y: -20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{
                          opacity: 0,
                          y: -20,
                          transition: { duration: 0.15, ease: "easeInOut" },
                        }}
                        className={itemClassName}
                      >
                        <AnimatableControl
                          kind="group"
                          groupId={row.groupId}
                          label={resolvedLabel}
                          childAnimatableIds={row.childAnimatableIds}
                          sourceRowId={resolvedSourceRowId}
                          namespaceId={sourceNamespaceId}
                          expanded={resolvedExpanded}
                          addable={resolvedAddable}
                          hostGroup={row.hostGroup}
                          addTrackRefusals={refusalsOf(row.childAnimatableIds)}
                          depth={flatRow.depth}
                          navPosition={navPosition}
                          onToggle={(next) => {
                            collapse.setCollapsed(flatRow.id, !next);
                            overrideOnToggle?.(next);
                          }}
                          {...groupProps}
                        />
                      </motion.div>
                    );
                  }

                  const leafMode: AnimatableControlMode = row.sourceRowId
                    ? "track"
                    : "track-missing";
                  const leafOverrides = getLeafProps?.({
                    animatableId: row.animatableId,
                    sourceRowId: row.sourceRowId,
                    mode: leafMode,
                  });
                  const {
                    sourceRowId: overrideSourceRowId,
                    mode: overrideMode,
                    ...leafProps
                  } = leafOverrides ?? {};
                  const resolvedSourceRowId = overrideSourceRowId ?? row.sourceRowId;
                  const resolvedMode =
                    overrideMode ?? (resolvedSourceRowId ? "track" : "track-missing");

                  return (
                    <motion.div
                      key={row.animatableId}
                      initial={{ opacity: 0, y: -20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{
                        opacity: 0,
                        y: -20,
                        transition: { duration: 0.15, ease: "easeInOut" },
                      }}
                      className={itemClassName}
                    >
                      <AnimatableControl
                        animatableId={row.animatableId}
                        sourceRowId={resolvedSourceRowId}
                        namespaceId={sourceNamespaceId}
                        mode={resolvedMode}
                        addTrackRefusal={addTrackRefusal?.(row.animatableId)}
                        depth={flatRow.depth}
                        navPosition={navPosition}
                        {...leafProps}
                      />
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </TreeNavRoot>
          </RowNavContext.Provider>
        )}
      </div>
    </TrackMenuProvider>
  );
}

/** Every control id beneath a set of nodes, in drawing order. */
function descendantAnimatableIds(nodes: TreeNode<ControlNodeData>[]): string[] {
  return nodes.flatMap((node) =>
    node.data.kind === "animatable"
      ? [node.data.animatableId]
      : descendantAnimatableIds(node.children ?? []),
  );
}

function defaultSortByName(left: AnimatableValue, right: AnimatableValue): number {
  const leftLabel = left.name ?? left.id;
  const rightLabel = right.name ?? right.id;
  return leftLabel.localeCompare(rightLabel);
}

function defaultSortGroupChildren(left: AnimatableValue, right: AnimatableValue): number {
  const leftOrder = left.group?.order ?? Number.POSITIVE_INFINITY;
  const rightOrder = right.group?.order ?? Number.POSITIVE_INFINITY;
  if (leftOrder !== rightOrder) {
    return leftOrder - rightOrder;
  }
  return defaultSortByName(left, right);
}

function defaultSortGroups(left: GroupBucket, right: GroupBucket): number {
  return left.label.localeCompare(right.label);
}

/**
 * A person's name for the control a group's items are the axes of, as the
 * track list names that group: only when every item belongs to that one
 * control, since one control's name is not a group of several's.
 */
function groupOverrideName(
  items: readonly AnimatableValue[],
  overrides: ControlOverrides | undefined,
): string | undefined {
  const controls = new Set(items.map((item) => controlParentId(item.id)));
  if (controls.size !== 1) return undefined;
  const [control] = controls;
  return overriddenName(overrides, control);
}

function resolveGroupLabel(
  animatable: AnimatableValue,
  groupId: string,
  getGroupLabel?: (groupId: string, animatable: AnimatableValue) => string,
): string {
  if (getGroupLabel) {
    return getGroupLabel(groupId, animatable);
  }
  const axis = animatable.group?.axis;
  if (axis && animatable.name) {
    const suffix = ` ${(axis as string).toUpperCase()}`;
    if (animatable.name.endsWith(suffix)) {
      return animatable.name.slice(0, -suffix.length);
    }
  }
  return animatable.name ?? groupId;
}

function resolveGroupRowId(
  groupId: string,
  childIds: string[],
  rowByAnimatableId: Map<string, string>,
): string | undefined {
  const anchorChildId = childIds.find((id) => rowByAnimatableId.has(id));
  if (!anchorChildId) return undefined;
  const anchorRowId = rowByAnimatableId.get(anchorChildId);
  if (!anchorRowId) return undefined;
  const [namespaceId, instanceId] = anchorRowId.split("/");
  if (!namespaceId || !instanceId) return undefined;
  return `${namespaceId}/${instanceId}/${groupId}`;
}
