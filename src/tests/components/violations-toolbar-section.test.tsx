// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AnimationContext } from "../../context";
import {
  NAMESPACE_IDS,
  createTestAnimationStore,
} from "../../test-fixtures/animation-store-factory";
import { entityRowId } from "../../functions";
import { ViolationsToolbarSection } from "../../components/toolbar/violations-toolbar-section";
import { ViolationSalience, ViolationVisibility } from "../../store-types";
import { ViolationType, type Violation } from "../../types";
import type { AnimationStore } from "../../store";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value() {},
  });
  Object.defineProperty(HTMLElement.prototype, "getAnimations", {
    configurable: true,
    value: () => [],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const violation = (id: string, trackId: string, type = ViolationType.Velocity): Violation => ({
  id,
  stampRange: { start: 0, end: 100 },
  type,
  trackId,
  namespace: "ns",
  instanceId: "i",
});

/** A store whose derived rows hold `violations`, the first two in one row. */
function storeWith(violations: Violation[]): AnimationStore {
  const store = createTestAnimationStore();
  const row = (list: Violation[]) => ({
    computed: {
      violationSet: { violations: Object.fromEntries(list.map((v) => [v.id, v])), segments: [] },
    },
  });
  store.setState({
    derivedSnapshot: {
      rows: { a: row(violations.slice(0, 2)), b: row(violations.slice(2)) },
    } as never,
  });
  return store;
}

function renderWith(store: AnimationStore) {
  return render(
    <AnimationContext.Provider value={store}>
      <ViolationsToolbarSection />
    </AnimationContext.Provider>,
  );
}

const count = () => screen.getByTestId("violation-count");

describe("the violations block's count", () => {
  it("counts every violation once, leaving hidden kinds out", () => {
    const store = storeWith([
      violation("v1", "t1"),
      violation("v2", "t2", ViolationType.Upper),
      violation("v1", "t1"),
      violation("v3", "t3", ViolationType.Torque),
    ]);
    renderWith(store);
    expect(count().textContent).toBe("3");
    store.getState().setPreferences({ hiddenViolationTypes: [ViolationType.Torque] });
    cleanup();
    renderWith(store);
    expect(count().textContent).toBe("2");
  });

  it("counts only the selected tracks' violations", () => {
    const violations = [violation("v1", "t1"), violation("v2", "t2"), violation("v3", "t1")];
    const store = storeWith(violations);
    store.setState((state) => {
      const keypoints = new Map(state.selectionState.keypoints);
      keypoints.set("t1", new Set(["k"]));
      return { selectionState: { ...state.selectionState, keypoints } };
    });
    // The selection rebuilds the derived snapshot; the rows go back after it.
    store.setState({ derivedSnapshot: storeWith(violations).getState().derivedSnapshot });
    renderWith(store);
    expect(count().textContent).toBe("2");
  });

  it("counts an entity's own violations, naming the entity, and under a selection only with its row", () => {
    const held: Violation = {
      id: "held",
      stampRange: { start: 0, end: 100 },
      type: ViolationType.Torque,
      namespace: NAMESPACE_IDS.ALPHA,
      subject: "shoulder_lift_joint",
    };
    const violations = [violation("v1", "t1"), violation("v2", "t2"), held];
    const store = storeWith(violations);
    renderWith(store);
    expect(count().textContent).toBe("3");
    expect(count().getAttribute("aria-label")).toContain(
      "3 violations on 2 tracks and Namespace Alpha",
    );
    cleanup();
    const select = (anchorRowId: string) => {
      store.setState((state) => ({
        selectionState: {
          ...state.selectionState,
          keypoints: new Map([["t1", new Set<string>()]]),
          reference: { ...state.selectionState.reference, rowId: anchorRowId } as never,
        },
      }));
      store.setState({ derivedSnapshot: storeWith(violations).getState().derivedSnapshot });
    };
    select("ns/i/t1");
    renderWith(store);
    expect(count().textContent).toBe("1");
    cleanup();
    select(entityRowId(NAMESPACE_IDS.ALPHA));
    renderWith(store);
    expect(count().textContent).toBe("2");
  });

  it("caps the count at 99+", () => {
    renderWith(storeWith(Array.from({ length: 120 }, (_, i) => violation(`v${i}`, "t1"))));
    expect(count().textContent).toBe("99+");
  });

  it("opens and closes the host's violation list", () => {
    const store = storeWith([violation("v1", "t1")]);
    renderWith(store);
    expect(count().getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(count());
    expect(store.getState().violationListOpen).toBe(true);
    expect(count().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(count());
    expect(store.getState().violationListOpen).toBe(false);
  });
});

describe("the Violations menu", () => {
  async function openMenu() {
    fireEvent.keyDown(screen.getByTestId("violation-settings"), { key: "Enter" });
    return screen.findByRole("menuitemradio", { name: "Always" });
  }

  it("sets Visibility and Salience", async () => {
    const store = storeWith([]);
    renderWith(store);
    await openMenu();
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Never" }));
    await waitFor(() =>
      expect(store.getState().preferences.violationVisibility).toBe(ViolationVisibility.Hidden),
    );
    await openMenu();
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "High" }));
    await waitFor(() =>
      expect(store.getState().preferences.violationSalience).toBe(ViolationSalience.High),
    );
  });

  it("hides and shows a kind from Types", async () => {
    const store = storeWith([]);
    renderWith(store);
    await openMenu();
    const velocity = await screen.findByRole("menuitemcheckbox", { name: "Velocity Limit" });
    expect(velocity.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(velocity);
    await waitFor(() =>
      expect(store.getState().preferences.hiddenViolationTypes).toEqual([ViolationType.Velocity]),
    );
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Velocity Limit" }));
    await waitFor(() => expect(store.getState().preferences.hiddenViolationTypes).toEqual([]));
  });

  it("marks a kind the host could not check as not checked", async () => {
    const store = storeWith([]);
    store.setState({
      uncheckedViolationTypes: {
        [ViolationType.Torque]: ["Quori: no link carries physical attributes"],
      },
    });
    renderWith(store);
    await openMenu();
    expect(
      await screen.findByRole("menuitemcheckbox", { name: "Torque Limit · not checked" }),
    ).toBeTruthy();
  });
});
