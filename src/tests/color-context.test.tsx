// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { AnimatableValue } from "@semio/data";
import { AnimationContext } from "../context";
import { ColorContextProvider, useColors } from "../hooks/use-colors";
import { createAnimationStore } from "../store";

afterEach(cleanup);

const animatable = (color: string): AnimatableValue => ({
  id: "a",
  name: "a",
  type: "number",
  default: 0,
  constraints: {},
  pub: { public: true, output: "a", color },
});

function Row() {
  return <span data-testid="row">{useColors("a")}</span>;
}

test("a row shows an animatable's new colour after a recolour", () => {
  const store = createAnimationStore({ animatables: { a: animatable("#111111") } });
  render(
    <AnimationContext.Provider value={store}>
      <ColorContextProvider>
        <Row />
      </ColorContextProvider>
    </AnimationContext.Provider>,
  );
  expect(screen.getByTestId("row").textContent).toBe("#111111");
  act(() => store.getState().updateAnimatable("a", { pub: animatable("#222222").pub }));
  expect(screen.getByTestId("row").textContent).toBe("#222222");
});

test("one provider's colours do not appear in another's", () => {
  const first = createAnimationStore({ animatables: { a: animatable("#111111") } });
  const second = createAnimationStore({ animatables: {} });
  render(
    <>
      <AnimationContext.Provider value={first}>
        <ColorContextProvider>
          <Row />
        </ColorContextProvider>
      </AnimationContext.Provider>
      <AnimationContext.Provider value={second}>
        <ColorContextProvider>
          <Row />
        </ColorContextProvider>
      </AnimationContext.Provider>
    </>,
  );
  const [, other] = screen.getAllByTestId("row");
  expect(other.textContent).not.toBe("#111111");
});
