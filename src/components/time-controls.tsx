import type { ReactNode } from "react";
import { Button, Icon } from "@semio/ui";
import { useShallow } from "zustand/react/shallow";
import { useAnimationStore } from "../hooks";
import { isPausable } from "../functions/is-pausable";
import { shownWaitingFor } from "../functions/shown-waiting-for";
import { SemanticTime } from "../types";
import { AnimationData } from "../store-types";
import { usePlayer } from "../hooks/use-player";
import { TimeDisplay } from "./time-display";
import { SkipButton } from "./skip-button";

export function TimeControls(): ReactNode {
  const previews = useAnimationStore(useShallow((state: AnimationData) => state.previews));
  const nonHoverPreviews = previews.filter((p) => p.semanticTime !== SemanticTime.Hover);
  const { playPlayer, pausePlayer, pausable, waitingFor } = usePlayer(
    useShallow((state) => ({
      playPlayer: state.playPlayer,
      pausePlayer: state.pausePlayer,
      pausable: isPausable(state),
      waitingFor: shownWaitingFor(state),
    })),
  );

  return (
    <>
      <div className="flex w-full min-w-0 items-center">
        <span role="status" title={waitingFor} className="min-w-0 truncate text-xs">
          {waitingFor}
        </span>
        {!waitingFor && (
          <TimeDisplay
            valueOverride={
              nonHoverPreviews.length === 1 &&
              [SemanticTime.Backward, SemanticTime.Forward].includes(
                nonHoverPreviews[0].semanticTime,
              )
                ? nonHoverPreviews[0].stamp
                : undefined
            }
            semanticTime={
              nonHoverPreviews.length === 1
                ? nonHoverPreviews[0].semanticTime
                : SemanticTime.Current
            }
          />
        )}
      </div>
      <SkipButton semanticTime={SemanticTime.BoundsStart} />
      <Button
        size="fit"
        onClick={() => {
          if (pausable) {
            pausePlayer();
          } else {
            playPlayer();
          }
        }}
        leftIcon={
          pausable ? (
            <Icon name="playback-pause" size="none" className="size-[14px]" />
          ) : (
            <Icon name="playback-play" size="none" className="size-[14px]" />
          )
        }
        visuals="inverted"
      />
      <SkipButton semanticTime={SemanticTime.BoundsEnd} />
    </>
  );
}
