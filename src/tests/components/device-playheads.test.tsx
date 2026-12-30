// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { motionValue } from "motion/react";
import { createStore } from "zustand/vanilla";
import { DevicePlayheadsLegend } from "../../components/device-playheads-legend";
import { DevicePlayheadMarkers } from "../../components/canvas-sheet/overlays/device-playhead-markers";
import { AnimationContext } from "../../context";
import { useDevicePlayheads } from "../../hooks";
import { useDevicePlayheadsStore, type DevicePlayhead } from "../../player/device-playheads-store";
import { usePlayerStore, type PlayerStore } from "../../player/player-store";
import type { AnimationStore } from "../../store";

const invalidate = vi.hoisted(() => vi.fn());
vi.mock("@react-three/fiber", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@react-three/fiber")>()),
  useThree: (selector: (state: unknown) => unknown) => selector({ invalidate }),
}));
const scale = motionValue(1);
vi.mock("../../components/canvas-sheet/shared/motion-canvas-context", () => ({
  useMotionCanvas: () => ({ invariantScaleX: scale }),
}));

const ARM: DevicePlayhead = { id: "arm", name: "UR5", color: "#ff0000", stamp: 100 };
const FACE: DevicePlayhead = { id: "face", name: "Face", color: "#00ff00", stamp: 200 };
const show = (...playheads: DevicePlayhead[]) =>
  act(() => useDevicePlayheadsStore.getState().updateDevicePlayheads(playheads));

function Sheet({
  children,
  playerStore = usePlayerStore,
}: {
  children: ReactNode;
  playerStore?: PlayerStore;
}) {
  const store = createStore(() => ({ playerStore })) as unknown as AnimationStore;
  return <AnimationContext.Provider value={store}>{children}</AnimationContext.Provider>;
}

beforeEach(() => {
  // jsdom draws the meshes as unknown elements, which take a position and a scale as three's do.
  for (const name of ["position", "scale"]) {
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement & Record<string, unknown>) {
        return (this[`_${name}`] ??= { x: Number.NaN });
      },
    });
  }
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  show();
  vi.restoreAllMocks();
  invalidate.mockClear();
  for (const name of ["position", "scale"]) {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
  }
});

const meshes = (container: HTMLElement) =>
  [...container.querySelectorAll("mesh")] as unknown as { position: { x: number } }[];

it("names each device that has a playhead, and nothing when none has", () => {
  const { container } = render(
    <Sheet>
      <DevicePlayheadsLegend />
    </Sheet>,
  );
  expect(container.childElementCount).toBe(0);

  show(ARM, FACE);
  expect(screen.getAllByTestId("robot-playhead").map((entry) => entry.textContent)).toEqual([
    "UR5",
    "Face",
  ]);

  show();
  expect(container.childElementCount).toBe(0);
});

it("moves each device's line to its stamp without rendering", () => {
  const renders = vi.fn();
  function Probe() {
    renders(useDevicePlayheads().map(({ id }) => id));
    return null;
  }
  show(ARM, FACE);
  const { container } = render(
    <Sheet>
      <Probe />
      <DevicePlayheadMarkers />
    </Sheet>,
  );
  expect(meshes(container).map((mesh) => mesh.position.x)).toEqual([100, 200]);
  const colors = [...container.querySelectorAll("meshbasicmaterial")];
  expect(colors.map((material) => material.getAttribute("color"))).toEqual(["#ff0000", "#00ff00"]);
  renders.mockClear();
  invalidate.mockClear();

  show({ ...ARM, stamp: 150 }, FACE);
  expect(meshes(container).map((mesh) => mesh.position.x)).toEqual([150, 200]);
  expect(renders).not.toHaveBeenCalled();
  // A canvas that draws on demand is asked for the frame that shows the move.
  expect(invalidate).toHaveBeenCalledOnce();

  show(FACE);
  expect(meshes(container)).toHaveLength(1);
  expect(renders).toHaveBeenLastCalledWith(["face"]);
});

it("notifies nobody of playheads equal to the ones shown", () => {
  show(ARM);
  const listener = vi.fn();
  const unsubscribe = useDevicePlayheadsStore.subscribe(listener);
  show({ ...ARM });
  expect(listener).not.toHaveBeenCalled();
  unsubscribe();
});

it("follows a host that changes its own object and passes it again", () => {
  const arm = { ...ARM };
  show(arm);
  arm.stamp += 40;
  show(arm);
  expect(useDevicePlayheadsStore.getState().playheads[0].stamp).toBe(ARM.stamp + 40);
});

it("draws none in a sheet whose player is not the shared one", () => {
  const own = createStore(() => usePlayerStore.getState()) as unknown as PlayerStore;
  show(ARM);
  const { container } = render(
    <Sheet playerStore={own}>
      <DevicePlayheadsLegend />
      <DevicePlayheadMarkers />
    </Sheet>,
  );
  expect(container.childElementCount).toBe(0);
});
