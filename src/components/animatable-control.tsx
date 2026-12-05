import { type ReactNode, memo, useCallback, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { uniq } from "lodash";
import {
  StaticIcon,
  Size,
  TextField,
  ToggleSquare,
  Dropdown,
  ContextMenu,
  Button,
  Tooltip,
} from "@semio/ui";
import type { AnimatableValue, RawValue } from "@semio/data";
import {
  useActiveAnimationId,
  useAnimationStore,
  useColors,
  useControlMenu,
  useEditableLabel,
  useAnimatableEmphasis,
  useRowBackground,
  useRowEmphasis,
} from "../hooks";
import { AnimationActions, AnimationData, ControlStripMode } from "../store-types";
import { SourceRow, SourceRowData } from "../types";
import { getIconCode, getSemanticLabelForIconCode } from "../functions/get-icon-code";
import { controlRowLabel } from "../functions/control-appearance";
import { isAnimatableEmphasized } from "../functions/emphasis";
import { COMPLEX_TYPES, DEFAULT_COLOR } from "../constants";
import { usePlayer } from "../hooks/use-player";
import { useKeyValue } from "../hooks/use-key-value";
import { AnimatableNumberField } from "./animatable-number-field";
import { TrackControl } from "./track-control";
import { DataIcon } from "./data-icon";
import {
  ControlRow,
  ControlStrip,
  GroupToggle,
  TrackPropertiesStrip,
  type TrackPropertiesStripProps,
} from "./controls";
import { ViolationMarker } from "./controls/violation-marker";
import {
  useControlStatusItems,
  useGroupStatusItems,
  type RowStatusItem,
} from "./controls/label-with-notice";
import { RowNavItem, type RowNavPosition } from "./controls/row-nav-item";
import { KeyStrip } from "./key-strip";
import {
  AnimatableLeafMenuContent,
  AnimatableGroupMenuContent,
} from "./canvas-sheet/context-menus";
import { useTrackMenuState } from "./track-menu-context";

export type AnimatableControlMode = "track" | "track-missing" | "direct";

/** A direct control's marker counts no track for Selected Tracks. */
const NO_TRACKS: readonly string[] = [];
/** A group given no child list. */
const NO_CHILDREN: readonly string[] = [];

export interface AnimatableControlBaseProps {
  /** Host-supplied property state for direct controls and mixed groups. */
  propertyControls?: TrackPropertiesStripProps;
  disabled?: boolean;
  /** The row's place in its list's keyboard navigation; none outside a navigable list. */
  navPosition?: RowNavPosition;
  /**
   * The namespace the controlled animatables live in. A control hovered with
   * it emphasizes its animatables on every surface that shows them, track or
   * no track; without it, only a control with a row emphasizes, by its row.
   */
  namespaceId?: string;
}

export interface AnimatableLeafControlProps extends AnimatableControlBaseProps {
  kind?: "animatable";
  animatableId: string;
  /**
   * Optional row id to reuse existing track-row behavior (prev/next/key).
   * When provided and resolvable, this component delegates to TrackControl.
   */
  sourceRowId?: string;
  /**
   * Explicit mode override. Defaults to "track" when sourceRowId is provided, otherwise "direct".
   */
  mode?: AnimatableControlMode;
  /**
   * The key the direct editor reads its value from in the injected `DataStore`
   * (`DataStoreContext`). If omitted, the animatable default is used.
   */
  valueLookupKey?: string;
  /**
   * Callback for direct/track-missing value edits.
   */
  onValueChange?: (value: RawValue | ((current: RawValue) => RawValue)) => void;
  /** Allow an armed direct boolean control to be switched off during playback. */
  allowDisarmDuringPlayback?: boolean;
  /**
   * Callback for adding a track when in track-missing mode.
   */
  onAddTrack?: () => void;
  /**
   * Why the host takes no track for this control (an arming input, which is
   * a person's command and never animated): Add Track is then unavailable,
   * its tooltip saying why, rather than offered and refused.
   */
  addTrackRefusal?: string;
  /**
   * Optional override for the label shown in the value editor.
   */
  label?: string;
  /**
   * Callback to rename the animatable (used for direct/track-missing modes).
   */
  onRename?: (name: string) => void;
  /** Tree nesting depth for indentation (0 = top-level). */
  depth?: number;
  /**
   * Rendered in the row's status slot beside its marker, and never visible:
   * a host's marks for the row's styling (a hovered control's). Statements
   * about the control go in `statusItems`, which the marker lists.
   */
  notice?: ReactNode;
  /**
   * What the host says about this control beyond what it says about its
   * track (`RowNoticeContext`), such as a paired device holding another value
   * of it. The row's status marker lists them with the rest.
   */
  statusItems?: readonly RowStatusItem[];
}

export interface AnimatableGroupControlProps extends AnimatableControlBaseProps {
  kind: "group";
  groupId: string;
  label?: string;
  childAnimatableIds?: string[];
  expanded?: boolean;
  onToggle?: (expanded: boolean) => void;
  onRename?: (name: string) => void;
  onAddTrack?: () => void;
  addable?: boolean;
  /**
   * Optional row id to enable key strip interactions when a matching group row exists.
   */
  sourceRowId?: string;
  /**
   * One of the host's control groups. Its label is the host's structure, not
   * a name for the tracks beneath it, so adding them leaves each its own
   * group name.
   */
  hostGroup?: boolean;
  /**
   * Why the host takes no track for some of the group's controls, by control
   * id (each leaf's `addTrackRefusal`). Add All Tracks skips them, and is
   * unavailable, with the reason, when they are all it would add.
   */
  addTrackRefusals?: Readonly<Record<string, string>>;
  /** Tree nesting depth for indentation (0 = top-level). */
  depth?: number;
}

export type AnimatableControlProps = AnimatableLeafControlProps | AnimatableGroupControlProps;

function AnimatableLeafControl({
  animatableId,
  sourceRowId,
  mode,
  valueLookupKey,
  onValueChange,
  allowDisarmDuringPlayback = false,
  onAddTrack,
  addTrackRefusal,
  label,
  onRename,
  disabled = false,
  propertyControls,
  depth = 0,
  navPosition,
  notice,
  statusItems,
  namespaceId,
}: AnimatableLeafControlProps) {
  const resolvedMode: AnimatableControlMode = mode ?? (sourceRowId ? "track" : "direct");
  const stripMode = useAnimationStore((state) => state.preferences.controlStripMode);
  const running = usePlayer(useShallow((state) => state.player.running));

  const sourceRow = useAnimationStore(
    useShallow((state) => (sourceRowId ? state.instancedTrackSources[sourceRowId] : undefined)),
  );
  const setControlOverride = useAnimationStore((state) => state.setControlOverride);
  const overrideName = useAnimationStore((state) => state.controlOverrides?.[animatableId]?.name);
  const { animations, tracks, createTrack } = useAnimationStore(
    useShallow((state) => ({
      animations: state.animations,
      tracks: state.tracks,
      createTrack: state.createTrack,
    })),
  );

  const animatable = useAnimationStore(useShallow((state) => state.animatables[animatableId]));

  // The current value subscription has moved into `DirectAnimatableEditor`
  // (the leaf that actually displays the value). Subscribing here would
  // re-render this component (and therefore ControlRow + the radix
  // ContextMenu/Dropdown plumbing wrapped around it) at the player tick
  // rate during playback for every animated track.

  const activeAnimationId = useActiveAnimationId();

  const isActiveAnimationReadonly = useAnimationStore(
    useShallow((state) =>
      activeAnimationId ? Boolean(state.readonlyAnimations[activeAnimationId]) : false,
    ),
  );

  const hasTrackInActiveAnimation = useMemo(() => {
    if (!activeAnimationId) return false;
    const animation = animations[activeAnimationId];
    if (!animation) return false;
    return animation.tracks.some((trackId) => tracks[trackId]?.animatableId === animatableId);
  }, [activeAnimationId, animations, tracks, animatableId]);

  const canAutoCreateTrack =
    Boolean(activeAnimationId) &&
    Boolean(animatable) &&
    !COMPLEX_TYPES.has(animatable?.type ?? "number") &&
    !hasTrackInActiveAnimation &&
    !isActiveAnimationReadonly;

  const handleAddTrack = useCallback(() => {
    if (!canAutoCreateTrack || !activeAnimationId || !animatable) return;
    createTrack({}, animatableId, activeAnimationId);
  }, [activeAnimationId, animatable, animatableId, canAutoCreateTrack, createTrack]);

  const color = useColors(animatableId);
  const resolvedColor = disabled || running ? DEFAULT_COLOR : color;
  const iconCode = animatable ? getIconCode(animatable.type, animatable.pub?.units) : "none";

  const canDisarm = !disabled && running && allowDisarmDuringPlayback;
  const handleValueChange = useCallback(
    (value: RawValue | ((current: RawValue) => RawValue)) => {
      if (disabled || (running && !(canDisarm && value === false))) return;
      onValueChange?.(value);
    },
    [canDisarm, disabled, onValueChange, running],
  );

  const displayLabel = useMemo(
    () =>
      controlRowLabel({
        label,
        overrideName,
        axis: animatable?.group?.axis,
        name: animatable?.name,
      }),
    [animatable?.group?.axis, animatable?.name, label, overrideName],
  );

  // Draft-while-focused so the derived label (recomputed by a subscription
  // one render after the rename write) doesn't drop keystrokes.
  const handleRename = useCallback((val: string) => onRename?.(val), [onRename]);
  const labelField = useEditableLabel(displayLabel, handleRename);

  const editorDisabled = disabled || running;
  const addTrackAction = useMemo(() => {
    if (editorDisabled || resolvedMode !== "track-missing" || addTrackRefusal) return undefined;
    return onAddTrack ?? (canAutoCreateTrack ? handleAddTrack : undefined);
  }, [
    editorDisabled,
    resolvedMode,
    addTrackRefusal,
    onAddTrack,
    canAutoCreateTrack,
    handleAddTrack,
  ]);

  const handleChangeColor = useCallback(
    (v: string) => {
      if (!animatable) return;
      setControlOverride(animatableId, { color: v });
    },
    [animatable, animatableId, setControlOverride],
  );

  const leafMenuContent = useMemo(
    () => (
      <AnimatableLeafMenuContent
        color={color}
        disabled={editorDisabled}
        onChangeColor={handleChangeColor}
        onAddTrack={addTrackAction}
      />
    ),
    [color, editorDisabled, handleChangeColor, addTrackAction],
  );

  const { menuOpen, setMenuOpen } = useTrackMenuState();
  const [hovered, setHovered] = useState(false);
  const emphasized = useAnimatableEmphasis(namespaceId, animatableId);
  const setEmphasis = useAnimationStore((state) => state.setEmphasis);
  const emphasisTargets = useMemo(
    () => (namespaceId === undefined ? [] : [{ namespaceId, animatableId }]),
    [namespaceId, animatableId],
  );
  // A direct control has no track row to carry the host's statements, so its
  // own marker does, about its track when it has one.
  const statusTrackId = sourceRow?.data[0]?.trackId ?? animatableId;
  const hostStatusItems = useControlStatusItems(namespaceId, animatableId, statusTrackId);
  const controlStatusItems = useMemo(
    () => [
      ...(statusItems ?? []).map((item) => ({ ...item, trackId: statusTrackId })),
      ...hostStatusItems,
    ],
    [statusItems, hostStatusItems, statusTrackId],
  );

  if (!animatable) {
    return <div className="h-9 w-full animate-pulse rounded bg-neutral-700/30" />;
  }

  if (sourceRow && resolvedMode === "track") {
    return (
      <TrackControl
        sourceRow={sourceRow}
        depthOverride={depth}
        navPosition={navPosition}
        propertyControls={propertyControls}
        notice={notice}
        statusItems={statusItems}
      />
    );
  }

  return (
    <ContextMenu content={leafMenuContent} disabled={menuOpen} onOpenChange={setMenuOpen}>
      <div
        className="relative w-full"
        data-emphasis={hovered || emphasized ? "on" : "off"}
        onMouseEnter={() => {
          setHovered(true);
          setEmphasis(sourceRowId ?? null, emphasisTargets);
        }}
        onMouseLeave={() => {
          setHovered(false);
          setEmphasis(null);
        }}
      >
        <RowNavItem position={navPosition} depth={depth} isGroup={false}>
          <ControlRow
            className="pr-0.5"
            background={hovered || emphasized ? `${resolvedColor}26` : `${resolvedColor}00`}
            depth={depth}
            icon={
              <Tooltip content={getSemanticLabelForIconCode(iconCode)} disabled={false} invert>
                <div>
                  <StaticIcon size={Size.Md} color={resolvedColor}>
                    <DataIcon iconCode={iconCode} />
                  </StaticIcon>
                </div>
              </Tooltip>
            }
            status={
              <>
                {notice}
                <ViolationMarker
                  sourceRowId={sourceRowId ?? `control:${animatableId}`}
                  trackIds={NO_TRACKS}
                  color={resolvedColor}
                  items={controlStatusItems}
                />
              </>
            }
            label={
              <TextField
                size={Size.Sm}
                color={resolvedColor}
                value={labelField.value}
                readOnly={editorDisabled || !onRename}
                outline="hidden"
                onChange={(val) => labelField.onChange(val)}
                onBlur={labelField.onBlur}
                onKeyDown={labelField.onKeyDown}
              />
            }
            editor={
              <DirectAnimatableEditor
                animatable={animatable}
                valueLookupKey={valueLookupKey}
                color={resolvedColor}
                disabled={editorDisabled}
                canDisarm={canDisarm}
                onChange={handleValueChange}
              />
            }
            controls={
              stripMode === ControlStripMode.Properties && propertyControls ? (
                <TrackPropertiesStrip color={resolvedColor} {...propertyControls} />
              ) : (
                <ControlStrip
                  color={resolvedColor}
                  disabled={editorDisabled}
                  prevEnabled={false}
                  nextEnabled={false}
                  prevVisible={false}
                  nextVisible={false}
                  centerIcon="plus"
                  centerAltText="Add Track"
                  centerDisabledReason={addTrackRefusal}
                  onCenter={addTrackAction}
                />
              )
            }
            options={
              <Dropdown
                disabled={editorDisabled || menuOpen}
                onOpenChange={setMenuOpen}
                side="right"
                trigger={
                  <span>
                    <Button
                      size={Size.Xs}
                      className="flex items-center justify-center"
                      visuals="inverted"
                      leftIcon="menu"
                    />
                  </span>
                }
              >
                {leafMenuContent}
              </Dropdown>
            }
          />
        </RowNavItem>
      </div>
    </ContextMenu>
  );
}

function AnimatableGroupControl({
  groupId,
  label,
  childAnimatableIds,
  expanded = true,
  onToggle,
  onRename,
  onAddTrack,
  addable,
  sourceRowId,
  hostGroup = false,
  addTrackRefusals,
  disabled = false,
  propertyControls,
  depth = 0,
  navPosition,
  namespaceId,
}: AnimatableGroupControlProps) {
  const stripMode = useAnimationStore((state) => state.preferences.controlStripMode);
  const running = usePlayer(useShallow((state) => state.player.running));

  // Store reads the group control needs for rendering, not for the menu.
  const { sourceRow, animations, tracks, animatables } = useAnimationStore(
    useShallow((state: AnimationData) => ({
      sourceRow: sourceRowId ? state.instancedTrackSources[sourceRowId] : undefined,
      animations: state.animations,
      tracks: state.tracks,
      animatables: state.animatables,
    })),
  );
  const activeAnimationId = useActiveAnimationId();
  const isActiveAnimationReadonly = useAnimationStore(
    useShallow((state) =>
      activeAnimationId ? Boolean(state.readonlyAnimations[activeAnimationId]) : false,
    ),
  );
  // The group shows as emphasized when its row is, or when every animatable
  // it holds is, as `isRowEmphasized` judges a group row.
  const rowEmphasis = useRowEmphasis(sourceRowId);
  const childrenEmphasis = useAnimationStore(
    (state) =>
      namespaceId !== undefined &&
      (childAnimatableIds?.length ?? 0) > 0 &&
      childAnimatableIds!.every((id) => isAnimatableEmphasized(state, namespaceId, id)),
  );
  const emphasis = rowEmphasis || childrenEmphasis;
  const childTargets = useMemo(
    () =>
      namespaceId === undefined
        ? []
        : (childAnimatableIds ?? []).map((animatableId) => ({ namespaceId, animatableId })),
    [namespaceId, childAnimatableIds],
  );

  // Store actions for selection, track creation, and emphasis.
  const { setEmphasis, selectTrack, toggleTrackInSelection, rangeSelectTracks, createTrack } =
    useAnimationStore(
      useShallow((state: AnimationActions) => ({
        setEmphasis: state.setEmphasis,
        selectTrack: state.selectTrack,
        toggleTrackInSelection: state.toggleTrackInSelection,
        rangeSelectTracks: state.rangeSelectTracks,
        createTrack: state.createTrack,
      })),
    );

  // When no backing track group exists, synthesize an empty row so shared
  // hooks (e.g. useControlMenu, useKeyControlState) can run unconditionally —
  // hooks must be called the same way on every render.
  const fallbackSourceRow = useMemo<SourceRow>(
    () => sourceRow ?? { id: `group-fallback-${groupId}`, data: [] },
    [groupId, sourceRow],
  );

  const hasTrackGroup = Boolean(sourceRow && sourceRow.data.length > 0);
  const statusItems = useGroupStatusItems(
    fallbackSourceRow,
    namespaceId,
    childAnimatableIds ?? NO_CHILDREN,
  );
  const allReadonly = sourceRow?.data.every((datum) => !datum.editable) ?? false;

  // Per-row selection state — group checks if any child trackIds are in keypoints
  const groupTrackIds = useMemo(
    () => (sourceRow ? uniq(sourceRow.data.map((d) => d.trackId)) : []),
    [sourceRow],
  );

  const existingAnimatableIds = useMemo(() => {
    if (!activeAnimationId) return new Set<string>();
    const animation = animations[activeAnimationId];
    if (!animation) return new Set<string>();
    return new Set(
      animation.tracks
        .map((trackId) => tracks[trackId]?.animatableId)
        .filter((id): id is string => Boolean(id)),
    );
  }, [activeAnimationId, animations, tracks]);

  const missingChildAnimatableIds = useMemo(() => {
    const childIds = childAnimatableIds ?? [];
    if (childIds.length === 0) return [];
    if (existingAnimatableIds.size === 0) return childIds.slice();
    return childIds.filter((id) => !existingAnimatableIds.has(id));
  }, [childAnimatableIds, existingAnimatableIds]);

  const displayLabel = label ?? groupId;

  // Draft-while-focused; see useEditableLabel — the rendered label is derived
  // and lags the rename write by a render, which otherwise drops keystrokes.
  const handleRename = useCallback(
    (val: string) => {
      if (running) return;
      onRename?.(val);
    },
    [running, onRename],
  );
  const labelField = useEditableLabel(displayLabel, handleRename);
  // The missing controls the host takes a track for; a refused one is skipped.
  const addableChildIds = useMemo(
    () => missingChildAnimatableIds.filter((id) => !addTrackRefusals?.[id]),
    [missingChildAnimatableIds, addTrackRefusals],
  );
  const addTracksRefusal =
    missingChildAnimatableIds.length > 0 && addableChildIds.length === 0
      ? addTrackRefusals?.[missingChildAnimatableIds[0]]
      : undefined;
  const derivedAddable = typeof addable === "boolean" ? addable : addableChildIds.length > 0;
  const canAutoCreate =
    Boolean(activeAnimationId) &&
    addableChildIds.length > 0 &&
    !disabled &&
    !running &&
    !isActiveAnimationReadonly;

  const handleAddTracks = useCallback(() => {
    if (!canAutoCreate || !activeAnimationId) return;
    addableChildIds.forEach((animatableId) => {
      const animatable = animatables[animatableId];
      if (!animatable || COMPLEX_TYPES.has(animatable.type)) return;
      createTrack(hostGroup ? {} : { groupName: displayLabel }, animatableId, activeAnimationId);
    });
  }, [
    activeAnimationId,
    animatables,
    canAutoCreate,
    createTrack,
    displayLabel,
    hostGroup,
    addableChildIds,
  ]);

  const color = useColors(getColorKey(groupId, hasTrackGroup, childAnimatableIds, sourceRow?.data));

  const resolvedColor = disabled || running ? DEFAULT_COLOR : color;
  const canAdd = !disabled && !running && derivedAddable && Boolean(onAddTrack || canAutoCreate);
  // Keep the empty-group affordance aligned with leaf track-missing rows.
  let centerIcon: "key" | "plus" = "plus";
  if (hasTrackGroup) {
    centerIcon = derivedAddable ? "plus" : "key";
  }

  // "Group is in the selection" (any child track has an entry in the selection
  // map) — drives the left-edge indicator bar on the row. Distinct from the
  // per-key selection tier used by the row background.
  const isGroupSelected = useAnimationStore((state) =>
    groupTrackIds.some((id) => state.selectionState.keypoints.has(id)),
  );

  const referenceRowId = useAnimationStore(
    (state) => state.selectionState.reference?.rowId ?? null,
  );

  // Use the shared row-background logic so the group row tints identically to
  // track-list group rows (three-tier: keys-selected > track-in-selection >
  // emphasis, with DEFAULT_COLOR for inactive/playing).
  const groupBackground = useRowBackground({
    sourceRow: fallbackSourceRow,
    emphasis,
    forceDefaultColor: disabled || running,
  });

  // Shared aggregate state, callbacks, and menu assembly. Runs unconditionally
  // against the fallback row so the hook's internal hook order stays stable.
  // We use its outputs only when `hasTrackGroup` is true; otherwise we render
  // the AnimatableGroupMenuContent for the "Add All Tracks" affordance.
  const controlMenu = useControlMenu({
    sourceRow: fallbackSourceRow,
    propertyControls,
    trackIds: groupTrackIds,
    isGroup: true,
    allReadonly,
  });

  const groupMenuContent = useMemo(() => {
    if (hasTrackGroup) return controlMenu.menuContent;
    return (
      <AnimatableGroupMenuContent
        disabled={disabled || running}
        onAddTracks={canAdd ? (onAddTrack ?? handleAddTracks) : undefined}
        disabledReason={addTracksRefusal}
      />
    );
  }, [
    hasTrackGroup,
    addTracksRefusal,
    controlMenu.menuContent,
    disabled,
    running,
    canAdd,
    onAddTrack,
    handleAddTracks,
  ]);

  const { menuOpen, setMenuOpen } = controlMenu;

  let groupControls: ReactNode;
  if (stripMode === ControlStripMode.Properties && (propertyControls || hasTrackGroup)) {
    groupControls = (
      <TrackPropertiesStrip
        color={resolvedColor}
        isGroup
        {...(propertyControls ?? {
          visible: controlMenu.rowVisible,
          muted: controlMenu.rowMuted,
          locked: controlMenu.rowLocked,
          readonly: controlMenu.rowReadonly === true,
          onToggleVisible: controlMenu.handleToggleVisible,
          onToggleMuted: controlMenu.handleToggleMuted,
          onToggleLocked: controlMenu.handleToggleLocked,
        })}
      />
    );
  } else if (hasTrackGroup && sourceRow) {
    groupControls = (
      <KeyStrip
        source={sourceRow}
        color={resolvedColor}
        disabled={disabled || running || allReadonly}
        onHexClick={controlMenu.handleToggleKeyframe}
      />
    );
  } else {
    groupControls = (
      <ControlStrip
        color={resolvedColor}
        disabled={disabled || running}
        prevEnabled={false}
        nextEnabled={false}
        prevVisible={false}
        nextVisible={false}
        centerIcon={centerIcon}
        centerAltText="Add Track Group"
        onCenter={canAdd ? (onAddTrack ?? handleAddTracks) : undefined}
      />
    );
  }

  // One gesture for a click and for Space on the focused row.
  const selectGroup = ({ toggle, range }: { toggle: boolean; range: boolean }) => {
    if (!sourceRowId || groupTrackIds.length === 0) return;
    if (toggle) {
      toggleTrackInSelection(sourceRowId, groupTrackIds);
    } else if (range && referenceRowId) {
      rangeSelectTracks(referenceRowId, sourceRowId);
    } else {
      selectTrack(sourceRowId, groupTrackIds);
    }
  };

  return (
    <ContextMenu content={groupMenuContent} disabled={menuOpen} onOpenChange={setMenuOpen}>
      <div
        className="relative w-full"
        onMouseEnter={() => setEmphasis(sourceRowId ?? null, childTargets)}
        onMouseLeave={() => setEmphasis(null)}
        onPointerDown={(e) => selectGroup({ toggle: e.ctrlKey || e.metaKey, range: e.shiftKey })}
      >
        <RowNavItem
          position={navPosition}
          depth={depth}
          isGroup
          expanded={expanded}
          selected={isGroupSelected}
          // The disclosure button is disabled with the row; so are its keys.
          onExpandedChange={disabled ? undefined : onToggle}
          onSelect={selectGroup}
        >
          <ControlRow
            isGroup
            className="pr-0.5"
            bar={isGroupSelected ? color : undefined}
            background={groupBackground}
            depth={depth}
            icon={
              <GroupToggle
                expanded={expanded}
                onToggle={onToggle}
                disabled={disabled}
                color={resolvedColor}
              />
            }
            status={
              // A group with no track row still carries what the host says
              // about its controls; its violations come from its track row.
              sourceRowId || statusItems.length > 0 ? (
                <ViolationMarker
                  sourceRowId={sourceRowId ?? fallbackSourceRow.id}
                  trackIds={groupTrackIds}
                  color={resolvedColor}
                  items={statusItems}
                />
              ) : undefined
            }
            label={
              <TextField
                size={Size.Sm}
                color={resolvedColor}
                value={labelField.value}
                readOnly={disabled || running || !onRename}
                outline="hidden"
                onChange={(val) => labelField.onChange(val)}
                onBlur={labelField.onBlur}
                onKeyDown={labelField.onKeyDown}
              />
            }
            controls={groupControls}
            options={
              <Dropdown
                disabled={disabled || running || menuOpen}
                onOpenChange={setMenuOpen}
                side="right"
                trigger={
                  <span>
                    <Button
                      size={Size.Xs}
                      className="flex items-center justify-center"
                      visuals="inverted"
                      leftIcon="menu"
                    />
                  </span>
                }
              >
                {groupMenuContent}
              </Dropdown>
            }
          />
        </RowNavItem>
      </div>
    </ContextMenu>
  );
}

interface DirectAnimatableEditorProps {
  animatable: AnimatableValue;
  /** The key of the value in the injected `DataStore`. The editor watches it
   * here so the per-tick value updates during playback don't re-render the
   * parent row (and its radix menu plumbing). */
  valueLookupKey?: string;
  color: string;
  disabled: boolean;
  canDisarm: boolean;
  onChange: (value: RawValue | ((current: RawValue) => RawValue)) => void;
}

const DirectAnimatableEditor = memo(function DirectAnimatableEditor({
  animatable,
  valueLookupKey,
  color,
  disabled,
  canDisarm,
  onChange,
}: DirectAnimatableEditorProps) {
  const value = useKeyValue(valueLookupKey, animatable.default);

  if (animatable.type === "number" && typeof value === "number") {
    return (
      <AnimatableNumberField
        animatable={animatable}
        value={value}
        onChange={onChange}
        color={color}
        disabled={disabled}
      />
    );
  }

  if (animatable.type === "string" && typeof value === "string") {
    return (
      <TextField value={value} readOnly={disabled} size={Size.Sm} onChange={(v) => onChange(v)} />
    );
  }

  if (animatable.type === "boolean" && typeof value === "boolean") {
    return (
      <ToggleSquare
        value={value}
        disabled={disabled && !(canDisarm && value)}
        size={Size.Sm}
        onChange={(v) => onChange(v)}
      />
    );
  }

  return <div className="h-7 animate-pulse rounded bg-neutral-700/30" />;
});

export const AnimatableControl = memo((props: AnimatableControlProps) => {
  if (props.kind === "group") {
    return <AnimatableGroupControl {...props} />;
  }
  return <AnimatableLeafControl {...props} />;
});

AnimatableControl.displayName = "AnimatableControl";

function getColorKey(
  groupId: string,
  hasTrackGroup: boolean,
  animatableIds?: string[],
  sourceRowData?: SourceRowData[],
): string | string[] {
  if (hasTrackGroup && sourceRowData) {
    return sourceRowData.map((datum) => datum.trackId);
  } else if (animatableIds && animatableIds.length > 0) {
    return animatableIds;
  } else {
    return groupId;
  }
}
