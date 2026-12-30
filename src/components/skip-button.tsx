import { MouseEventHandler, type ReactNode, useCallback, useEffect } from "react";
import { Button, Icon, type IconValue } from "@semio/ui";
import { useShallow } from "zustand/react/shallow";
import type { AnimationActions, AnimationData } from "../store-types";
import { SemanticTime } from "../types";
import { useAnimationStore } from "../hooks";
import { useRunLock } from "../hooks/use-player";
import { RunLockTooltip } from "./run-lock-tooltip";

export interface SkipButtonProps {
  semanticTime: SemanticTime;
  onMouseEnter?: MouseEventHandler<HTMLButtonElement>;
  onMouseLeave?: MouseEventHandler<HTMLButtonElement>;
}

export function SkipButton({
  semanticTime,
  onMouseEnter,
  onMouseLeave,
}: SkipButtonProps): ReactNode {
  const sourceRow = useAnimationStore(
    useShallow((state: AnimationData) => state.instancedTrackSources.global),
  );

  const [skipToNextKeyframe, skiptToPrevKeyframe, skipToStart, skipToEnd] = useAnimationStore(
    useShallow((state: AnimationActions) => [
      state.skipToNextKeyframe,
      state.skipToPrevKeyframe,
      state.skipToStart,
      state.skipToEnd,
    ]),
  );

  const runLock = useRunLock();
  const disabled =
    runLock !== undefined ||
    ((semanticTime === SemanticTime.Forward || semanticTime === SemanticTime.Backward) &&
      !sourceRow);

  const skip = useCallback(() => {
    if (disabled) return;
    if (semanticTime === SemanticTime.Forward) {
      if (!sourceRow) return;
      skipToNextKeyframe(sourceRow, true);
    } else if (semanticTime === SemanticTime.Backward) {
      if (!sourceRow) return;
      skiptToPrevKeyframe(sourceRow, true);
    } else if (semanticTime === SemanticTime.BoundsStart) {
      skipToStart();
    } else if (semanticTime === SemanticTime.BoundsEnd) {
      skipToEnd();
    }
  }, [
    disabled,
    sourceRow,
    semanticTime,
    skipToNextKeyframe,
    skiptToPrevKeyframe,
    skipToStart,
    skipToEnd,
  ]);

  const [addPreview, removePreview] = useAnimationStore(
    useShallow((state: AnimationActions) => [state.addPreview, state.removePreview]),
  );

  const unpreview = useCallback(
    () => removePreview((p) => p.semanticTime === semanticTime),
    [removePreview, semanticTime],
  );
  // A button turned off under the pointer may not hear it leave.
  useEffect(() => {
    if (disabled) unpreview();
  }, [disabled, unpreview]);

  return (
    <RunLockTooltip runLock={runLock}>
      <Button
        visuals="inverted"
        size="fit"
        disabled={disabled}
        onClick={disabled ? undefined : skip}
        onMouseEnter={(e) => {
          if (disabled) return;
          onMouseEnter?.(e);
          addPreview({ stamp: 0, semanticTime });
        }}
        onMouseLeave={(e) => {
          unpreview();
          if (disabled) return;
          onMouseLeave?.(e);
        }}
        leftIcon={ICONS[semanticTime]}
      />
    </RunLockTooltip>
  );
}

const ICONS: Record<SemanticTime, IconValue> = {
  [SemanticTime.Forward]: <Icon name="playback-play" size="none" className="rotate-0 size-[10px]" />,
  [SemanticTime.Backward]: (
    <Icon name="playback-play" size="none" className="rotate-180 size-[10px]" />
  ),
  [SemanticTime.BoundsStart]: (
    <Icon name="playback-seek-start-bounds" size="none" className="size-[12px]" />
  ),
  [SemanticTime.BoundsEnd]: <Icon name="playback-seek-end-bounds" size="none" className="size-[12px]" />,
  [SemanticTime.Duration]: <Icon name="playback-play" size="none" className="size-[10px]" />,
  [SemanticTime.Current]: <Icon name="playback-play" size="none" className="size-[10px]" />,
  [SemanticTime.Hover]: <Icon name="playback-play" size="none" className="size-[10px]" />,
};
