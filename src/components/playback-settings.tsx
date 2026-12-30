import { clsx } from "clsx";
import { Icon, Select, Size, ToggleSquare, Variant } from "@semio/ui";
import { useShallow } from "zustand/shallow";
import { PlayerDirection } from "../player/player";
import { usePlayer, useRunLock } from "../hooks/use-player";
import { PLAYBACK_SPEED_OPTIONS } from "./playback-speed-options";
import { RunLockTooltip } from "./run-lock-tooltip";

export function PlaybackSettings() {
  const { direction, bounce, looping, speed } = usePlayer(
    useShallow((state) => ({
      direction: state.player.direction,
      bounce: state.player.bounce,
      looping: state.player.looping,
      speed: state.player.speed,
    })),
  );

  // Map bounce/looping combination to style for UI compatibility
  const { setBounce, setLooping, setDirection, setSpeed } = usePlayer(
    useShallow((state) => ({
      setBounce: state.updateBounce,
      setLooping: state.updateLooping,
      setDirection: state.updateDirection,
      setSpeed: state.updateSpeed,
    })),
  );

  const runLock = useRunLock();
  const locked = runLock !== undefined;

  return (
    <>
      <RunLockTooltip runLock={runLock}>
        <Select
          label="Select Playback Speed"
          variant={Variant.Default}
          size={Size.Sm}
          disabled={locked}
          options={[...PLAYBACK_SPEED_OPTIONS]}
          value={speed.toString()}
          onChange={(value: string) => {
            const newSpeed = parseFloat(value);
            if (!isNaN(newSpeed)) {
              setSpeed(newSpeed);
            }
          }}
        />
      </RunLockTooltip>
      <RunLockTooltip runLock={runLock}>
        <ToggleSquare
          sizing="inner"
          size={Size.Xs}
          disabled={locked}
          label={direction === PlayerDirection.Forward ? "Forward" : "Reverse"}
          value={direction === PlayerDirection.Reverse}
          onChange={(v) => setDirection(v ? PlayerDirection.Reverse : PlayerDirection.Forward)}
        >
          <Icon
            name="playback-direction"
            size="none"
            className={clsx(
              "block w-3.5 h-3.5 shrink-0",
              "transition-75 ease-in-out",
              direction === PlayerDirection.Reverse ? "-scale-100" : "scale-100",
            )}
          />
        </ToggleSquare>
      </RunLockTooltip>
      <ToggleSquare
        sizing="inner"
        size={Size.Xs}
        label={looping ? "Looping (on)" : "Looping (off)"}
        value={looping}
        onChange={setLooping}
      >
        <Icon name="playback-loop" size="none" className="block w-3.5 h-3.5 shrink-0" />
      </ToggleSquare>
      <ToggleSquare
        sizing="inner"
        size={Size.Xs}
        label={bounce ? "Bounce (on)" : "Bounce (off)"}
        value={bounce}
        onChange={setBounce}
      >
        <Icon name="playback-bounce" size="none" className="block w-3.5 h-3.5 shrink-0" />
      </ToggleSquare>
    </>
  );
}
