import { shallow } from "zustand/shallow";
import type {
  AnimationApi,
  AnimationData,
  AnimationStoreGetter,
  AnimationStoreSetter,
} from "../store-types";
import { Source, SourceGroup, SourceTrack } from "../types";
import { computeDefaultSourcesFromInstance, entityRowId } from "../functions";
import { collectSourcesByInstance as collectSourcesByInstanceFromTree } from "../functions/source-tree-utils";
import { GROUP_TYPES } from "../constants";

/**
 * Updates the global source tree and per-instance index when namespaces,
 * animations, tracks, or animatables change.
 *
 * Produces:
 * - `globalSourceTree`: Full hierarchy with entity/instance group wrapping
 *   (entity → instance → composite groups → tracks). Entity/instance groups
 *   are omitted when only one entity or one instance exists (auto-collapse),
 *   except that an entity the host checks as a whole
 *   (`hostEntityViolations`) keeps its entity's row, where its own violations
 *   sit.
 * Per-instance sources are built internally then wrapped into the tree.
 */
export function updateGlobalSources(
  api: AnimationApi,
  set: AnimationStoreSetter,
  get: AnimationStoreGetter,
): () => void {
  return api.subscribe(
    (state: AnimationData) => ({
      namespaces: state.namespaces,
      animations: state.animations,
      tracks: state.tracks,
      animatables: state.animatables,
      controlOverrides: state.controlOverrides,
      controlGroups: state.controlGroups,
      // Which entities the host checks as a whole, as one string, so a host
      // writing new violations rebuilds no tree.
      checkedEntities: Object.keys(state.hostEntityViolations ?? {})
        .sort()
        .join("\n"),
    }),
    ({
      namespaces,
      animations,
      tracks,
      animatables,
      controlOverrides,
      controlGroups,
      checkedEntities,
    }) => {
      const previousTree = get().globalSourceTree;
      const previousByInstance = collectSourcesByInstanceFromTree(previousTree);

      // Step 1: Build per-instance sources with state preservation
      const sourcesByInstance: Record<string, Source[]> = {};

      const namespaceEntries = Object.entries(namespaces);

      for (const [namespaceId, namespace] of namespaceEntries) {
        const animationInstances = Object.values(namespace.animationInstances);
        for (const animationInstance of animationInstances) {
          const sources = computeDefaultSourcesFromInstance(
            namespaceId,
            animationInstance,
            animations,
            animatables,
            tracks,
            controlOverrides,
            controlGroups?.[namespaceId],
          );
          sourcesByInstance[animationInstance.id] = mergeSourceState(
            sources,
            previousByInstance[animationInstance.id],
          );
        }
      }

      // Step 2: Build the full tree with entity/instance wrapping.
      //
      // Hierarchy depth is decided GLOBALLY rather than per-entity so all
      // entities render at the same depth. If any single entity has more
      // than one animation instance, the instance wrapper is shown for
      // every entity (even those with one instance) so the tree is
      // consistently structured. Same logic for the entity wrapper: shown
      // for all when there's more than one entity, or when the host checks
      // an entity as a whole, whose own violations sit on its row. Without
      // this, an entity with one instance would skip a level while a sibling
      // with two would not, producing visually mismatched depths.
      const totalNamespaces = namespaceEntries.length;
      const checked = new Set(checkedEntities.split("\n"));
      const showEntityLevel =
        totalNamespaces > 1 || namespaceEntries.some(([namespaceId]) => checked.has(namespaceId));
      const maxInstancesPerNamespace = namespaceEntries.reduce(
        (max, [, namespace]) => Math.max(max, Object.keys(namespace.animationInstances).length),
        0,
      );
      const showInstanceLevel = maxInstancesPerNamespace > 1;

      const globalSourceTree: Source[] = [];

      for (const [namespaceId, namespace] of namespaceEntries) {
        const instanceEntries = Object.values(namespace.animationInstances);

        // Collect instance-level groups (or direct sources if no instance grouping)
        const namespaceSources: Source[] = [];

        for (const instance of instanceEntries) {
          const instanceSources = sourcesByInstance[instance.id] ?? [];
          if (instanceSources.length === 0) continue;

          if (showInstanceLevel) {
            // Wrap in an instance-level group
            const animationName = animations[instance.animationId]?.name ?? "Unnamed Animation";
            const instanceGroupId = `instance:${namespaceId}/${instance.id}`;

            // Preserve expanded state from previous tree
            const prevExpanded = findPreviousExpanded(previousTree, instanceGroupId);

            const instanceGroup: SourceGroup = {
              id: instanceGroupId,
              groupId: instanceGroupId,
              name: animationName,
              animationId: instance.animationId,
              namespaceId,
              instanceId: instance.id,
              type: "instance",
              expanded: prevExpanded ?? true,
              children: instanceSources,
            };
            namespaceSources.push(instanceGroup);
          } else {
            // Single instance — add sources directly (no instance group)
            namespaceSources.push(...instanceSources);
          }
        }

        if (namespaceSources.length === 0) continue;

        if (showEntityLevel) {
          // Wrap in an entity-level group
          const entityGroupId = entityRowId(namespaceId);
          const prevExpanded = findPreviousExpanded(previousTree, entityGroupId);

          const entityGroup: SourceGroup = {
            id: entityGroupId,
            groupId: entityGroupId,
            name: namespace.name,
            animationId: "",
            namespaceId,
            instanceId: "",
            type: "entity",
            expanded: prevExpanded ?? true,
            children: namespaceSources,
          };
          globalSourceTree.push(entityGroup);
        } else {
          // Single entity — add sources directly (no entity group)
          globalSourceTree.push(...namespaceSources);
        }
      }

      set({
        globalSourceTree,
      });
    },
    {
      // Re-derive whenever any input ref changes. The previous custom equality
      // checked only the SET of track IDs, missing changes to track contents
      // (animatable assignments, group membership, settings). On a server-side
      // animation push that preserved track IDs, the tree stayed stale and
      // downstream consumers operated on a tree that no longer reflected the
      // current track structure.
      equalityFn: shallow,
      fireImmediately: true,
    },
  );
}

/**
 * Carries an instance's previous source state (a group's expanded flag, a
 * track's muted, visible, locked and readonly flags) into its new sources.
 * A source is matched by id anywhere in the instance's previous tree, not
 * only under the same parent: a track moves to another group when the host's
 * control groups arrive after it, or move a control, and keeps its flags.
 */
function mergeSourceState(next: Source[], previous?: Source[]): Source[] {
  if (!previous || previous.length === 0) {
    return next;
  }
  const previousById = new Map<string, Source>();
  const index = (sources: Source[]) =>
    sources.forEach((source) => {
      previousById.set(source.id, source);
      if (GROUP_TYPES.has(source.type)) index((source as SourceGroup).children);
    });
  index(previous);
  return mergeWith(next, previousById);
}

function mergeWith(next: Source[], previousById: ReadonlyMap<string, Source>): Source[] {
  return next.map((source) => {
    const previousSource = previousById.get(source.id);
    if (GROUP_TYPES.has(source.type)) {
      const group = source as SourceGroup;
      const previousGroup =
        previousSource && GROUP_TYPES.has(previousSource.type)
          ? (previousSource as SourceGroup)
          : undefined;
      return {
        ...group,
        expanded: previousGroup?.expanded ?? group.expanded,
        children: mergeWith(group.children, previousById),
      };
    }
    const track = source as SourceTrack;
    const previousTrack =
      previousSource && !GROUP_TYPES.has(previousSource.type)
        ? (previousSource as SourceTrack)
        : undefined;
    return {
      ...track,
      muted: previousTrack?.muted ?? track.muted,
      visible: previousTrack?.visible ?? track.visible,
      locked: previousTrack?.locked ?? track.locked,
      readonly: previousTrack?.readonly ?? track.readonly,
    };
  });
}

/**
 * Find the previous expanded state for a group by ID in the old tree.
 */
function findPreviousExpanded(tree: Source[], targetId: string): boolean | undefined {
  for (const source of tree) {
    if (source.id === targetId && GROUP_TYPES.has(source.type)) {
      return (source as SourceGroup).expanded;
    }
    if (GROUP_TYPES.has(source.type)) {
      const found = findPreviousExpanded((source as SourceGroup).children, targetId);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}
