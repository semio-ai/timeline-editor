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

test("a control's override colours it and its track ahead of the track's own colour", () => {
  const store = createAnimationStore({ animatables: { a: animatable("#111111") } });
  act(() =>
    store.setState({
      tracks: {
        t: { id: "t", animatableId: "a", points: [], settings: { color: "#222222" } },
      } as never,
    }),
  );
  function Rows() {
    return (
      <>
        <span data-testid="control">{useColors("a")}</span>
        <span data-testid="track">{useColors("t")}</span>
      </>
    );
  }
  render(
    <AnimationContext.Provider value={store}>
      <ColorContextProvider>
        <Rows />
      </ColorContextProvider>
    </AnimationContext.Provider>,
  );
  expect(screen.getByTestId("track").textContent).toBe("#222222");
  act(() => store.getState().setControlOverride("a", { color: "#333333" }));
  expect(screen.getByTestId("control").textContent).toBe("#333333");
  expect(screen.getByTestId("track").textContent).toBe("#333333");
  // The model and the animation keep the colours their authors gave them.
  expect(store.getState().animatables.a.pub?.color).toBe("#111111");
  expect(store.getState().tracks.t.settings?.color).toBe("#222222");
});
