// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { TimeDisplay } from "@semio/ui";
import { AnimationContext } from "../../context";
import { ColorContextProvider, NameContextProvider } from "../../hooks";
import { createTestAnimationStore } from "../../test-fixtures/animation-store-factory";
import {
  ViolationPanel,
  ViolationPopover,
  VIOLATION_PANEL_VISIBLE_ROWS,
} from "../../components/violation-panel";
import { ViolationType, type Violation, type ViolationSegment } from "../../types";
import type { ViolationSelection } from "../../functions/violation-types";
import type { AnimationStore } from "../../store";

/**
 * The popover a violation band opens: one listing row per violation, Show
 * Details opening it in the host's inspector, and the inspected violation
 * shown as the selected row.
 */

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value() {},
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SHOULDER_COLOR = "#e5484d";
const ELBOW_COLOR = "#3e63dd";

const violation = (
  id: string,
  trackId: string,
  type: ViolationType,
  start: number,
  end: number,
): Violation => ({
  id,
  stampRange: { start, end },
  type,
  trackId,
  namespace: "ns",
  instanceId: "i",
});

function storeWithTracks(): AnimationStore {
  const store = createTestAnimationStore();
  store.setState({
    framerate: 30,
    timeDisplay: TimeDisplay.Frames,
    animatables: {
      shoulder: {
        id: "shoulder",
        name: "Shoulder",
        type: "number",
        pub: { units: "rad", color: SHOULDER_COLOR },
      },
      elbow: {
        id: "elbow",
        name: "Elbow",
        type: "number",
        pub: { units: "m", color: ELBOW_COLOR },
      },
    } as never,
    tracks: {
      t1: { id: "t1", animatableId: "shoulder", points: [] },
      t2: { id: "t2", animatableId: "elbow", points: [] },
    } as never,
  });
  return store;
}

/** A robot's own violation: on its namespace, naming a joint, on the timeline's clock. */
const own = (id: string, subject: string, start: number, end: number): Violation => ({
  id,
  stampRange: { start, end },
  type: ViolationType.Torque,
  namespace: "ns",
  subject,
});

function renderPanel(
  store: AnimationStore,
  violations: Violation[],
  selection?: ViolationSelection,
) {
  const segment: ViolationSegment = {
    id: "segment",
    stampRange: { start: 0, end: 2000 },
    violations: violations.map((v) => v.id),
  };
  return render(
    <AnimationContext.Provider value={store}>
      <ColorContextProvider>
        <NameContextProvider>
          <ViolationPanel
            segment={segment}
            violations={Object.fromEntries(violations.map((v) => [v.id, v]))}
            selection={selection}
          />
        </NameContextProvider>
      </ColorContextProvider>
    </AnimationContext.Provider>,
  );
}

const rows = () => [...document.querySelectorAll<HTMLElement>("[aria-selected]")];
const rowNamed = (text: string) => rows().find((row) => row.textContent?.includes(text));

const TWO_TRACKS = [
  violation("v-shoulder", "t1", ViolationType.Velocity, 0, 500),
  violation("v-elbow", "t2", ViolationType.Upper, 1000, 2000),
];

describe("the violation popover's rows", () => {
  it("gives each violation its track's glyph in its colour, its name and kind, and its frames", () => {
    renderPanel(storeWithTracks(), TWO_TRACKS);
    expect(rows()).toHaveLength(2);
    const shoulder = rowNamed("Shoulder");
    // Beside a track's name, every row being a limit's, the kind's short name,
    // in full on hover.
    expect(shoulder?.textContent).toContain("Velocity");
    expect(shoulder?.textContent).not.toContain("Limit");
    expect(shoulder?.querySelector('[title="Velocity Limit"]')).not.toBeNull();
    expect(shoulder?.textContent).toContain("0f–15f");
    expect(shoulder?.innerHTML).toContain(SHOULDER_COLOR);
    const elbow = rowNamed("Elbow");
    expect(elbow?.textContent).toContain("Upper");
    expect(elbow?.textContent).toContain("30f–60f");
    expect(elbow?.innerHTML).toContain(ELBOW_COLOR);
  });

  it("places the frames on the timeline's clock, by the instance's offset and timescale", () => {
    const store = storeWithTracks();
    store.setState({
      namespaces: {
        ns: {
          id: "ns",
          animationInstances: { i: { id: "i", settings: { offset: 1000, timescale: 2 } } },
        },
      } as never,
    });
    renderPanel(store, TWO_TRACKS);
    // 0–500 ms of the animation, played at twice the speed from 1 s: 1000–1250 ms.
    expect(rowNamed("Shoulder")?.textContent).toContain("30f–38f");
  });

  it("labels the frames as the timeline labels time", () => {
    const store = storeWithTracks();
    store.setState({ timeDisplay: TimeDisplay.Seconds });
    renderPanel(store, TWO_TRACKS);
    expect(rowNamed("Elbow")?.textContent).toContain("1.00s–2.00s");
  });

  it("names only the kind on each row when the header already names the one track", () => {
    renderPanel(storeWithTracks(), [
      violation("a", "t1", ViolationType.Velocity, 0, 500),
      violation("b", "t1", ViolationType.Upper, 600, 900),
    ]);
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.not.stringContaining("Shoulder"),
      expect.not.stringContaining("Shoulder"),
    ]);
    expect(rowNamed("Upper Limit")).toBeTruthy();
  });

  it("names an entity's own violation by its subject, on the timeline's clock as it is", () => {
    const store = storeWithTracks();
    store.setState({
      namespaces: {
        ns: {
          id: "ns",
          animationInstances: { i: { id: "i", settings: { offset: 1000, timescale: 2 } } },
        },
      } as never,
    });
    renderPanel(store, [...TWO_TRACKS, own("v-held", "shoulder_lift_joint", 1000, 1500)]);
    const held = rowNamed("shoulder_lift_joint");
    expect(held?.textContent).toContain("Torque");
    // Its stamps are the timeline's: no instance places them.
    expect(held?.textContent).toContain("30f–45f");
    // It has no track, so no track's colour.
    expect(held?.innerHTML).not.toContain(SHOULDER_COLOR);
    expect(held?.innerHTML).not.toContain(ELBOW_COLOR);
  });

  it("heads a band over several tracks with their count", () => {
    renderPanel(storeWithTracks(), TWO_TRACKS);
    expect(screen.getByText("2 tracks")).toBeTruthy();
  });

  it("heads a band over a track and a robot's own violation as both, in the default colour", () => {
    const store = storeWithTracks();
    store.setState({
      namespaces: { ns: { id: "ns", name: "UR3", animationInstances: {} } } as never,
    });
    renderPanel(store, [TWO_TRACKS[0], own("v-held", "elbow_joint", 0, 500)]);
    const header = screen.getByText("1 track and UR3").closest<HTMLElement>("[style]")!;
    const style = header.getAttribute("style") ?? "";
    // The shoulder's colour, as the browser spells it either way.
    expect(style).not.toContain(SHOULDER_COLOR);
    expect(style).not.toContain("229, 72, 77");
  });

  it("names each subject on its row, though they are one entity's", () => {
    renderPanel(storeWithTracks(), [
      own("a", "shoulder_lift_joint", 0, 500),
      own("b", "elbow_joint", 0, 500),
    ]);
    expect(rowNamed("shoulder_lift_joint")?.textContent).toContain("Torque");
    expect(rowNamed("elbow_joint")?.textContent).toContain("Torque");
    // Every one the robot's own: the header names the robot.
    expect(screen.getByText("ns")).toBeTruthy();
  });

  it("lists an entity's own violations under Selected Tracks only while its row is selected", () => {
    const violations = [...TWO_TRACKS, own("v-held", "shoulder_lift_joint", 1000, 1500)];
    renderPanel(storeWithTracks(), violations, { trackIds: new Set(["t1"]), entities: new Set() });
    expect(rows()).toHaveLength(1);
    expect(rowNamed("shoulder_lift_joint")).toBeUndefined();
    cleanup();
    renderPanel(storeWithTracks(), violations, {
      trackIds: new Set(["t1", "t2"]),
      entities: new Set(["ns"]),
    });
    expect(rows()).toHaveLength(3);
    expect(rowNamed("shoulder_lift_joint")).toBeTruthy();
  });

  it("opens a violation in the inspector from Show Details", () => {
    const store = storeWithTracks();
    renderPanel(store, TWO_TRACKS);
    const elbow = rowNamed("Elbow");
    if (!elbow) throw new Error("no Elbow row");
    fireEvent.click(within(elbow).getByRole("button", { name: "Show details in the inspector" }));
    expect(store.getState().inspectedViolationId).toBe("v-elbow");
    expect(store.getState().violationListOpen).toBe(true);
  });

  it("shows the violation open in the inspector as the selected row, and follows it", () => {
    const store = storeWithTracks();
    store.getState().inspectViolation("v-shoulder");
    renderPanel(store, TWO_TRACKS);
    expect(rowNamed("Shoulder")?.getAttribute("aria-selected")).toBe("true");
    expect(rowNamed("Elbow")?.getAttribute("aria-selected")).toBe("false");
    fireEvent.click(rowNamed("Elbow")!);
    expect(store.getState().inspectedViolationId).toBe("v-elbow");
    expect(rowNamed("Elbow")?.getAttribute("aria-selected")).toBe("true");
    expect(rowNamed("Shoulder")?.getAttribute("aria-selected")).toBe("false");
  });

  it("selects no row when the inspector shows the list", () => {
    renderPanel(storeWithTracks(), TWO_TRACKS);
    expect(rows().every((row) => row.getAttribute("aria-selected") === "false")).toBe(true);
  });

  it("is five rows tall before it scrolls", () => {
    // A track breaking one kind twice is one row, so each violation is its own track and kind.
    const kinds = [
      ViolationType.Upper,
      ViolationType.Lower,
      ViolationType.Velocity,
      ViolationType.Rate,
    ];
    const many = ["t1", "t2"].flatMap((trackId) =>
      kinds.map((type, index) =>
        violation(`${trackId}-${type}`, trackId, type, index * 100, index * 100 + 50),
      ),
    );
    renderPanel(storeWithTracks(), many);
    expect(rows().length).toBeGreaterThan(VIOLATION_PANEL_VISIBLE_ROWS);
    const list = screen.getByLabelText("Violations here");
    const scroller = list.closest<HTMLElement>("[style*='max-height']");
    expect(scroller?.style.maxHeight).toBe(`${(VIOLATION_PANEL_VISIBLE_ROWS * 36).toString()}px`);
  });
});

describe("the popover as a band's tooltip draws it", () => {
  const segmentOf = (violations: Violation[]): ViolationSegment => ({
    id: "segment",
    stampRange: { start: 0, end: 2000 },
    violations: violations.map((v) => v.id),
  });

  it("renders outside the editor's providers, as an app-wide tooltip host draws it", () => {
    // An app-wide tooltip host can sit above every pane's store: nothing here provides one.
    const store = storeWithTracks();
    render(
      <ViolationPopover
        store={store}
        segment={segmentOf(TWO_TRACKS)}
        violations={Object.fromEntries(TWO_TRACKS.map((v) => [v.id, v]))}
      />,
    );
    expect(rowNamed("Shoulder")?.textContent).toContain("Velocity");
    fireEvent.click(
      within(rowNamed("Elbow")!).getByRole("button", { name: "Show details in the inspector" }),
    );
    expect(store.getState().inspectedViolationId).toBe("v-elbow");
  });

  it("is needed: the bare panel cannot render there", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(
        <ViolationPanel
          segment={segmentOf(TWO_TRACKS)}
          violations={Object.fromEntries(TWO_TRACKS.map((v) => [v.id, v]))}
        />,
      ),
    ).toThrow(/Missing AnimationProvider/);
  });

  it("lists a track's violation once per instance, each with its own id", () => {
    const store = storeWithTracks();
    const first = violation("i1-v", "t1", ViolationType.Velocity, 0, 500);
    const second = {
      ...violation("i2-v", "t1", ViolationType.Velocity, 100, 600),
      instanceId: "i2",
    };
    renderPanel(store, [first, second]);
    expect(rows()).toHaveLength(2);
    fireEvent.click(rows()[1]);
    expect(store.getState().inspectedViolationId).toBe("i2-v");
  });
});

describe("the inspected violation in the store", () => {
  it("goes back to the list on inspecting nothing, keeping the inspector open", () => {
    const store = createTestAnimationStore();
    store.getState().inspectViolation("v");
    store.getState().inspectViolation(undefined);
    expect(store.getState().inspectedViolationId).toBeUndefined();
    expect(store.getState().violationListOpen).toBe(true);
  });

  it("is let go when the inspector closes, and stays when it opens", () => {
    const store = createTestAnimationStore();
    store.getState().inspectViolation("v");
    store.getState().setViolationListOpen(true);
    expect(store.getState().inspectedViolationId).toBe("v");
    store.getState().setViolationListOpen(false);
    expect(store.getState().inspectedViolationId).toBeUndefined();
    expect(store.getState().violationListOpen).toBe(false);
  });
});
