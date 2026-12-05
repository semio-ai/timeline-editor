// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { AnimationContext } from "../../context";
import { TimelineControl } from "../../components/timeline-control";
import { buildFilteredSourceRowId } from "../../functions/view-filtered-source-row";
import { collectSourceTracks } from "../../functions";
import { flushMicrotasks } from "../utils/flush-microtasks";
import { createCorpusStore } from "./parity/edit-corpus";

const { marker } = vi.hoisted(() => ({
  marker: { rowId: undefined as string | undefined, trackIds: [] as readonly string[] },
}));
vi.mock("../../components/key-strip", () => ({ KeyStrip: () => null }));
vi.mock("../../components/controls/violation-marker", () => ({
  ViolationMarker: (props: { sourceRowId: string; trackIds: readonly string[] }) => {
    marker.rowId = props.sourceRowId;
    marker.trackIds = props.trackIds;
    return null;
  },
}));
afterEach(cleanup);

it("marks the violations of the tracks the picker includes, from the row its strip keys", () => {
  const store = createCorpusStore();
  const viewId = Object.keys(store.getState().editorViews)[0];
  render(
    createElement(
      AnimationContext.Provider,
      { value: store },
      createElement(TimelineControl, { viewId }),
    ),
  );
  const state = store.getState();
  // The view's own copy of the timeline's row, as the picker filters it.
  const row =
    state.instancedTrackSources[buildFilteredSourceRowId(viewId, "global")] ??
    state.instancedTrackSources.global;
  expect(marker.rowId).toBe(row.id);
  expect([...marker.trackIds].sort()).toEqual(
    [...new Set(row.data.map((datum) => datum.trackId))].sort(),
  );
  expect(marker.trackIds.length).toBeGreaterThan(0);
});

it("marks nothing when the picker includes no track, rather than every excluded one", async () => {
  const store = createCorpusStore();
  const viewId = Object.keys(store.getState().editorViews)[0];
  const hidden = Object.fromEntries(
    collectSourceTracks(store.getState().globalSourceTree).map((track) => [
      track.id,
      { hidden: true },
    ]),
  );
  store.getState().updateViewTrackVisibility(viewId, hidden);
  await act(flushMicrotasks);
  render(
    createElement(
      AnimationContext.Provider,
      { value: store },
      createElement(TimelineControl, { viewId }),
    ),
  );
  const twin = store.getState().instancedTrackSources[buildFilteredSourceRowId(viewId, "global")];
  expect(twin?.data).toEqual([]);
  expect(marker.rowId).toBe(twin?.id);
  expect(marker.trackIds).toEqual([]);
});
