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
