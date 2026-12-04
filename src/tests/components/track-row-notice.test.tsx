// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TrackControl } from "../../components/track-control";
import { RowNoticeContext } from "../../components/controls/label-with-notice";
import type { SourceRow } from "../../types";

/**
 * A track row's name and its status marker carrying what the host states,
 * in the timeline's rows as in a controls list: everything else the row reads
 * is stubbed.
 */

const { state } = vi.hoisted(() => ({
  state: {
    preferences: { controlStripMode: "keys" },
    animatables: {},
    emphasisRowId: null,
    selectionState: { reference: null },
    focusSelectionInstance: () => {},
    setEmphasis: () => {},
    selectTrack: () => {},
    toggleTrackInSelection: () => {},
    rangeSelectTracks: () => {},
    updateKeypoints: () => {},
    updateSource: () => {},
    editSource: () => false,
    canEditSource: () => false,
  },
}));
vi.mock("../../hooks", () => ({
  useAnimationStore: (selector: (value: unknown) => unknown) => selector(state),
  useColors: () => "#ff0000",
  useControlMenu: () => ({ menuContent: null, setMenuOpen: () => {}, keyState: "none" }),
  useEditableLabel: (value: string) => ({ value }),
  useLocalGlobalTransformLookup: () => () => undefined,
  useNames: () => "Lamp",
  useRowBackground: () => "transparent",
  useRowEditState: () => ({ isActiveDriverForOwningEntity: true, isFocusedEntity: true }),
  useRowEmphasis: () => false,
}));
vi.mock("../../hooks/use-track-value-reader", () => ({
  useTrackValueReader: () => () => undefined,
}));
vi.mock("../../hooks/use-player", async () => {
  const { usePlayerStore } = await import("../../player/player-store");
  return { usePlayer: usePlayerStore };
});
vi.mock("../../components/key-strip", () => ({ KeyStrip: () => null }));
vi.mock("../../components/animatable-editor", () => ({ AnimatableEditor: () => null }));
afterEach(cleanup);

const lampRow = {
  id: "e@target/i/t-lamp",
  data: [
    {
      namespaceId: "e@target",
      instanceId: "i",
      animationId: "a",
      trackId: "t-lamp",
      animatableId: "anim-lamp",
      type: "boolean",
      editable: true,
      selectable: true,
      layerBand: "foreground-selected",
    },
  ],
} as unknown as SourceRow;

it("carries what the host states about a track in the row's one status marker", () => {
  render(
    <RowNoticeContext.Provider
      value={(namespaceId, animatableId) =>
        namespaceId === "e@target" && animatableId === "anim-lamp"
          ? [
              { severity: "warning", text: "Quori 7 does not declare this input." },
              { severity: "note", text: "Ignored: arming inputs cannot be animated." },
            ]
          : undefined
      }
    >
      <TrackControl sourceRow={lampRow} />
    </RowNoticeContext.Provider>,
  );
  // One marker, its glyph the weightiest entry's; no statement drawn as text beside it.
  expect(screen.getAllByTestId("violation-marker")).toHaveLength(1);
  expect(screen.getByTestId("violation-marker").getAttribute("aria-label")).toBe(
    "1 warning; 1 note",
  );
  expect(screen.getByTestId("row-status").textContent).toBe("");
  expect(screen.getByDisplayValue("Lamp")).toBeDefined();
});

it("shows no marker when the host states nothing and no limit is broken", () => {
  render(<TrackControl sourceRow={lampRow} />);
  expect(screen.queryByTestId("violation-marker")).toBeNull();
});
