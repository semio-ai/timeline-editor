import type { AnimatableValue, DeprecatedComplexAnimatableValue, RawValue } from "@semio/data";
import type { Track } from "../types";
import { controlParentId, overriddenName, type ControlOverrides } from "./control-appearance";

type AnimatableValueLike = AnimatableValue | DeprecatedComplexAnimatableValue;

export interface DerivedTrackGroupChild {
  trackId: string;
  track: Track<RawValue>;
  axis?: string;
  derivedAnimatable?: AnimatableValueLike;
}

export interface DerivedTrackGroup {
  baseTrackId: string;
  groupId?: string;
  groupType?: string;
  parentAnimatable?: AnimatableValueLike;
  name?: string;
  children: DerivedTrackGroupChild[];
}

export function groupDerivedTracks(
  trackIds: string[],
  tracks: Record<string, Track<RawValue>>,
  animatables: Record<string, AnimatableValueLike>,
  controlOverrides?: ControlOverrides,
): DerivedTrackGroup[] {
  const groups = new Map<string, DerivedTrackGroup>();
  // The controls each group's tracks belong to.
  const groupControls = new Map<string, Set<string>>();

  trackIds.forEach((trackId) => {
    const track = tracks[trackId];
    if (!track) return;

    const segments = trackId.split(".");
    const inferredBaseTrackId = segments[0];
    const animatable = animatables[track.animatableId];
    const groupInfo =
      animatable && typeof animatable === "object"
        ? (animatable as { group?: AnimatableValue["group"] }).group
        : undefined;
    const baseTrackId = groupInfo?.id ?? inferredBaseTrackId;
    const axis = groupInfo?.axis ?? (segments.length > 1 ? segments.slice(1).join(".") : undefined);

    const derivedAnimatable = animatable;
    const parentAnimatableId = controlParentId(track.animatableId);
    const parentAnimatable = animatables[parentAnimatableId] ?? derivedAnimatable;

    const groupName = track.groupName;
    const preferredName =
      groupName ?? parentAnimatable?.name ?? derivedAnimatable?.name ?? track.name;
    const bucket: DerivedTrackGroup = groups.get(baseTrackId) ?? {
      baseTrackId,
      groupId: groupInfo?.id,
      groupType: groupInfo?.type,
      parentAnimatable,
      name: groupName ?? parentAnimatable?.name ?? derivedAnimatable?.name ?? baseTrackId,
      children: [],
    };
    bucket.parentAnimatable = parentAnimatable ?? bucket.parentAnimatable;
    bucket.name =
      groupName ?? bucket.name ?? parentAnimatable?.name ?? preferredName ?? baseTrackId;
    bucket.groupId = groupInfo?.id ?? bucket.groupId;
    bucket.groupType = groupInfo?.type ?? bucket.groupType;

    bucket.children.push({
      trackId,
      track,
      axis,
      derivedAnimatable,
    });
    groups.set(baseTrackId, bucket);
    const controls = groupControls.get(baseTrackId) ?? new Set<string>();
    controls.add(parentAnimatableId);
    groupControls.set(baseTrackId, controls);
  });

  // A person's name for a control leads the group name its tracks store, but
  // only for a group whose tracks are all that one control's: in a group of
  // several controls, one control's name is not the group's.
  groups.forEach((bucket, baseTrackId) => {
    const controls = groupControls.get(baseTrackId);
    if (controls?.size !== 1) return;
    const [control] = controls;
    bucket.name = overriddenName(controlOverrides, control) ?? bucket.name;
  });

  return Array.from(groups.values());
}
