// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { MotionValue } from "motion/react";
import * as THREE from "three";
import { CanvasCamera } from "../../components/canvas-sheet/canvas-camera";
import { AnimationContext } from "../../context";
import type { PlayerStore } from "../../player/player-store";
import { createMinimalAnimationStore } from "../../test-fixtures";
import { setViewport } from "../../viewport-state";
import { getDataViewportFromFrustum } from "../../viewport-utils";

const WIDTH = 600;

const three = vi.hoisted(() => ({ state: {} as { camera: unknown; gl: unknown } }));
vi.mock("@react-three/fiber", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@react-three/fiber")>()),
  useThree: (select: (state: unknown) => unknown) => select(three.state),
}));

const size = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("../../components/canvas-sheet/shared/motion-canvas-context", () => ({
  useMotionCanvas: () => ({ size: size.current }),
}));

let camera: THREE.OrthographicCamera;
let canvas: HTMLCanvasElement;
let player: PlayerStore;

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
  three.state = { camera, gl: { domElement: canvas } };
  size.current = { width: new MotionValue(WIDTH), height: new MotionValue(36) };
  const store = createMinimalAnimationStore();
  player = store.getState().playerStore;
  player.getState().updateDuration(5000);
  setBounds(0, 5000);
  render(
    <AnimationContext.Provider value={store}>
      <CanvasCamera mode="fixed" />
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

it("keeps its range while a pointer is held on it, and catches up on release", () => {
  fireEvent.pointerDown(canvas);
  setBounds(-300, 5000);
  expectRange(0, 5000);
  (size.current.width as MotionValue<number>).set(WIDTH);
  expectRange(0, 5000);
  fireEvent.pointerUp(document.body);
  expectRange(-300, 5000);
});

it("rescales at once when a bound is dragged on another canvas", () => {
  fireEvent.pointerDown(document.body);
  setBounds(-300, 5000);
  expectRange(-300, 5000);
});
