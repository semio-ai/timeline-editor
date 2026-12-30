import type { PlayerData } from "../player/player-store";

/**
 * What the time controls say a play waits for: {@link PlayerData.waitingFor}
 * while the player runs, `undefined` while it does not, or waits for nothing.
 */
export function shownWaitingFor({
  player,
  waitingFor,
}: Pick<PlayerData, "player" | "waitingFor">): string | undefined {
  return player.running && waitingFor ? waitingFor : undefined;
}
