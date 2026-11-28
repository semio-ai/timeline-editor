// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AnimationContext } from "../../context";
import { createTestAnimationStore } from "../../test-fixtures/animation-store-factory";
import { ViolationMarker } from "../../components/controls/violation-marker";
import { ViolationVisibility } from "../../store-types";
import { ViolationType, type Violation } from "../../types";
import type { AnimationStore } from "../../store";

afterEach(cleanup);

const violation = (id: string, type: ViolationType): Violation => ({
  id,
  stampRange: { start: 0, end: 100 },
  type,
  trackId: "t1",
  namespace: "ns",
  instanceId: "i",
});

function storeWith(violations: Violation[]): AnimationStore {
  const store = createTestAnimationStore();
  store.setState({
    derivedSnapshot: {
      rows: {
        row: {
          computed: {
            violationSet: {
              violations: Object.fromEntries(violations.map((v) => [v.id, v])),
              segments: [],
            },
          },
        },
      },
    } as never,
  });
  return store;
}

function renderMarker(store: AnimationStore) {
  return render(
    <AnimationContext.Provider value={store}>
      <ViolationMarker sourceRowId="row" trackIds={["t1"]} color="#ff0000" />
    </AnimationContext.Provider>,
  );
}

const marker = () => screen.queryByTestId("violation-marker");

describe("a track row's violation marker", () => {
  it("names how many violations the row has, and of which kinds", () => {
    renderMarker(
      storeWith([
        violation("a", ViolationType.Velocity),
        violation("b", ViolationType.Torque),
        violation("c", ViolationType.Velocity),
      ]),
    );
    expect(marker()?.getAttribute("aria-label")).toBe("3 violations: Velocity Limit, Torque Limit");
  });

  it("shows nothing for a row without a violation", () => {
    renderMarker(storeWith([]));
    expect(marker()).toBeNull();
  });

  it("leaves hidden kinds out, and disappears when every kind it has is hidden", () => {
    const store = storeWith([
      violation("a", ViolationType.Velocity),
      violation("b", ViolationType.Torque),
    ]);
    store.getState().setPreferences({ hiddenViolationTypes: [ViolationType.Torque] });
    renderMarker(store);
    expect(marker()?.getAttribute("aria-label")).toBe("1 violation: Velocity Limit");
    cleanup();
    store.getState().setPreferences({
      hiddenViolationTypes: [ViolationType.Torque, ViolationType.Velocity],
    });
    renderMarker(store);
    expect(marker()).toBeNull();
  });

  it("follows Visibility: none for Never, and only on a selected track's row for Selected Tracks", () => {
    const store = storeWith([violation("a", ViolationType.Velocity)]);
    store.getState().setPreferences({ violationVisibility: ViolationVisibility.Hidden });
    renderMarker(store);
    expect(marker()).toBeNull();
    cleanup();
    store.getState().setPreferences({ violationVisibility: ViolationVisibility.Selection });
    renderMarker(store);
    expect(marker()).toBeNull();
    cleanup();
    store.setState((state) => {
      const keypoints = new Map(state.selectionState.keypoints);
      keypoints.set("t1", new Set(["k"]));
      return { selectionState: { ...state.selectionState, keypoints } };
    });
    store.setState({
      derivedSnapshot: storeWith([violation("a", ViolationType.Velocity)]).getState()
        .derivedSnapshot,
    });
    renderMarker(store);
    expect(marker()).not.toBeNull();
  });
});
