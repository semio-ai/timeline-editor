// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { createStore } from "zustand/vanilla";
import { usePlayerStore } from "../player/player-store";
import { AnimationContext } from "../context";
import type { AnimationStore } from "../store";
import {
  CanvasContent,
  MinimapCanvas,
  TimelineCanvas,
  TracksCanvas,
} from "../components/canvas-sheet/canvas-sheet";

vi.mock("@react-three/fiber", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@react-three/fiber")>()),
  Canvas: vi.fn(() => null),
}));

vi.mock("@semio/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@semio/ui")>()),
  TooltipHost: ({ children }: { children: ReactNode }) => children,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/**
 * What R3F's `<Canvas>` does with its children: renders them under its own
 * Suspense, whose fallback hands the canvas a promise that never settles, and
 * the canvas throws it into the host tree until the children are ready.
 */
function R3fLikeCanvas({ children }: { children: ReactNode }) {
  const [block, setBlock] = useState<Promise<never> | false>(false);
  if (block) throw block;
  return <Suspense fallback={<Block set={setBlock} />}>{children}</Suspense>;
}
function Block({ set }: { set: (block: Promise<never> | false) => void }) {
  useEffect(() => {
    set(new Promise<never>(() => {}));
    return () => set(false);
  }, [set]);
  return null;
}

/** Content that waits on something, as a text waits on its font. */
let startWaiting: (() => void) | undefined;
function Waiting() {
  const [wait, setWait] = useState<Promise<never>>();
  useEffect(() => {
    startWaiting = () => setWait(new Promise<never>(() => {}));
  }, []);
  if (wait) throw wait;
  return null;
}

/** The rest of the host page. */
let setElsewhere: ((value: string) => void) | undefined;
function Elsewhere() {
  const [value, setValue] = useState("before");
  setElsewhere = setValue;
  return <p>{value}</p>;
}

describe("a canvas whose content waits", () => {
  it("waits by itself, without holding back the host page", () => {
    render(
      <>
        <Elsewhere />
        <R3fLikeCanvas>
          <CanvasContent>
            <Waiting />
          </CanvasContent>
        </R3fLikeCanvas>
      </>,
    );
    act(() => startWaiting?.());
    act(() => setElsewhere?.("after"));
    expect(screen.getByText("after")).toBeTruthy();
  });

  const canvases = [
    ["timeline", () => <TimelineCanvas viewId="test-view" />],
    ["tracks", () => <TracksCanvas viewId="test-view" />],
    [
      "minimap",
      () => (
        <AnimationContext.Provider
          value={createStore(() => ({ playerStore: usePlayerStore })) as unknown as AnimationStore}
        >
          <MinimapCanvas />
        </AnimationContext.Provider>
      ),
    ],
  ] as const;

  it.each(canvases)("holds the %s canvas's whole content in its own boundary", (_name, create) => {
    render(create());
    const children = vi.mocked(Canvas).mock.lastCall?.[0].children as { type?: unknown };
    expect(children?.type).toBe(CanvasContent);
  });
});
