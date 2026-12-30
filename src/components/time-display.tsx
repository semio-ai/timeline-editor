import { Size, TimeDisplay as TimeDisplayMethod, TimeInput, Variant } from "@semio/ui";
import { type ReactNode, memo, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { PlayerActions } from "../player/player-store";
import { useAnimationStore } from "../hooks";
import type { AnimationActions } from "../store-types";
import { SemanticTime } from "../types";
import { adjacentKeyTime } from "../functions";
import { usePlayer, useRunLock } from "../hooks/use-player";
import { RunLockTooltip } from "./run-lock-tooltip";

export interface TimeDisplayProps {
  semanticTime?: SemanticTime;
  displayMethod?: TimeDisplayMethod;
  valueOverride?: number;
}

export function InnerTimeDisplay({
  semanticTime = SemanticTime.Current,
  displayMethod,
  valueOverride,
}: TimeDisplayProps): ReactNode {
  const timeDisplay = useAnimationStore(useShallow((state) => displayMethod || state.timeDisplay));
  const updateDuration = useAnimationStore(
    useShallow((state: AnimationActions) => state.updateDuration),
  );
  const computedData = useAnimationStore(
    useShallow((state) => state.derivedSnapshot?.rows?.global?.computed),
  );

  const framerate = useAnimationStore(useShallow((state) => state.framerate));

  const bounds = usePlayer(useShallow((state) => state.player.bounds));
  const [stamp, duration] = usePlayer(
    useShallow((state) => [state.player.stamp, state.player.duration]),
  );

  const prevKeyframeTime = useMemo(() => {
    if (!computedData) return 0;
    return adjacentKeyTime(computedData, "previous", stamp, bounds, true);
  }, [stamp, bounds, computedData]);

  const nextKeyframeTime = useMemo(() => {
    if (!computedData) return duration;
    return adjacentKeyTime(computedData, "next", stamp, bounds, true);
  }, [stamp, bounds, computedData, duration]);

  const { resetPlayer, updatePlayerBounds } = usePlayer(
    useShallow((state: PlayerActions) => ({
      resetPlayer: state.resetPlayer,
      updatePlayerBounds: state.updatePlayerBounds,
    })),
  );

  const runLock = useRunLock();
  const locked = runLock !== undefined;

  switch (semanticTime) {
    case SemanticTime.BoundsStart:
      return (
        <RunLockTooltip runLock={runLock} className="w-full">
          <TimeInput
            value={bounds[0]}
            onChange={(v) => {
              const vals = [v, bounds[1]].sort((a, b) => a - b);
              updatePlayerBounds(vals[0], vals[1]);
            }}
            label="Bounds Start"
            min={0}
            disabled={locked}
            readOnly={locked}
            size={Size.Sm}
            max={duration}
            display={timeDisplay}
            framerate={framerate}
            variant={Variant.Success}
            className="w-full"
          />
        </RunLockTooltip>
      );
    case SemanticTime.BoundsEnd:
      return (
        <RunLockTooltip runLock={runLock} className="w-full">
          <TimeInput
            value={bounds[1]}
            onChange={(v) => {
              const vals = [bounds[0], v].sort((a, b) => a - b);
              updatePlayerBounds(vals[0], vals[1]);
            }}
            label="Bounds End"
            min={0}
            disabled={locked}
            readOnly={locked}
            size={Size.Sm}
            max={duration}
            display={timeDisplay}
            framerate={framerate}
            variant={Variant.Error}
            className="w-full"
          />
        </RunLockTooltip>
      );
    case SemanticTime.Backward:
      return (
        <TimeInput
          value={valueOverride !== undefined ? valueOverride : prevKeyframeTime}
          onChange={() => {}}
          label="Previous Keyed Frame"
          min={0}
          disabled
          size={Size.Sm}
          max={duration}
          display={timeDisplay}
          framerate={framerate}
          variant={Variant.Primary}
          className="w-full"
        />
      );
    case SemanticTime.Forward:
      return (
        <TimeInput
          value={valueOverride !== undefined ? valueOverride : nextKeyframeTime}
          onChange={() => {}}
          label="Next Keyed Frame"
          min={0}
          disabled
          size={Size.Sm}
          max={duration}
          display={timeDisplay}
          framerate={framerate}
          variant={Variant.Primary}
          className="w-full"
        />
      );
    case SemanticTime.Duration:
      return (
        <TimeInput
          value={duration}
          onChange={(v) => {
            updateDuration(v);
          }}
          label="Duration"
          min={0}
          disabled
          size={Size.Sm}
          max={duration * 2}
          display={timeDisplay}
          framerate={framerate}
          variant={Variant.Default}
          className="w-full"
        />
      );
    case SemanticTime.Current:
    default:
      return (
        <RunLockTooltip runLock={runLock} className="w-full">
          <TimeInput
            value={stamp}
            onChange={(v) => resetPlayer(v)}
            label="Current Time"
            min={0}
            disabled={locked}
            readOnly={locked}
            size={Size.Sm}
            max={duration}
            display={timeDisplay}
            framerate={framerate}
            variant={Variant.Default}
            className="w-full"
          />
        </RunLockTooltip>
      );
  }
}

InnerTimeDisplay.displayName = "TimeDisplay";

export const TimeDisplay = memo(InnerTimeDisplay);
