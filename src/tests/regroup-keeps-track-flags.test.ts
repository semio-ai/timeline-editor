import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  INSTANCE_IDS,
  NAMESPACE_IDS,
  TRACK_IDS,
  createTestAnimationStore,
} from "../test-fixtures/animation-store-factory";
import type { AnimationStore } from "../store";
import { collectSourceTracks } from "../functions";
import type { Source, SourceGroup } from "../types";
import { flushMicrotasks } from "./utils/flush-microtasks";

const rowOf = (trackId: string) => `${NAMESPACE_IDS.ALPHA}/${INSTANCE_IDS.ALPHA_SHARED}/${trackId}`;
const scale = rowOf(TRACK_IDS.SCALE);
const opacity = rowOf(TRACK_IDS.OPACITY);

const findTrack = (store: AnimationStore, id: string) =>
  collectSourceTracks(store.getState().globalSourceTree).find((track) => track.id === id);

/** The id of the group directly holding a source, or undefined at the top. */
function parentOf(sources: Source[], id: string, parent?: string): string | undefined {
  for (const source of sources) {
    if (source.id === id) return parent;
    if ("children" in source) {
      const found = parentOf((source as SourceGroup).children, id, source.id);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

describe("a track's flags when the host regroups its controls", () => {
  let store: AnimationStore;
  let cleanup: (() => void) | undefined;

  beforeEach(async () => {
    store = createTestAnimationStore({ activeInstance: INSTANCE_IDS.ALPHA_SHARED });
    cleanup = store.getState().initAnimationSubscriptions();
    await flushMicrotasks();
    store.getState().setSourcesReadonly([scale], true);
    store.getState().setTracksLocked([opacity], true);
    store.getState().setTracksMuted([opacity], true);
    store.getState().setTracksVisible([opacity], false);
    await flushMicrotasks();
  });

  afterEach(() => cleanup?.());

  const regroup = async (groups: { id: string; animatableIds: string[] }[]) => {
    store.setState({
      controlGroups: {
        [NAMESPACE_IDS.ALPHA]: groups.map((group) => ({ ...group, label: group.id })),
      },
    });
    await flushMicrotasks();
  };
  const animatableOf = (trackId: string) => store.getState().tracks[trackId]!.animatableId;
  const expectFlagsKept = () => {
    expect(findTrack(store, scale)?.readonly).toBe(true);
    expect(findTrack(store, opacity)).toMatchObject({ locked: true, muted: true, visible: false });
  };

  it("keeps them when host groups arrive after the tracks, and when a control moves between groups", async () => {
    const parentBefore = parentOf(store.getState().globalSourceTree, opacity);
    await regroup([
      { id: "a", animatableIds: [animatableOf(TRACK_IDS.SCALE), animatableOf(TRACK_IDS.OPACITY)] },
    ]);
    const parentInA = parentOf(store.getState().globalSourceTree, opacity);
    expect(parentInA).not.toBe(parentBefore);
    expectFlagsKept();

    await regroup([
      { id: "a", animatableIds: [animatableOf(TRACK_IDS.SCALE)] },
      { id: "b", animatableIds: [animatableOf(TRACK_IDS.OPACITY)] },
    ]);
    expect(parentOf(store.getState().globalSourceTree, opacity)).not.toBe(parentInA);
    expectFlagsKept();
  });
});
