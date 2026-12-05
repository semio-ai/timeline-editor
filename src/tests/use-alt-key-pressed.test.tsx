// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useAltKeyPressed } from "../hooks/use-alt-key-pressed";

const press = (type: "keydown" | "keyup", altKey: boolean) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent(type, { altKey, key: "Alt" }));
  });

describe("useAltKeyPressed", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("serves every component from one pair of window listeners", () => {
    const added = vi.spyOn(window, "addEventListener");
    const removed = vi.spyOn(window, "removeEventListener");
    const hooks = [1, 2, 3].map(() => renderHook(() => useAltKeyPressed()));
    const keyListeners = (spy: typeof added) =>
      spy.mock.calls.filter(([type]) => type === "keydown" || type === "keyup").length;
    expect(keyListeners(added)).toBe(2);

    hooks[0].unmount();
    hooks[1].unmount();
    expect(keyListeners(removed)).toBe(0);
    hooks[2].unmount();
    expect(keyListeners(removed)).toBe(2);
  });

  it("holds from a keydown carrying Alt until a keyup without it, for every component", () => {
    const first = renderHook(() => useAltKeyPressed());
    const second = renderHook(() => useAltKeyPressed());
    expect(first.result.current).toBe(false);

    press("keydown", true);
    expect(first.result.current).toBe(true);
    expect(second.result.current).toBe(true);

    // Another key released while Alt is still down.
    press("keyup", true);
    expect(first.result.current).toBe(true);

    press("keyup", false);
    expect(first.result.current).toBe(false);
    expect(second.result.current).toBe(false);
    first.unmount();
    second.unmount();
  });

  it("starts from not held once nothing was listening", () => {
    const held = renderHook(() => useAltKeyPressed());
    press("keydown", true);
    expect(held.result.current).toBe(true);
    held.unmount();

    // Alt released while nothing listened.
    press("keyup", false);
    const next = renderHook(() => useAltKeyPressed());
    expect(next.result.current).toBe(false);
    next.unmount();
  });
});
