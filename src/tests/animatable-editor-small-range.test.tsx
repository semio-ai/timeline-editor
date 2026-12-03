// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { AnimatableValue } from "@semio/data";
import { AnimatableEditor } from "../components/animatable-editor";
import { AnimationContext } from "../context";
import { createAnimationStore } from "../store";
import type { SourceRowData, Track } from "../types";

// use-gesture reads drags from pointer events when the window supports them; it
// decides when it loads, so jsdom gets that support before the imports.
vi.hoisted(() => {
  (window as unknown as { onpointerdown: null }).onpointerdown = null;
  const proto = Element.prototype as unknown as Record<string, () => void>;
  proto.setPointerCapture = () => {};
  proto.releasePointerCapture = () => {};
});

/**
 * The shared field rounds every drag and wheel result to two decimals of the unit
 * it shows. A number in metres whose declared range is a few hundredths of a metre
 * would then move on a grid as coarse as its whole range, so the row shows it in
 * millimetres. Each case reads what is shown and what the row hands back in metres.
 */

const WIDTH = 100;

function renderEditor(units: string, stored: number, min?: number, max?: number) {
  const animatable = {
    id: "a",
    name: "Value",
    type: "number",
    default: stored,
    constraints: min === undefined && max === undefined ? undefined : { min, max },
    pub: { public: true, output: "out", units },
  } as unknown as AnimatableValue;
  const track = {
    id: "t",
    name: "Track",
    animatableId: "a",
    points: [],
  } as unknown as Track<number>;
  const store = createAnimationStore({ animatables: { a: animatable }, tracks: { t: track } });
  // The row hands dragged and wheeled values to the animation's drag pipeline;
  // record what it hands over, in stored units.
  const updateValueDrag = vi.fn();
  store.setState({
    startValueDrag: vi.fn(),
    updateValueDrag,
    commitValueDrag: vi.fn(),
    cancelValueDrag: vi.fn(),
  });
  const data = {
    editable: true,
    selectable: true,
    animationId: "anim",
    namespaceId: "ns",
    instanceId: "inst",
    type: "number",
    trackId: "t",
    animatableId: "a",
  } as unknown as SourceRowData;
  const handleValueChange = vi.fn();
  const view = render(
    <AnimationContext.Provider value={store}>
      <AnimatableEditor
        rowId="row"
        data={data}
        playing={false}
        handleValueChange={handleValueChange}
        hideLabel
      />
    </AnimationContext.Provider>,
  );
  const field = view.container.querySelector<HTMLInputElement>("input.grid-area-input-field");
  const suffix = view.container.querySelector<HTMLInputElement>("input.grid-area-input-units");
  const bounds = view.container.querySelector<HTMLLabelElement>("label");
  if (!field || !bounds) throw new Error("no value input");
  return { field, suffix, bounds, handleValueChange, updateValueDrag };
}

function type(field: HTMLInputElement, text: string) {
  fireEvent.click(field);
  fireEvent.change(field, { target: { value: text } });
}

function pointer(target: HTMLElement, name: string, x: number) {
  const event = new Event(name, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    pointerType: { value: "mouse" },
    button: { value: 0 },
    buttons: { value: name === "pointerup" ? 0 : 1 },
    clientX: { value: x },
    clientY: { value: 5 },
  });
  act(() => {
    target.dispatchEvent(event);
  });
}

/** A mouse drag `dx` pixels to the right, one pixel per move. */
function drag(target: HTMLElement, dx: number) {
  pointer(target, "pointerdown", 50);
  for (let step = 1; step <= dx; step += 1) pointer(target, "pointermove", 50 + step);
  pointer(target, "pointerup", 50 + dx);
}

/** The stored metres that `fn`'s last call handed over. */
const lastStored = (fn: ReturnType<typeof vi.fn>) =>
  (fn.mock.lastCall?.[0] as { currentValue: number }).currentValue;

/** Whether `value` sits on a grid of `step`, within floating-point error. */
const onGrid = (value: number, step: number) =>
  Math.abs(value / step - Math.round(value / step)) < 1e-6;

describe("AnimatableEditor, a number in metres with a small range", () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0,
      right: WIDTH,
      top: 0,
      bottom: 10,
      width: WIDTH,
      height: 10,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test("shows millimetres", () => {
    const { field, suffix } = renderEditor("m", 0.004, -0.015, 0.015);
    expect(field.value).toBe("4.00");
    expect(suffix?.value).toBe("mm");
  });

  test("a drag lands on a hundredth of a millimetre, not a hundredth of a metre", () => {
    const { bounds, updateValueDrag } = renderEditor("m", 0, -0.015, 0.015);
    drag(bounds, 7);
    expect(updateValueDrag).toHaveBeenCalled();
    const stored = lastStored(updateValueDrag);
    expect(stored).not.toBe(0);
    expect(Math.abs(stored)).toBeLessThan(0.01);
    expect(onGrid(stored, 0.00001)).toBe(true);
    expect(onGrid(stored, 0.01)).toBe(false);
  });

  test("a wheel notch moves the value by a hundredth of the range", () => {
    const { field, bounds, updateValueDrag } = renderEditor("m", 0, -0.015, 0.015);
    fireEvent.click(field);
    fireEvent.wheel(bounds, { deltaY: 1, clientX: 50, clientY: 5 });
    expect(updateValueDrag).toHaveBeenCalled();
    expect(lastStored(updateValueDrag)).toBeCloseTo(0.0003, 9);
  });

  test("typed millimetres are stored as metres", () => {
    const { field, handleValueChange } = renderEditor("m", 0, -0.015, 0.015);
    type(field, "12");
    expect(handleValueChange.mock.lastCall?.[0]).toBeCloseTo(0.012, 12);
  });
});

describe("AnimatableEditor, numbers the small-range display leaves alone", () => {
  afterEach(cleanup);

  test("metres with a range wider than the threshold stay in metres", () => {
    const { field, suffix, handleValueChange } = renderEditor("m", 0.25, -1.5, 1.5);
    expect(field.value).toBe("0.25");
    expect(suffix?.value).toBe("m");
    type(field, "1.2");
    expect(handleValueChange.mock.lastCall?.[0]).toBeCloseTo(1.2, 12);
  });

  test("metres with no declared range stay in metres", () => {
    const { field, suffix, handleValueChange } = renderEditor("m", 0.25);
    expect(field.value).toBe("0.25");
    expect(suffix?.value).toBe("m");
    type(field, "0.5");
    expect(handleValueChange.mock.lastCall?.[0]).toBeCloseTo(0.5, 12);
  });

  test("radians with a small range stay in degrees", () => {
    const { field, suffix, handleValueChange } = renderEditor("rad", 0.01, -0.015, 0.015);
    expect(Number(field.value)).toBeCloseTo((0.01 * 180) / Math.PI, 2);
    expect(suffix?.value).toBe("°");
    type(field, "0.5");
    expect(handleValueChange.mock.lastCall?.[0]).toBeCloseTo((0.5 * Math.PI) / 180, 12);
  });
});
