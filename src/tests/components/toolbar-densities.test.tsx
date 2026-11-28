// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AnimationContext } from "../../context";
import { createTestAnimationStore } from "../../test-fixtures/animation-store-factory";
import { Toolbar } from "../../components/toolbar";
import { HandleVisibility } from "../../store-types";
import { TrackRender } from "../../types";
import type { AnimationStore } from "../../store";

/**
 * The toolbar's groups and its three densities. jsdom applies no container
 * queries, so a density is checked by the classes each part carries — the
 * same two widths for every group — and every part renders at once.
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

const VIEW = "view";

function renderToolbar(trackRender: TrackRender): AnimationStore {
  const store = createTestAnimationStore();
  store.setState((state) => ({
    editorViews: { ...state.editorViews, [VIEW]: { ...state.editorViews[VIEW], trackRender } },
  }));
  render(
    <AnimationContext.Provider value={store}>
      <Toolbar
        viewId={VIEW}
        viewIds={[VIEW]}
        onSelectView={() => {}}
        onCreateView={() => {}}
        onCopyView={() => {}}
        onRemoveView={() => {}}
      />
    </AnimationContext.Provider>,
  );
  return store;
}

const open = (testId: string) => fireEvent.keyDown(screen.getByTestId(testId), { key: "Enter" });

describe("the toolbar's densities", () => {
  it("switches every group between its own controls and one menu button at 520 px", () => {
    renderToolbar(TrackRender.Key);
    const groups = document.querySelectorAll('[data-density="group"]');
    const menus = document.querySelectorAll('[data-density="menu"]');
    // View, Handles, Violations and Viewport.
    expect(groups).toHaveLength(4);
    expect(menus).toHaveLength(4);
    groups.forEach((group) => expect(group.className).toContain("hidden @[520px]:flex"));
    menus.forEach((menu) => expect(menu.className).toContain("flex @[520px]:hidden"));
  });

  it("drops label text at 890 px and keeps the readings", () => {
    renderToolbar(TrackRender.Key);
    const label = within(screen.getByTestId("view-mode")).getByText("Key View");
    expect(label.className).toContain("hidden @[890px]:inline");
    // The zoom percentage and the violation count are readings: never hidden by width.
    expect(screen.getByTestId("zoom").textContent).toMatch(/%/);
    expect(screen.getByTestId("violation-count").querySelector("span")?.className).not.toContain(
      "@[890px]",
    );
  });
});

describe("the View group", () => {
  it("offers view settings in the spline view only", () => {
    renderToolbar(TrackRender.Key);
    expect(screen.getByTestId("view-settings").hasAttribute("disabled")).toBe(true);
    cleanup();
    renderToolbar(TrackRender.Spline);
    expect(screen.getByTestId("view-settings").hasAttribute("disabled")).toBe(false);
  });

  it("holds only the view modes in its select, and handle visibility in its settings", async () => {
    renderToolbar(TrackRender.Spline);
    open("view-mode");
    await screen.findByRole("menuitemradio", { name: "Spline View" });
    expect(screen.queryByRole("menuitemradio", { name: "Uniform Y" })).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    cleanup();
    const spline = renderToolbar(TrackRender.Spline);
    open("view-settings");
    expect(await screen.findByRole("menuitemradio", { name: "Uniform Y" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Single Track" }));
    await waitFor(() =>
      expect(spline.getState().preferences.handleVisibility).toBe(HandleVisibility.SingleTrack),
    );
  });
});

describe("the Viewport group", () => {
  it("fits to height in the spline view only, and has no settings gear", () => {
    renderToolbar(TrackRender.Key);
    expect(screen.getByTestId("fit-height").hasAttribute("disabled")).toBe(true);
    expect(screen.getByTestId("fit-width").hasAttribute("disabled")).toBe(false);
    expect(screen.queryByRole("button", { name: /editor settings/i })).toBeNull();
    cleanup();
    renderToolbar(TrackRender.Spline);
    expect(screen.getByTestId("fit-height").hasAttribute("disabled")).toBe(false);
  });

  it("offers both fits under Fit to Content in the zoom menu", async () => {
    renderToolbar(TrackRender.Spline);
    open("zoom");
    expect(await screen.findByRole("menuitem", { name: "Fit to Content" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Fit to Width" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Fit to Height" })).toBeTruthy();
  });
});

describe("each group's menu at the Menu density", () => {
  it("holds the view mode and a View Settings submenu", async () => {
    renderToolbar(TrackRender.Spline);
    open("view-menu");
    expect(await screen.findByRole("menuitemradio", { name: "Key View" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "View Settings" })).toBeTruthy();
  });

  it("holds the handles' pairing, both transitions, the transition type and the actions", async () => {
    renderToolbar(TrackRender.Key);
    open("handles-menu");
    expect(await screen.findByText("Default Handle Pairing")).toBeTruthy();
    for (const name of [
      "Default Incoming Transition",
      "Default Outgoing Transition",
      "Default Transition Type",
      "Actions",
    ]) {
      expect(screen.getByRole("menuitem", { name })).toBeTruthy();
    }
  });

  it("holds Show in Inspector and the violation settings", async () => {
    const store = renderToolbar(TrackRender.Key);
    open("violations-menu");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Show in Inspector" }));
    await waitFor(() => expect(store.getState().violationListOpen).toBe(true));
    open("violations-menu");
    expect(await screen.findByRole("menuitemradio", { name: "Always" })).toBeTruthy();
    expect(screen.getByRole("menuitemradio", { name: "High" })).toBeTruthy();
    expect(screen.getByRole("menuitemcheckbox", { name: "Torque Limit" })).toBeTruthy();
  });

  it("holds time display, zoom and both fits", async () => {
    renderToolbar(TrackRender.Key);
    open("viewport-menu");
    expect(await screen.findByRole("menuitem", { name: "Time Display" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /^Zoom/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Fit to Width" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Fit to Height" })).toBeTruthy();
  });
});
