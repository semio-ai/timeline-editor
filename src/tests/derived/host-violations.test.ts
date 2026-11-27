import { describe, expect, test } from "vitest";
import { buildDerivedSnapshot } from "../../functions";
import { testTrackEvaluator } from "../../test-fixtures/track-evaluator";
import { buildTrackKey } from "../../utils/track-key";
import {
  ANIMATABLE_IDS,
  INSTANCE_IDS,
  NAMESPACE_IDS,
  TRACK_IDS,
  createTestAnimationStore,
} from "../../test-fixtures/animation-store-factory";
import { ViolationType, type Violation } from "../../types";

/**
 * A track the host checks (its key in `hostViolations`) shows the host's
 * violations and none of the editor's own; every other track keeps the
 * editor's checks.
 */
describe("host violations", () => {
  const state = createTestAnimationStore({ trackEvaluator: testTrackEvaluator }).getState();
  const animatable = state.animatables[ANIMATABLE_IDS.SCALE];
  // A velocity limit the scale track breaks everywhere it moves.
  const animatables = {
    ...state.animatables,
    [ANIMATABLE_IDS.SCALE]: {
      ...animatable,
      constraints: { ...animatable.constraints, velocity: 1e-9 },
    },
  } as typeof state.animatables;
  const alphaKey = buildTrackKey(NAMESPACE_IDS.ALPHA, INSTANCE_IDS.ALPHA_SHARED, TRACK_IDS.SCALE);
  const betaKey = buildTrackKey(NAMESPACE_IDS.BETA, INSTANCE_IDS.BETA_SHARED, TRACK_IDS.SCALE);
  const snapshotWith = (hostViolations?: Partial<Record<string, Violation[]>>) =>
    buildDerivedSnapshot({
      tracks: state.tracks,
      namespaces: state.namespaces,
      animations: state.animations,
      animatables,
      instancedTrackSources: state.instancedTrackSources,
      dragState: undefined,
      selectionState: state.selectionState,
      trackEvaluator: testTrackEvaluator,
      hostViolations,
      version: 1,
    });
  const kinds = (violations: Violation[] | undefined) => (violations ?? []).map((v) => v.type);

  test("the editor checks a track the host does not", () => {
    const snapshot = snapshotWith();
    expect(kinds(snapshot.tracks[alphaKey]?.canonical.violations)).toContain(
      ViolationType.Velocity,
    );
  });

  test("a track the host checks shows the host's violations only, and the others keep the editor's", () => {
    const host: Violation = {
      id: "host-1",
      stampRange: { start: 100, end: 200 },
      type: ViolationType.Acceleration,
      trackId: TRACK_IDS.SCALE,
      namespace: NAMESPACE_IDS.ALPHA,
      instanceId: INSTANCE_IDS.ALPHA_SHARED,
      detail: { peak: 12, peakStamp: 150, limit: 10 },
    };
    const snapshot = snapshotWith({ [alphaKey]: [host] });
    expect(snapshot.tracks[alphaKey]?.canonical.violations).toEqual([host]);
    expect(kinds(snapshot.tracks[betaKey]?.canonical.violations)).toContain(ViolationType.Velocity);
    const rows = Object.values(snapshot.rows).filter((row) => row.trackKeys.includes(alphaKey));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.computed.violationSet.violations["host-1"]).toEqual(host);
      // A row may hold other instances of the track, which the editor checks.
      const alphas = Object.values(row.computed.violationSet.violations).filter(
        (violation) =>
          violation.instanceId === INSTANCE_IDS.ALPHA_SHARED &&
          violation.trackId === TRACK_IDS.SCALE,
      );
      expect(alphas).toEqual([host]);
    }
  });

  test("a track the host checks with no violation shows none", () => {
    const snapshot = snapshotWith({ [alphaKey]: [] });
    expect(snapshot.tracks[alphaKey]?.canonical.violations).toEqual([]);
  });
});
