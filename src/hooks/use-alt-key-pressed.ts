import { useSyncExternalStore } from "react";

/**
 * Whether Alt is held, as the window's key events last said. One pair of
 * window listeners serves every component that asks: the timeline asks once
 * per key it draws, and a clip keyed at every frame draws thousands.
 *
 * Alt counts as held from a `keydown` that carries it until a `keyup` that
 * does not. While no component asks, nothing listens, so the next to ask
 * starts from "not held".
 */
let held = false;
const listeners = new Set<() => void>();

function notify(next: boolean): void {
  if (held === next) return;
  held = next;
  for (const listener of listeners) listener();
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.altKey) notify(true);
}

function onKeyUp(event: KeyboardEvent): void {
  if (!event.altKey) notify(false);
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    held = false;
  };
}

const isHeld = (): boolean => held;
const notHeld = (): boolean => false;

/**
 * A hook that returns a status of whether the alt-key is pressed.
 */
export const useAltKeyPressed = (): boolean => useSyncExternalStore(subscribe, isHeld, notHeld);
