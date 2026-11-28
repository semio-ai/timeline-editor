// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Toolbar } from "../../components/toolbar";

// The editor's own sections read the store; this checks only where the host's
// items go.
vi.mock("../../components/toolbar/view-toolbar-section", () => ({
  ViewToolbarSection: () => <div data-testid="view-section" />,
}));
vi.mock("../../components/toolbar/key-toolbar-section", () => ({
  KeyToolbarSection: () => <div data-testid="key-section" />,
}));
vi.mock("../../components/toolbar/viewport-toolbar-section", () => ({
  ViewportToolbarSection: () => <div data-testid="viewport-section" />,
}));
vi.mock("../../components/toolbar/violations-toolbar-section", () => ({
  ViolationsToolbarSection: () => <div data-testid="violations-section" />,
}));

afterEach(cleanup);

const props = {
  viewId: "v",
  viewIds: ["v"],
  onSelectView: () => {},
  onCreateView: () => {},
  onCopyView: () => {},
  onRemoveView: () => {},
};

it("puts the host's items after the editor's own sections", () => {
  render(<Toolbar {...props} hostItems={<button type="button">Pass mode</button>} />);
  const slot = screen.getByTestId("toolbar-host-items");
  expect(slot.textContent).toBe("Pass mode");
  const viewport = screen.getByTestId("viewport-section");
  expect(viewport.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("adds nothing when the host gives no items", () => {
  render(<Toolbar {...props} />);
  expect(screen.queryByTestId("toolbar-host-items")).toBeNull();
});
