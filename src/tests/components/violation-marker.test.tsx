// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AnimationContext } from "../../context";
import { createTestAnimationStore } from "../../test-fixtures/animation-store-factory";
import { ViolationMarker } from "../../components/controls/violation-marker";
import { ViolationVisibility } from "../../store-types";
import { entityRowId } from "../../functions";
import { ViolationType, type Violation } from "../../types";
import type { AnimationStore } from "../../store";

// Each entry's glyph as the code it draws, so a test can read which it is.
vi.mock("../../components/data-icon", () => ({
  DataIcon: ({ iconCode }: { iconCode: string }) => (
    <span data-testid="entry-glyph" data-code={iconCode} />
  ),
}));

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

  it("counts an entity's own violation under Selected Tracks only while the entity's row is selected", () => {
    const held: Violation = {
      id: "held",
      stampRange: { start: 0, end: 100 },
      type: ViolationType.Torque,
      namespace: "ns",
      subject: "shoulder_lift_joint",
    };
    const store = storeWith([violation("a", ViolationType.Velocity), held]);
    store.getState().setPreferences({ violationVisibility: ViolationVisibility.Selection });
    const select = (anchorRowId: string) => {
      store.setState((state) => ({
        selectionState: {
          ...state.selectionState,
          keypoints: new Map([["t1", new Set<string>()]]),
          reference: { ...state.selectionState.reference, rowId: anchorRowId } as never,
        },
      }));
      // The selection rebuilds the derived snapshot; the rows go back after it.
      store.setState({
        derivedSnapshot: storeWith([violation("a", ViolationType.Velocity), held]).getState()
          .derivedSnapshot,
      });
    };
    select("ns/i/t1");
    renderMarker(store);
    expect(marker()?.getAttribute("aria-label")).toBe("1 violation: Velocity Limit");
    cleanup();
    select(entityRowId("ns"));
    renderMarker(store);
    expect(marker()?.getAttribute("aria-label")).toBe("2 violations: Velocity Limit, Torque Limit");
  });
});

describe("pressing a row's violation marker", () => {
  // The popover's list measures itself, which jsdom cannot.
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens the violation popover listing the row's violations, without the row's press", () => {
    const store = storeWith([
      violation("a", ViolationType.Velocity),
      violation("b", ViolationType.Torque),
    ]);
    const rowPress = vi.fn();
    render(
      <AnimationContext.Provider value={store}>
        {/* A row that selects on press, as track and control rows do. */}
        <div
          role="row"
          tabIndex={-1}
          onPointerDown={rowPress}
          onClick={rowPress}
          onKeyDown={rowPress}
        >
          <ViolationMarker sourceRowId="row" trackIds={["t1"]} color="#ff0000" />
        </div>
      </AnimationContext.Provider>,
    );
    expect(screen.queryByTestId("violation-panel")).toBeNull();
    fireEvent.pointerDown(marker()!);
    fireEvent.click(marker()!);
    const panel = screen.getByTestId("violation-panel");
    expect(within(panel).getAllByTestId("violation-show-details")).toHaveLength(2);
    expect(rowPress).not.toHaveBeenCalled();
  });

  it("lists each violation it counts, though two are one track's and one kind's", () => {
    renderMarker(
      storeWith([
        { ...violation("a", ViolationType.Velocity), stampRange: { start: 0, end: 10 } },
        { ...violation("b", ViolationType.Velocity), stampRange: { start: 50, end: 60 } },
      ]),
    );
    expect(marker()?.getAttribute("aria-label")).toBe("2 violations: Velocity Limit");
    fireEvent.click(marker()!);
    const panel = screen.getByTestId("violation-panel");
    expect(within(panel).getAllByTestId("violation-show-details")).toHaveLength(2);
  });

  it("lists the row's violations, then the host's warnings, then its notes, in one list", () => {
    const store = storeWith([violation("a", ViolationType.Velocity)]);
    render(
      <AnimationContext.Provider value={store}>
        <ViolationMarker
          sourceRowId="row"
          trackIds={["t1"]}
          color="#ff0000"
          items={[
            { severity: "note", text: "Ignored: arming inputs cannot be animated.", trackId: "t1" },
            { severity: "warning", text: "Quori 7 does not declare this input.", trackId: "t1" },
          ]}
        />
      </AnimationContext.Provider>,
    );
    expect(marker()?.getAttribute("aria-label")).toBe(
      "1 violation: Velocity Limit; 1 warning; 1 note",
    );
    fireEvent.click(marker()!);
    const panel = screen.getByTestId("violation-panel");
    const text = panel.textContent ?? "";
    const at = (fragment: string) => text.indexOf(fragment);
    expect(at("Velocity")).toBeGreaterThan(-1);
    expect(at("Quori 7 does not declare this input.")).toBeGreaterThan(at("Velocity"));
    expect(at("Ignored: arming inputs cannot be animated.")).toBeGreaterThan(
      at("Quori 7 does not declare this input."),
    );
    // Only a violation has details to show.
    expect(within(panel).getAllByTestId("violation-show-details")).toHaveLength(1);
  });

  it("shows a row with notes alone, opening the same list", () => {
    const store = storeWith([]);
    render(
      <AnimationContext.Provider value={store}>
        <ViolationMarker
          sourceRowId="row"
          trackIds={["t1"]}
          color="#ff0000"
          items={[
            { severity: "note", text: "Ignored: arming inputs cannot be animated.", trackId: "t1" },
          ]}
        />
      </AnimationContext.Provider>,
    );
    expect(marker()?.getAttribute("aria-label")).toBe("1 note");
    fireEvent.click(marker()!);
    expect(screen.getByTestId("violation-panel").textContent).toContain(
      "Ignored: arming inputs cannot be animated.",
    );
  });

  it("draws a statement about a control with no track with its control's own glyph", () => {
    const store = storeWith([]);
    store.setState((state) => ({
      animatables: {
        ...state.animatables,
        lamp: {
          id: "lamp",
          name: "Lamp",
          type: "number",
          default: 0,
          constraints: {},
          pub: { public: true, units: "rad" },
        } as never,
      },
    }));
    render(
      <AnimationContext.Provider value={store}>
        <ViolationMarker
          sourceRowId="control:lamp"
          trackIds={[]}
          color="#ff0000"
          items={[
            { severity: "warning", text: "Quori 7 does not declare this input.", trackId: "lamp" },
          ]}
        />
      </AnimationContext.Provider>,
    );
    fireEvent.click(marker()!);
    const glyphs = within(screen.getByTestId("violation-panel")).getAllByTestId("entry-glyph");
    expect(glyphs.map((glyph) => glyph.dataset.code)).toEqual(["rad"]);
  });
});
