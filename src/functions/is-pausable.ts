import type { PlayerData } from "../player/player-store";

/**
 * Whether a pause is what the time controls offer, rather than a play: while the player
 * runs, and while its host moves something to the playhead ({@link PlayerData.stopMotion}).
 */
export function isPausable({
  player,
  stopMotion,
}: Pick<PlayerData, "player" | "stopMotion">): boolean {
  return player.running || stopMotion !== undefined;
}
