// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MotionValue } from "motion/react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { CanvasCamera } from "../../components/canvas-sheet/canvas-camera";
import { AnimationContext } from "../../context";
import { useDragGestures } from "../../hooks/use-drag-gestures";
import type { PlayerStore } from "../../player/player-store";
import { createMinimalAnimationStore } from "../../test-fixtures";
import { setViewport } from "../../viewport-state";
import { getDataViewportFromFrustum } from "../../viewport-utils";

const WIDTH = 600;

// jsdom has no pointer events, and the gesture library looks for them as it loads.
vi.hoisted(() => {
  class PointerEvent extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
    }
  }
  Object.assign(window, { PointerEvent, onpointerdown: null });
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: () => {},
    hasPointerCapture: () => false,
    releasePointerCapture: () => {},
  });
});

const three = vi.hoisted(() => ({ state: {} as { camera: unknown; gl: unknown; size: unknown } }));
vi.mock("@react-three/fiber", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@react-three/fiber")>()),
  useThree: (select = (state: unknown) => state) => select(three.state),
}));

const size = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
  /** Gives the mounted camera a new size object, which runs its effect again. */
  replace: (_next: Record<string, unknown>) => {},
}));
vi.mock("../../components/canvas-sheet/shared/motion-canvas-context", async () => {
  const { useState } = await import("react");
  return {
    useMotionCanvas: () => {
      const [current, replace] = useState(size.current);
      size.replace = replace;
      return { size: current };
    },
  };
});

let camera: THREE.OrthographicCamera;
let canvas: HTMLCanvasElement;
let player: PlayerStore;

/** The end bound's handle on the strip, dragged as the timeline's own is. */
function EndHandle() {
  const handlers = useDragGestures({ onDrag: (position) => setBounds(0, position) });
  return createPortal(<div data-testid="end" {...handlers} />, canvas);
}

/** The range the camera shows, without its padding. */
function expectRange(left: number, right: number) {
  const shown = getDataViewportFromFrustum(camera, WIDTH);
  expect(shown.left).toBeCloseTo(left, 6);
  expect(shown.right).toBeCloseTo(right, 6);
}

function setBounds(start: number, end: number) {
  player.getState().updatePlayerBounds(start, end);
}

beforeEach(() => {
  camera = new THREE.OrthographicCamera();
  canvas = document.body.appendChild(document.createElement("canvas"));
  three.state = { camera, gl: { domElement: canvas }, size: { width: WIDTH, height: 36 } };
  size.current = { width: new MotionValue(WIDTH), height: new MotionValue(36) };
  const store = createMinimalAnimationStore();
  player = store.getState().playerStore;
  player.getState().updateDuration(5000);
  setBounds(0, 5000);
  render(
    <AnimationContext.Provider value={store}>
      <CanvasCamera mode="fixed" />
      <EndHandle />
    </AnimationContext.Provider>,
  );
});

afterEach(() => {
  cleanup();
  canvas.remove();
  setViewport(0, 5000);
});

it("shows the whole animation, whatever the viewport and a loop window inside it", () => {
  setViewport(1000, 2000);
  setBounds(1500, 2500);
  expectRange(0, 5000);
});

it("widens to a playback bound outside the animation, and back", () => {
  setBounds(-300, 5000);
  expectRange(-300, 5000);
  setBounds(0, 7000);
  expectRange(0, 7000);
  setBounds(0, 5000);
  expectRange(0, 5000);
});

it("follows a change of duration", () => {
  player.getState().updateDuration(8000);
  expectRange(0, 8000);
});

it("keeps its range while a pointer is held on it, and catches up after the release", async () => {
  fireEvent.pointerDown(canvas);
  setBounds(-300, 5000);
  expectRange(0, 5000);
  (size.current.width as MotionValue<number>).set(WIDTH);
  expectRange(0, 5000);
  fireEvent.pointerUp(document.body);
  await vi.waitFor(() => expectRange(-300, 5000));
});

it("keeps its range when its effect runs again under a held pointer", async () => {
  fireEvent.pointerDown(canvas);
  act(() => size.replace({ ...size.current }));
  setBounds(-300, 5000);
  expectRange(0, 5000);
  fireEvent.pointerUp(document.body);
  await vi.waitFor(() => expectRange(-300, 5000));
});

it("catches up when its effect runs again just after the release", () => {
  fireEvent.pointerDown(canvas);
  setBounds(-300, 5000);
  fireEvent.pointerUp(document.body);
  act(() => size.replace({ ...size.current }));
  expectRange(-300, 5000);
  setBounds(0, 7000);
  expectRange(0, 7000);
});

it("keeps its range when another pointer is released", async () => {
  fireEvent.pointerDown(canvas, { pointerId: 1 });
  fireEvent.pointerDown(document.body, { pointerId: 2 });
  setBounds(-300, 5000);
  fireEvent.pointerUp(document.body, { pointerId: 2 });
  await new Promise((resolve) => setTimeout(resolve, 5));
  expectRange(0, 5000);
  fireEvent.pointerDown(canvas, { pointerId: 3 });
  fireEvent.pointerUp(document.body, { pointerId: 1 });
  await new Promise((resolve) => setTimeout(resolve, 5));
  expectRange(0, 5000);
  fireEvent.pointerUp(document.body, { pointerId: 3 });
  await vi.waitFor(() => expectRange(-300, 5000));
});

it("leaves a bound dragged past the end where it was let go", async () => {
  const handle = screen.getByTestId("end");
  const at = (clientX: number, buttons = 1) => ({ pointerId: 1, buttons, clientX, clientY: 0 });
  fireEvent.pointerDown(handle, at(560));
  fireEvent.pointerMove(handle, at(570));
  fireEvent.pointerMove(handle, at(760));
  const dragged = player.getState().player.bounds[1];
  expect(dragged).toBeGreaterThan(5000);
  fireEvent.pointerUp(handle, at(760, 0));
  await vi.waitFor(() => expectRange(0, dragged));
  expect(player.getState().player.bounds[1]).toBe(dragged);
});

it("rescales at once when a bound is dragged on another canvas", () => {
  fireEvent.pointerDown(document.body);
  setBounds(-300, 5000);
  expectRange(-300, 5000);
});
