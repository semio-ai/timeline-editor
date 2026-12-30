import { useRef } from "react";
import { useDevicePlayheadsStore, type DevicePlayhead } from "../player/device-playheads-store";
import { usePlayerStore } from "../player/player-store";
import { useAnimationStore } from "./use-animation-store";

const NONE: readonly DevicePlayhead[] = [];

const sameDevices = (a: readonly DevicePlayhead[], b: readonly DevicePlayhead[]) =>
  a.length === b.length &&
  a.every(({ id, name, color }, i) => id === b[i].id && name === b[i].name && color === b[i].color);

/**
 * The device playheads the sheet in context draws: none when its player is not
 * the shared one, whose times they are. A component using it renders again only
 * when a device comes, goes, or changes its name or colour, so the `stamp`s
 * returned are out of date: read them from {@link useDevicePlayheadsStore}.
 */
export function useDevicePlayheads(): readonly DevicePlayhead[] {
  const shared = useAnimationStore((state) => state.playerStore === usePlayerStore);
  const last = useRef(NONE);
  return useDevicePlayheadsStore((state) => {
    const next = shared ? state.playheads : NONE;
    if (!sameDevices(last.current, next)) last.current = next;
    return last.current;
  });
}
