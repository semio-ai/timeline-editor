import { memo, useCallback } from "react";
import {
  Dropdown,
  Icon,
  type IconValue,
  NestedLabel,
  NestedMenu,
  NestedRadio,
  NestedSeparator,
  Size,
} from "@semio/ui";
import { clsx } from "clsx";
import { useShallow } from "zustand/shallow";
import { TrackRender, VerticalAxis } from "../../types";
import { HandleVisibility } from "../../store-types";
import { useAnimationStore } from "../../hooks";
import { ToolbarTooltipButton } from "./toolbar-tooltip-button";
import { TOOLBAR_DENSITY } from "./toolbar-density";

export interface ViewToolbarSectionProps {
  viewId: string;
}

const TRACK_RENDER_OPTIONS: {
  value: TrackRender;
  label: string;
  icon: IconValue;
  disabled?: boolean;
}[] = [
  {
    value: TrackRender.Key,
    label: "Key View",
    icon: <Icon name="view-keys" />,
  },
  {
    value: TrackRender.Transition,
    label: "Transition View",
    icon: <Icon name="view-transitions" />,
  },
  {
    value: TrackRender.Preview,
    label: "Preview View",
    icon: <Icon name="view-preview" />,
  },
  {
    value: TrackRender.Spline,
    label: "Spline View",
    icon: <Icon name="view-spline" />,
  },
  {
    value: TrackRender.Data,
    label: "Data View (Coming Soon)",
    icon: <Icon name="view-data" />,
    disabled: true,
  },
];

const VERTICAL_AXIS_OPTIONS = [
  {
    value: VerticalAxis.Normalized,
    label: "Normalized Y",
    icon: <Icon name="vertical-normalize" />,
  },
  {
    value: VerticalAxis.Uniform,
    label: "Uniform Y",
    icon: <Icon name="vertical-uniform" />,
  },
];

const HANDLE_VISIBILITY_OPTIONS = [
  {
    value: HandleVisibility.TrackSelection,
    label: "Track Selection",
    description: "Handles appear on all keys in any track that has selected keypoints.",
  },
  {
    value: HandleVisibility.SingleTrack,
    label: "Single Track",
    description: "Handles appear only when a single track is selected.",
  },
  {
    value: HandleVisibility.KeySelection,
    label: "Key Selection",
    description: "Handles appear only on individually selected keypoints.",
  },
];

/** Why the view settings are unavailable outside the spline view. */
const NO_SETTINGS_REASON = "Only the spline view has settings";

/**
 * The toolbar's View group: the view-mode select, holding only the view mode,
 * and beside it the active view's settings — Y-axis scaling and handle
 * visibility, which only the spline view has, so the button is disabled in
 * every other view. At the Menu density the group is one button whose menu
 * holds the view mode and a View Settings submenu.
 */
export const ViewToolbarSection = memo(function ViewToolbarSection({
  viewId,
}: ViewToolbarSectionProps) {
  const views = useAnimationStore(useShallow((state) => state.editorViews));
  const updateView = useAnimationStore(useShallow((state) => state.updateView));
  const handleVisibility = useAnimationStore(
    useShallow((state) => state.preferences.handleVisibility ?? HandleVisibility.TrackSelection),
  );
  const setPreferences = useAnimationStore(useShallow((state) => state.setPreferences));

  const trackRender = views?.[viewId]?.trackRender || TrackRender.Key;
  const verticalAxis = views?.[viewId]?.verticalAxis || VerticalAxis.Normalized;
  const hasSettings = trackRender === TrackRender.Spline;

  const setTrackRender = useCallback(
    (renderOption: TrackRender) => {
      updateView(viewId, { trackRender: renderOption });
    },
    [viewId, updateView],
  );

  const setVerticalAxis = useCallback(
    (vAxis: VerticalAxis) => {
      updateView(viewId, { verticalAxis: vAxis });
    },
    [viewId, updateView],
  );

  const activeTrackRenderOption =
    TRACK_RENDER_OPTIONS.find((option) => option.value === trackRender) ?? TRACK_RENDER_OPTIONS[0];

  const viewModeItems = (
    <>
      <NestedLabel>View Mode</NestedLabel>
      <NestedRadio
        value={trackRender}
        onChange={(v) => {
          setTrackRender(v as TrackRender);
        }}
        options={TRACK_RENDER_OPTIONS}
      />
    </>
  );
  const settingsItems = (
    <>
      <NestedLabel>Y-Axis Scaling</NestedLabel>
      <NestedRadio
        value={verticalAxis}
        onChange={(t) => {
          setVerticalAxis(t as VerticalAxis);
        }}
        options={VERTICAL_AXIS_OPTIONS}
      />
      <NestedSeparator />
      <NestedLabel>Handle Visibility</NestedLabel>
      <NestedRadio
        value={handleVisibility}
        onChange={(v) => setPreferences({ handleVisibility: v as HandleVisibility })}
        options={HANDLE_VISIBILITY_OPTIONS}
      />
    </>
  );

  return (
    <div className="variant-scope variant-responsive-persistent-outline toolbar-segments flex gap-0.5 rounded-sm p-0.5">
      <div className={clsx(TOOLBAR_DENSITY.groupFlex, "gap-0.5")} data-density="group">
        <Dropdown
          side="top"
          trigger={
            <ToolbarTooltipButton
              tooltip="View mode"
              visuals="inverted"
              size={Size.Sm}
              leftIcon={activeTrackRenderOption.icon}
              rightIcon="select-indicator"
              altText={`View mode: ${activeTrackRenderOption.label}`}
              data-testid="view-mode"
              className="rounded-l-xs bg-neutral-500/10 hover:bg-neutral-500/25 @[890px]:min-w-36"
            >
              <span className={TOOLBAR_DENSITY.labels}>{activeTrackRenderOption.label}</span>
            </ToolbarTooltipButton>
          }
        >
          {viewModeItems}
        </Dropdown>
        <Dropdown
          side="top"
          trigger={
            <ToolbarTooltipButton
              tooltip={hasSettings ? "View settings" : NO_SETTINGS_REASON}
              altText="View settings"
              visuals="inverted"
              size={Size.Sm}
              leftIcon={<Icon name="layout-settings" />}
              disabled={!hasSettings}
              data-testid="view-settings"
              className="rounded-r-xs bg-neutral-500/10 hover:bg-neutral-500/25"
            />
          }
        >
          {settingsItems}
        </Dropdown>
      </div>
      <div className={TOOLBAR_DENSITY.menuFlex} data-density="menu">
        <Dropdown
          side="top"
          trigger={
            <ToolbarTooltipButton
              tooltip="View"
              altText={`View: ${activeTrackRenderOption.label}`}
              visuals="inverted"
              size={Size.Sm}
              leftIcon={activeTrackRenderOption.icon}
              data-testid="view-menu"
              className="rounded-xs bg-neutral-500/10 hover:bg-neutral-500/25"
            />
          }
        >
          {viewModeItems}
          <NestedSeparator />
          <NestedMenu
            label="View Settings"
            left={<Icon name="layout-settings" />}
            disabled={!hasSettings}
          >
            {settingsItems}
          </NestedMenu>
        </Dropdown>
      </div>
    </div>
  );
});
