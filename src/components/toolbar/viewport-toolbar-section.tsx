import { memo, useCallback, useMemo } from "react";
import {
  Dropdown,
  Icon,
  NestedItem,
  NestedLabel,
  NestedMenu,
  NestedRadio,
  NestedSeparator,
  Size,
  TimeDisplay,
  type IconName,
} from "@semio/ui";
import { clsx } from "clsx";
import { useShallow } from "zustand/shallow";
import { useAnimationStore } from "../../hooks";
import { setViewport, useViewport, requestVerticalFit } from "../../viewport-state";
import type { AnimationData, AnimationActions } from "../../store-types";
import { TrackRender } from "../../types";
import { usePlayer } from "../../hooks/use-player";
import { ToolbarTooltipButton } from "./toolbar-tooltip-button";
import { TOOLBAR_DENSITY } from "./toolbar-density";

const ZOOM_PRESETS = [
  { label: "25%", factor: 0.25 },
  { label: "50%", factor: 0.5 },
  { label: "75%", factor: 0.75 },
  { label: "100%", factor: 1 },
  { label: "150%", factor: 1.5 },
  { label: "200%", factor: 2 },
  { label: "400%", factor: 4 },
  { label: "800%", factor: 8 },
];

const TIME_DISPLAY_ICONS: Record<TimeDisplay, IconName> = {
  [TimeDisplay.Frames]: "time-display-frames",
  [TimeDisplay.Seconds]: "time-display-seconds",
  [TimeDisplay.SecondsPlusFrames]: "time-display-seconds-frames",
  [TimeDisplay.Milliseconds]: "time-display-milliseconds",
};

const TIME_DISPLAY_OPTIONS = [
  {
    value: TimeDisplay.Frames,
    label: "Frames",
    icon: <Icon name={TIME_DISPLAY_ICONS[TimeDisplay.Frames]} />,
  },
  {
    value: TimeDisplay.Seconds,
    label: "Seconds",
    icon: <Icon name={TIME_DISPLAY_ICONS[TimeDisplay.Seconds]} />,
  },
  {
    value: TimeDisplay.SecondsPlusFrames,
    label: "Seconds + Frames",
    icon: <Icon name={TIME_DISPLAY_ICONS[TimeDisplay.SecondsPlusFrames]} />,
  },
];

const TIME_DISPLAY_SHORT: Record<string, string> = {
  [TimeDisplay.Frames]: "Frames",
  [TimeDisplay.Seconds]: "Seconds",
  [TimeDisplay.SecondsPlusFrames]: "S + F",
  [TimeDisplay.Milliseconds]: "ms",
};

/** Why Fit to Height is unavailable outside the spline view. */
const NO_HEIGHT_FIT_REASON = "Fit to Height works in the spline view";

/**
 * The toolbar's Viewport group: the time labels and the zoom, whose menu
 * offers Fit to Content, Fit to Width and Fit to Height below the presets,
 * and a button for each of the two fits. Only the spline view has a height to
 * fit, so Fit to Height is disabled in every other view. At the Menu density
 * the group is one button whose menu holds time display, zoom and both fits.
 */
export const ViewportToolbarSection = memo(function ViewportToolbarSection({
  viewId,
}: {
  viewId: string;
}) {
  const viewport = useViewport();
  const trackRender = useAnimationStore(
    useShallow((state) => state.editorViews?.[viewId]?.trackRender ?? TrackRender.Key),
  );
  const canFitHeight = trackRender === TrackRender.Spline;
  const duration = usePlayer(useShallow((state) => state.player.duration));
  const timeDisplay = useAnimationStore(useShallow((state: AnimationData) => state.timeDisplay));
  const setTimeDisplay = useAnimationStore(
    useShallow((state: AnimationActions) => state.setTimeDisplay),
  );

  const vpWidth = viewport[1] - viewport[0];
  const zoomPercent = duration > 0 ? Math.round((duration / vpWidth) * 100) : 100;

  const currentZoomLabel = useMemo(() => {
    const currentFactor = duration > 0 ? duration / vpWidth : 1;
    let closest = ZOOM_PRESETS[0];
    let closestDist = Math.abs(currentFactor - closest.factor);
    for (const preset of ZOOM_PRESETS) {
      const dist = Math.abs(currentFactor - preset.factor);
      if (dist < closestDist) {
        closest = preset;
        closestDist = dist;
      }
    }
    if (closestDist < closest.factor * 0.05) {
      return closest.label;
    }
    return `${zoomPercent.toString()}%`;
  }, [duration, vpWidth, zoomPercent]);

  const applyZoomPreset = useCallback(
    (factor: number) => {
      if (duration <= 0) return;
      const newWidth = duration / factor;
      const center = (viewport[0] + viewport[1]) / 2;
      setViewport(center - newWidth / 2, center + newWidth / 2);
    },
    [duration, viewport],
  );

  const handleFitToWidth = useCallback(() => {
    // Match the fixed camera's viewport: [0, duration].
    // The camera frustum padding is applied by calculatePaddedFrustum,
    // keeping the fit consistent with the global HUD views.
    setViewport(0, Math.max(duration, 1000));
  }, [duration]);

  const handleFitToContent = useCallback(() => {
    handleFitToWidth();
    // Reset vertical positioning (spline → camera Y; non-spline → scroll).
    requestVerticalFit();
  }, [handleFitToWidth]);

  const timeDisplayItems = (
    <>
      <NestedLabel>Time Display</NestedLabel>
      <NestedRadio
        value={timeDisplay}
        onChange={(v) => setTimeDisplay(v as TimeDisplay)}
        options={TIME_DISPLAY_OPTIONS}
      />
    </>
  );
  const zoomItems = (
    <>
      <NestedLabel>Zoom Level</NestedLabel>
      {ZOOM_PRESETS.map((preset) => (
        <NestedItem key={preset.label} onClick={() => applyZoomPreset(preset.factor)}>
          {preset.label}
        </NestedItem>
      ))}
      <NestedSeparator />
      <NestedItem onClick={handleFitToContent}>Fit to Content</NestedItem>
      <NestedItem onClick={handleFitToWidth} left={<Icon name="fit-horizontal" />}>
        Fit to Width
      </NestedItem>
      <NestedItem
        onClick={requestVerticalFit}
        left={<Icon name="fit-vertical" />}
        disabled={!canFitHeight}
        description={canFitHeight ? undefined : NO_HEIGHT_FIT_REASON}
      >
        Fit to Height
      </NestedItem>
    </>
  );

  return (
    <div className="variant-scope variant-responsive-persistent-outline toolbar-segments flex gap-0.5 rounded-sm p-0.5">
      <div className={clsx(TOOLBAR_DENSITY.groupFlex, "gap-0.5")} data-density="group">
        {/* Time display mode */}
        <Dropdown
          side="top"
          trigger={
            <ToolbarTooltipButton
              tooltip="Time display format"
              visuals="inverted"
              size={Size.Sm}
              leftIcon={<Icon name={TIME_DISPLAY_ICONS[timeDisplay]} />}
              rightIcon="select-indicator"
              data-testid="time-display"
              className="rounded-l-xs bg-neutral-500/10 text-xs hover:bg-neutral-500/25 @[890px]:w-28"
            >
              <span className={TOOLBAR_DENSITY.labels}>{TIME_DISPLAY_SHORT[timeDisplay]}</span>
            </ToolbarTooltipButton>
          }
        >
          {timeDisplayItems}
        </Dropdown>

        {/* Zoom level: a reading, kept at every density but Menu */}
        <Dropdown
          side="top"
          trigger={
            <ToolbarTooltipButton
              tooltip="Set zoom level"
              visuals="inverted"
              size={Size.Sm}
              rightIcon="select-indicator"
              data-testid="zoom"
              className="w-20 rounded-none bg-neutral-500/10 font-mono text-xs hover:bg-neutral-500/25"
            >
              {currentZoomLabel}
            </ToolbarTooltipButton>
          }
        >
          {zoomItems}
        </Dropdown>

        <ToolbarTooltipButton
          tooltip="Fit to width"
          altText="Fit to width"
          visuals="inverted"
          size={Size.Sm}
          leftIcon={<Icon name="fit-horizontal" />}
          data-testid="fit-width"
          className="rounded-none bg-neutral-500/10 hover:bg-neutral-500/25"
          onClick={handleFitToWidth}
        />
        <ToolbarTooltipButton
          tooltip={canFitHeight ? "Fit to height" : NO_HEIGHT_FIT_REASON}
          altText="Fit to height"
          visuals="inverted"
          size={Size.Sm}
          leftIcon={<Icon name="fit-vertical" />}
          disabled={!canFitHeight}
          data-testid="fit-height"
          className="rounded-r-xs bg-neutral-500/10 hover:bg-neutral-500/25"
          onClick={requestVerticalFit}
        />
      </div>
      <div className={TOOLBAR_DENSITY.menuFlex} data-density="menu">
        <Dropdown
          side="top"
          trigger={
            <ToolbarTooltipButton
              tooltip="Viewport"
              altText="Viewport"
              visuals="inverted"
              size={Size.Sm}
              leftIcon={<Icon name="fit-horizontal" />}
              data-testid="viewport-menu"
              className="rounded-xs bg-neutral-500/10 hover:bg-neutral-500/25"
            />
          }
        >
          <NestedMenu label="Time Display" left={<Icon name={TIME_DISPLAY_ICONS[timeDisplay]} />}>
            {timeDisplayItems}
          </NestedMenu>
          <NestedMenu label={`Zoom (${currentZoomLabel})`}>{zoomItems}</NestedMenu>
          <NestedSeparator />
          <NestedItem onClick={handleFitToWidth} left={<Icon name="fit-horizontal" />}>
            Fit to Width
          </NestedItem>
          <NestedItem
            onClick={requestVerticalFit}
            left={<Icon name="fit-vertical" />}
            disabled={!canFitHeight}
            description={canFitHeight ? undefined : NO_HEIGHT_FIT_REASON}
          >
            Fit to Height
          </NestedItem>
        </Dropdown>
      </div>
    </div>
  );
});
