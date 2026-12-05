import { describe, expect, it } from "vitest";
import {
  createTestAnimationStore,
  TRACK_IDS,
  NAMESPACE_IDS,
  INSTANCE_IDS,
} from "../../test-fixtures/animation-store-factory";
import type { DerivedSnapshot, TrackKey } from "../../types";

// A host deriving data from tracks follows `tracks` and relies on a drag
// changing it once, on release: the preview must stay in `dragState`.
describe("a keyframe drag changes tracks only when committed", () => {
  const trackId = TRACK_IDS.OPACITY;
  const anchorId = "o2";
  const rowId: TrackKey = `${NAMESPACE_IDS.ALPHA}/${INSTANCE_IDS.ALPHA_SHARED}/${trackId}`;

  const startDragging = () => {
    const store = createTestAnimationStore({ includeNamespaceB: false });
    const points = store.getState().tracks[trackId].points;
    const anchorIndex = points.findIndex((p) => p.id === anchorId);
    const anchor = points[anchorIndex];
    const next = points[anchorIndex + 1];
    const derived: DerivedSnapshot = {
      tracks: {},
      rows: {
        [rowId]: {
          id: rowId,
          trackKeys: [rowId],
          computed: {
            verticalBounds: { min: -1, max: 2 },
            violationSet: { id: rowId, violations: {}, segments: [] },
            virtualFrames: [
              {
                id: anchorId,
                stamp: anchor.stamp,
                points: [
                  { id: anchorId, trackId, stamp: anchor.stamp, selectable: true, editable: true },
                ],
              },
            ],
          },
        },
      },
    } as unknown as DerivedSnapshot;
    store.setState({
      derivedSnapshot: derived,
      selectionState: {
        instanceId: INSTANCE_IDS.ALPHA_SHARED,
        reference: { rowId, markerId: anchorId },
        keypoints: new Map([[trackId, new Set([anchorId])]]),
      },
    });
    const before = store.getState().tracks;
    store.getState().startDrag({ axis: "horizontal", markerId: anchorId, rowId });
    store.getState().updateDrag({
      normalizedStamp: { current: (anchor.stamp + next.stamp) / 2 },
      modifiers: { alt: false, shift: false, meta: false },
    });
    return { store, before };
  };

  it("keeps tracks while the drag previews, and changes them on commit", () => {
    const { store, before } = startDragging();
    expect(store.getState().dragState).toBeDefined();
    expect(store.getState().tracks).toBe(before);

    store.getState().commitDrag();

    const after = store.getState().tracks;
    expect(after).not.toBe(before);
    expect(after[trackId]).not.toBe(before[trackId]);
    const others = Object.keys(before).filter((id) => id !== trackId);
    expect(others.length).toBeGreaterThan(0);
    others.forEach((id) => expect(after[id]).toBe(before[id]));
  });

  it("keeps tracks when the drag is cancelled", () => {
    const { store, before } = startDragging();
    store.getState().cancelDrag();
    expect(store.getState().tracks).toBe(before);
  });
});
