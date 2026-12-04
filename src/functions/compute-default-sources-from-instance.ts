import { RawValue, AnimatableValue, AnimatableGroupType } from "@semio/data";
import { GROUP_TYPES } from "../constants";
import { Animation, AnimationInstance, Source, SourceGroup, SourceTrack, Track } from "../types";
import type { TrackGroup } from "../types/data/track-group";
import type { ControlListGroup } from "../types/data/control-group";
import { getIconCode } from "./get-icon-code";
import type { ControlOverrides } from "./control-appearance";
import { groupDerivedTracks } from "./group-derived-tracks";
import { hostAxisGroupSegment, hostGroupSegment } from "./host-group-row";

const DEFAULT_SOURCE_TRACK_FLAGS = { visible: true, locked: false } as const;

export function computeDefaultSourcesFromInstance(
  namespaceId: string,
  animationInstance: AnimationInstance,
  animations: Record<string, Animation>,
  animatables: Record<string, AnimatableValue>,
  tracks: Record<string, Track<RawValue>>,
  controlOverrides?: ControlOverrides,
  controlGroups?: ControlListGroup[],
): Source[] {
  const sources: Source[] = [];

  const animation = animations[animationInstance.animationId];
  if (!animation) {
    console.warn(`Animation with ID ${animationInstance.animationId} not found.`);
    return sources;
  }

  // Tracks grouped by what they are: a vector's axes under one row, the
  // rest each a row of its own. Inside a host group, an axis group's row is
  // scoped to it, since another host group can hold the vector's other axes.
  const derivedSources = (trackIds: string[], hostGroupId?: string): Source[] => {
    const derived: Source[] = [];
    const grouped = groupDerivedTracks(trackIds, tracks, animatables, controlOverrides);
    grouped.forEach((group) => {
      const hasMultipleChildren = group.children.length > 1;
      const hasDerivedAxis = group.children.some((child) => child.axis);
      const shouldGroup = hasMultipleChildren || hasDerivedAxis;
      const groupName =
        group.name ??
        tracks[group.baseTrackId]?.groupName ??
        group.children[0]?.track.groupName ??
        group.children[0]?.track.name ??
        group.baseTrackId;

      const parentType = group.parentAnimatable?.type;
      const groupType = getGroupType(group.groupType, parentType);

      if (shouldGroup) {
        const childrenSources: SourceTrack[] = group.children.map((child) => {
          const childAnimatable =
            child.derivedAnimatable ??
            animatables[child.track.animatableId] ??
            group.parentAnimatable;
          return {
            id: `${namespaceId}/${animationInstance.id}/${child.trackId}`,
            animationId: animation.id,
            namespaceId,
            instanceId: animationInstance.id,
            trackId: child.trackId,
            animatableId: child.track.animatableId,
            type: "number",
            iconCode: childAnimatable
              ? getIconCode(childAnimatable.type, childAnimatable.pub?.units)
              : undefined,
            muted: child.track.settings?.muted ?? false,
            ...DEFAULT_SOURCE_TRACK_FLAGS,
          };
        });

        const representative =
          group.children[0]?.derivedAnimatable ??
          animatables[group.children[0]?.track.animatableId] ??
          group.parentAnimatable;

        const segment =
          hostGroupId === undefined
            ? group.baseTrackId
            : hostAxisGroupSegment(hostGroupId, group.baseTrackId);
        derived.push({
          id: `${namespaceId}/${animationInstance.id}/${segment}`,
          animationId: animation.id,
          namespaceId,
          instanceId: animationInstance.id,
          name: groupName ?? group.parentAnimatable?.name ?? group.baseTrackId,
          groupId: group.baseTrackId,
          type: groupType,
          iconCode: representative
            ? getIconCode(
                groupType as
                  | "string"
                  | "number"
                  | "boolean"
                  | "vector2"
                  | "vector3"
                  | "euler"
                  | "rgb"
                  | "hsl"
                  | "group",
                representative.pub?.units,
              )
            : undefined,
          children: childrenSources,
          expanded: true,
        });
      } else {
        const child = group.children[0];
        if (!child) return;
        const animatable = animatables[child.track.animatableId];
        derived.push({
          id: `${namespaceId}/${animationInstance.id}/${child.trackId}`,
          animationId: animation.id,
          namespaceId,
          instanceId: animationInstance.id,
          trackId: child.trackId,
          animatableId: child.track.animatableId,
          type: (animatable?.type as "string" | "number" | "boolean") ?? "number",
          iconCode: animatable ? getIconCode(animatable.type, animatable.pub?.units) : undefined,
          muted: child.track.settings?.muted ?? false,
          ...DEFAULT_SOURCE_TRACK_FLAGS,
        });
      }
    });

    return derived;
  };

  if (controlGroups && controlGroups.length > 0) {
    const byAnimatable = new Map<string, string[]>();
    for (const trackId of animation.tracks) {
      const animatableId = tracks[trackId]?.animatableId;
      if (animatableId === undefined) continue;
      byAnimatable.set(animatableId, [...(byAnimatable.get(animatableId) ?? []), trackId]);
    }
    const placed = new Set<string>();
    const visitControlGroup = (group: ControlListGroup): SourceGroup | undefined => {
      const nested = (group.children ?? []).flatMap((child) => visitControlGroup(child) ?? []);
      const own = (group.animatableIds ?? [])
        .flatMap((animatableId) => byAnimatable.get(animatableId) ?? [])
        .filter((trackId) => !placed.has(trackId));
      own.forEach((trackId) => placed.add(trackId));
      const children = [...nested, ...derivedSources(own, group.id)];
      if (children.length === 0) return undefined;
      return {
        id: `${namespaceId}/${animationInstance.id}/${hostGroupSegment(group.id)}`,
        groupId: group.id,
        name: group.label,
        animationId: animation.id,
        namespaceId,
        instanceId: animationInstance.id,
        type: "group",
        expanded: true,
        children,
        hostOwned: true,
      };
    };
    controlGroups.forEach((group) => {
      const source = visitControlGroup(group);
      if (source) sources.push(source);
    });
    // A track on a control the host does not place still shows, after the groups.
    sources.push(...derivedSources(animation.tracks.filter((trackId) => !placed.has(trackId))));
    return sources;
  }

  const groups = animation.groups ?? [];

  if (groups.length > 0) {
    const visitGroup = (group: TrackGroup): SourceGroup => {
      const childSources: Source[] = group.children.map((child) => {
        if (typeof child === "string") {
          const track = tracks[child];
          if (!track) {
            const fallbackSource: SourceTrack = {
              id: `${namespaceId}/${animationInstance.id}/${child}`,
              animationId: animation.id,
              namespaceId,
              instanceId: animationInstance.id,
              trackId: child,
              animatableId: child,
              type: "number",
              muted: false,
              ...DEFAULT_SOURCE_TRACK_FLAGS,
            };
            return fallbackSource;
          }
          const animatable = animatables[track.animatableId];
          const sourceTrack: SourceTrack = {
            id: `${namespaceId}/${animationInstance.id}/${track.id}`,
            animationId: animation.id,
            namespaceId,
            instanceId: animationInstance.id,
            trackId: track.id,
            animatableId: track.animatableId,
            type: (animatable?.type as "string" | "number" | "boolean") ?? "number",
            iconCode: animatable ? getIconCode(animatable.type, animatable.pub?.units) : undefined,
            muted: track.settings?.muted ?? false,
            ...DEFAULT_SOURCE_TRACK_FLAGS,
          };
          return sourceTrack;
        }
        return visitGroup(child);
      });

      return {
        id: `${namespaceId}/${animationInstance.id}/${group.id}`,
        groupId: group.id,
        name: group.name,
        animationId: animation.id,
        namespaceId,
        instanceId: animationInstance.id,
        type: "group",
        expanded: true,
        children: childSources,
      };
    };

    groups.forEach((group) => sources.push(visitGroup(group)));
    return sources;
  }

  return derivedSources(animation.tracks);
}

function getGroupType(groupType?: string, parentType?: string): AnimatableGroupType {
  if (groupType && GROUP_TYPES.has(groupType as string)) {
    return groupType as AnimatableGroupType;
  } else if (parentType && GROUP_TYPES.has(parentType as string)) {
    return parentType as AnimatableGroupType;
  } else {
    return AnimatableGroupType.Group;
  }
}
