import { describe, expect, test } from "vitest";
import { entityRowId, violationEntries } from "../../functions";
import { testTrackEvaluator } from "../../test-fixtures/track-evaluator";
import { buildTrackKey } from "../../utils/track-key";
import {
  INSTANCE_IDS,
  NAMESPACE_IDS,
  TRACK_IDS,
  createMinimalAnimationStore,
  createTestAnimationStore,
} from "../../test-fixtures/animation-store-factory";
import { ViolationType, type Violation } from "../../types";

/**
 * A host's violations of an entity as a whole (`hostEntityViolations`): a
 * robot's joint no track moves, say. They sit on the entity's row, which a
 * checked entity always has, and on the timeline's row, each drawn in the
 * row's own time.
 */

/** A robot's own violation, on the timeline's clock from 1000 to 1500 ms. */
const own = (namespace: string, subject = "shoulder_lift_joint"): Violation => ({
  id: `${namespace}:${subject}`,
  stampRange: { start: 1000, end: 1500 },
  type: ViolationType.Torque,
  namespace,
  subject,
  detail: { peak: 60, peakStamp: 1200, limit: 56 },
});

/**
 * Where a row draws violation `id`, in the row's time: from the first of its
 * band's stretches holding it to the last, as other violations' ends cut it.
 */
const drawn = (
  store: ReturnType<typeof createMinimalAnimationStore>,
  rowId: string,
  id: string,
) => {
  const held = store
    .getState()
    .derivedSnapshot?.rows[
      rowId
    ]?.computed.violationSet.segments.filter((segment) => segment.violations.includes(id));
  if (!held || held.length === 0) return undefined;
  return {
    start: Math.min(...held.map((segment) => segment.stampRange.start)),
    end: Math.max(...held.map((segment) => segment.stampRange.end)),
  };
};

describe("an entity the host checks as a whole", () => {
  test("keeps its row though it is the only entity", () => {
    const store = createMinimalAnimationStore({ trackEvaluator: testTrackEvaluator });
    const row = entityRowId("default");
    expect(store.getState().instancedTrackSources[row]).toBeUndefined();
    store.setState({ hostEntityViolations: { default: [] } });
    const sources = store.getState().instancedTrackSources;
    expect(sources[row]?.sourceType).toBe("entity");
    // Its tracks nest under it.
    const key = buildTrackKey("default", "main", TRACK_IDS.SCALE);
    expect(sources[key]?.parentId).toBe(row);
  });

  test("shows its own violations on its row and the timeline's, in each row's time, and on no track's", () => {
    const store = createMinimalAnimationStore({ trackEvaluator: testTrackEvaluator });
    // The entity's one instance plays from 250 ms at twice the speed, so its
    // row draws in that instance's time.
    const namespace = store.getState().namespaces.default;
    store.getState().setNamespaces({
      default: {
        ...namespace,
        animationInstances: {
          main: {
            ...namespace.animationInstances.main,
            settings: { active: true, offset: 250, timescale: 2 },
          },
        },
      },
    });
    const shoulder = own("default");
    store.setState({ hostEntityViolations: { default: [shoulder] } });
    const rows = store.getState().derivedSnapshot!.rows;
    const row = entityRowId("default");
    expect(rows[row]?.computed.violationSet.violations[shoulder.id]).toBe(shoulder);
    // 1000 ms of the timeline is (1000 - 250) × 2 of the instance.
    expect(drawn(store, row, shoulder.id)).toEqual({ start: 1500, end: 2500 });
    expect(rows.global?.computed.violationSet.violations[shoulder.id]).toBe(shoulder);
    const key = buildTrackKey("default", "main", TRACK_IDS.SCALE);
    expect(rows[key]?.computed.violationSet.violations[shoulder.id]).toBeUndefined();
  });

  test("lists its own violations under its row, by subject, on the timeline's clock", () => {
    const store = createMinimalAnimationStore({ trackEvaluator: testTrackEvaluator });
    const shoulder = own("default");
    store.setState({ hostEntityViolations: { default: [shoulder] } });
    const entry = violationEntries(store.getState()).find(
      (candidate) => candidate.violation === shoulder,
    );
    expect(entry).toBeDefined();
    expect(entry!.trackKey).toBeUndefined();
    expect(entry!.rowId).toBe(entityRowId("default"));
    expect(entry!.name).toBe("shoulder_lift_joint");
    expect(entry!.path.map((step) => step.name)).toEqual(["Default", "shoulder_lift_joint"]);
    expect(entry!.range).toEqual({ start: 1000, end: 1500 });
    // Hidden kinds stay out.
    expect(
      violationEntries(store.getState(), new Set([ViolationType.Torque])).some(
        (candidate) => candidate.violation === shoulder,
      ),
    ).toBe(false);
  });
});

describe("a row over several instances", () => {
  test("draws each violation at its own instance's time on the timeline's clock", () => {
    const store = createTestAnimationStore({ trackEvaluator: testTrackEvaluator });
    // Beta's shared instance plays from 250 ms at twice the speed; its other
    // instance plays as it is, so Beta's row draws on the timeline's clock.
    const key = buildTrackKey(NAMESPACE_IDS.BETA, INSTANCE_IDS.BETA_SHARED, TRACK_IDS.SCALE);
    const tracked: Violation = {
      id: "tracked",
      stampRange: { start: 100, end: 200 },
      type: ViolationType.Velocity,
      trackId: TRACK_IDS.SCALE,
      namespace: NAMESPACE_IDS.BETA,
      instanceId: INSTANCE_IDS.BETA_SHARED,
    };
    const shoulder = own(NAMESPACE_IDS.BETA);
    store.setState({
      hostViolations: { [key]: [tracked] },
      hostEntityViolations: { [NAMESPACE_IDS.BETA]: [shoulder] },
    });
    const row = entityRowId(NAMESPACE_IDS.BETA);
    // 100–200 ms of the instance is 300–350 ms of the timeline.
    expect(drawn(store, row, "tracked")).toEqual({ start: 300, end: 350 });
    expect(drawn(store, row, shoulder.id)).toEqual({ start: 1000, end: 1500 });
    // The instance's own row draws in its time, as its track's does.
    expect(
      drawn(store, `instance:${NAMESPACE_IDS.BETA}/${INSTANCE_IDS.BETA_SHARED}`, "tracked"),
    ).toEqual({ start: 100, end: 200 });
    expect(drawn(store, key, "tracked")).toEqual({ start: 100, end: 200 });
  });
});

describe("an entity's violation that names a control group", () => {
  const SHARED = "alpha-shared-instance";
  const rowOf = (segment: string) => `${NAMESPACE_IDS.ALPHA}/${SHARED}/${segment}`;
  type Store = ReturnType<typeof createTestAnimationStore>;
  /** Sets `pose`'s two children to hold the controls of these tracks. */
  const regroup = async (store: Store, a: string[], b: string[]) => {
    const animatableOf = (trackId: string) => store.getState().tracks[trackId]!.animatableId;
    store.setState({
      controlGroups: {
        [NAMESPACE_IDS.ALPHA]: [
          {
            id: "pose",
            label: "Pose",
            children: [
              { id: "pose:a", label: "A", animatableIds: a.map(animatableOf) },
              { id: "pose:b", label: "B", animatableIds: b.map(animatableOf) },
            ],
          },
        ],
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const grouped = async () => {
    const store = createTestAnimationStore({ trackEvaluator: testTrackEvaluator });
    await regroup(store, [TRACK_IDS.SCALE], [TRACK_IDS.OPACITY]);
    return store;
  };
  const reachOn = (group: string, instanceId = SHARED): Violation => ({
    ...own(NAMESPACE_IDS.ALPHA, `${group} not reached`),
    type: ViolationType.Reach,
    group: { id: group, instanceId },
  });
  const shown = (store: Awaited<ReturnType<typeof grouped>>, rowId: string, id: string) =>
    store.getState().derivedSnapshot?.rows[rowId]?.computed.violationSet.violations[id] !==
    undefined;

  test("sits on that group's row and every row holding it, and on no sibling's or track's", async () => {
    const store = await grouped();
    const reach: Violation = {
      ...own(NAMESPACE_IDS.ALPHA, "Pose A not reached"),
      type: ViolationType.Reach,
      group: { id: "pose:a", instanceId: SHARED },
    };
    store.setState({ hostEntityViolations: { [NAMESPACE_IDS.ALPHA]: [reach] } });
    for (const rowId of [
      rowOf("host:pose:a"),
      rowOf("host:pose"),
      `instance:${NAMESPACE_IDS.ALPHA}/${SHARED}`,
      entityRowId(NAMESPACE_IDS.ALPHA),
      "global",
    ])
      expect(shown(store, rowId, reach.id), rowId).toBe(true);
    for (const rowId of [
      rowOf("host:pose:b"),
      rowOf(TRACK_IDS.SCALE),
      `instance:${NAMESPACE_IDS.ALPHA}/alpha-exclusive-instance`,
    ])
      expect(shown(store, rowId, reach.id), rowId).toBe(false);
  });

  test("sits only on the entity's row and the timeline's when the group has no row in its instance", async () => {
    const store = await grouped();
    const reach: Violation = {
      ...own(NAMESPACE_IDS.ALPHA, "Pose A not reached"),
      type: ViolationType.Reach,
      group: { id: "pose:a", instanceId: "alpha-exclusive-instance" },
    };
    store.setState({ hostEntityViolations: { [NAMESPACE_IDS.ALPHA]: [reach] } });
    expect(shown(store, entityRowId(NAMESPACE_IDS.ALPHA), reach.id)).toBe(true);
    expect(shown(store, "global", reach.id)).toBe(true);
    expect(shown(store, rowOf("host:pose:a"), reach.id)).toBe(false);
    expect(shown(store, rowOf("host:pose"), reach.id)).toBe(false);
  });

  test("sits on the closest enclosing group drawn in its instance when its own group draws no row", async () => {
    const store = createTestAnimationStore({ trackEvaluator: testTrackEvaluator });
    await regroup(store, [], [TRACK_IDS.SCALE, TRACK_IDS.OPACITY]);
    expect(store.getState().instancedTrackSources[rowOf("host:pose:a")]).toBeUndefined();
    const reach = reachOn("pose:a");
    store.setState({ hostEntityViolations: { [NAMESPACE_IDS.ALPHA]: [reach] } });
    expect(shown(store, rowOf("host:pose"), reach.id)).toBe(true);
    expect(shown(store, `instance:${NAMESPACE_IDS.ALPHA}/${SHARED}`, reach.id)).toBe(true);
    // The sibling holds none of the group's controls.
    expect(shown(store, rowOf("host:pose:b"), reach.id)).toBe(false);
  });

  test("leaves the rows above a group that moves out from under them, though they draw the same tracks", async () => {
    const store = await grouped();
    const reach = reachOn("pose:a");
    store.setState({ hostEntityViolations: { [NAMESPACE_IDS.ALPHA]: [reach] } });
    expect(shown(store, rowOf("host:pose"), reach.id)).toBe(true);
    const poseSource = store.getState().instancedTrackSources[rowOf("host:pose")];
    // `pose:a` moves, emptied, under a group of no tracks: `pose` keeps both
    // tracks through its other child, and holds the group no longer.
    const animatableOf = (trackId: string) => store.getState().tracks[trackId]!.animatableId;
    store.setState({
      controlGroups: {
        [NAMESPACE_IDS.ALPHA]: [
          {
            id: "pose",
            label: "Pose",
            children: [
              {
                id: "pose:b",
                label: "B",
                animatableIds: [TRACK_IDS.SCALE, TRACK_IDS.OPACITY].map(animatableOf),
              },
            ],
          },
          { id: "spare", label: "Spare", children: [{ id: "pose:a", label: "A" }] },
        ],
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.getState().instancedTrackSources[rowOf("host:pose")]).toBe(poseSource);
    expect(shown(store, rowOf("host:pose"), reach.id)).toBe(false);
    expect(shown(store, `instance:${NAMESPACE_IDS.ALPHA}/${SHARED}`, reach.id)).toBe(false);
    expect(shown(store, entityRowId(NAMESPACE_IDS.ALPHA), reach.id)).toBe(true);
  });

  test("moves with the group's rows when only the groups change, though the rows above them do not", async () => {
    const store = await grouped();
    const reach = reachOn("pose:a");
    store.setState({ hostEntityViolations: { [NAMESPACE_IDS.ALPHA]: [reach] } });
    const instanceRow = `instance:${NAMESPACE_IDS.ALPHA}/${SHARED}`;
    expect(shown(store, rowOf("host:pose:a"), reach.id)).toBe(true);
    // Scale moves to the sibling: `pose:a` draws no row, and its parent holds
    // it through the sibling's row instead, as the climb finds it.
    await regroup(store, [], [TRACK_IDS.SCALE, TRACK_IDS.OPACITY]);
    expect(shown(store, rowOf("host:pose:b"), reach.id)).toBe(false);
    expect(shown(store, rowOf("host:pose"), reach.id)).toBe(true);
    // A group naming the sibling, whose rows the regrouping keeps, moves on.
    const sibling = reachOn("pose:b");
    store.setState({ hostEntityViolations: { [NAMESPACE_IDS.ALPHA]: [sibling] } });
    await regroup(store, [TRACK_IDS.SCALE, TRACK_IDS.OPACITY], []);
    expect(shown(store, rowOf("host:pose:a"), sibling.id)).toBe(false);
    expect(shown(store, rowOf("host:pose"), sibling.id)).toBe(true);
    expect(shown(store, instanceRow, sibling.id)).toBe(true);
    // And back: the rows above the group's new row show it, as a fresh build does.
    await regroup(store, [TRACK_IDS.SCALE], [TRACK_IDS.OPACITY]);
    expect(shown(store, rowOf("host:pose:b"), sibling.id)).toBe(true);
    expect(shown(store, rowOf("host:pose"), sibling.id)).toBe(true);
    expect(shown(store, instanceRow, sibling.id)).toBe(true);
  });
});
