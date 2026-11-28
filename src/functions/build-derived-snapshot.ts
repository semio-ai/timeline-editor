import { AnimatableValue, RawValue } from "@semio/data";
import {
  Animation,
  DerivedSnapshot,
  DerivedTrackSnapshot,
  DragState,
  Namespace,
  SelectionState,
  SourceRow,
  Track,
  TrackKey,
  Violation,
  RenderSampleCache,
} from "../types";
import { buildTrackKey } from "../utils/track-key";
import type { ProjectedTrackView, SelectionCleanup, TrackDiffOp } from "../types/util/diff";
import type { SimpleTrack } from "../types/data/simple-track";
import { computeInstanceTrackViolations } from "./compute-track-violations";
import { computeRowData } from "./compute-row-data";
import { resolveDraggedTrackIds } from "./resolve-dragged-track-ids";
import { resolveAnimationDuration } from "./compute-animation-extent";
import { trackCurve, type TrackCurve, type TrackEvaluator } from "./track-curve";
import { withStableIds } from "./stable-violation-ids";

/**
 * Each track's last checked violations, by track key, with what they were
 * checked from. A track whose curve, duration, timescale and animatable are
 * unchanged reuses them, so a rebuild that changes none of those (a selection,
 * a view) checks nothing again; one that changes any checks again and keeps
 * the ids of the violations it continues (`withStableIds`). The derived
 * orchestrator keeps one for its store.
 */
export type ViolationCache = Map<
  TrackKey,
  {
    curve: TrackCurve;
    duration: number;
    timescale: number | undefined;
    animatable: AnimatableValue;
    violations: Violation[];
  }
>;

export interface BuildDerivedSnapshotInputs {
  tracks: Record<string, Track<RawValue>>;
  namespaces: Record<string, Namespace>;
  animations: Record<string, Animation>;
  animatables: Record<string, AnimatableValue>;
  instancedTrackSources: Record<string, SourceRow>;
  dragState: DragState | undefined;
  selectionState: SelectionState;
  /** Evaluates each track's curve; without it no track has one. */
  trackEvaluator?: TrackEvaluator;
  /** The host's violations of the tracks it checks (`AnimationData.hostViolations`). */
  hostViolations?: Partial<Record<TrackKey, Violation[]>>;
  /** The host's violations of entities as a whole (`AnimationData.hostEntityViolations`). */
  hostEntityViolations?: Partial<Record<string, Violation[]>>;
  /** The violations of the last build, reused and updated by this one. */
  violationCache?: ViolationCache;
  version?: number;
}

/** A curve that has no value anywhere: a track nothing could compile. */
const noCurve = () => undefined;

export function buildDerivedSnapshot(inputs: BuildDerivedSnapshotInputs): DerivedSnapshot {
  const { namespaces, animations, tracks, animatables } = inputs;

  const derivedTracks: Record<TrackKey, DerivedTrackSnapshot> = {};
  // The tracks this build checked, so the cache forgets the others.
  const checkedKeys = new Set<TrackKey>();
  const canonicalViolationsByTrackKey: Record<TrackKey, Violation[]> = {};
  const trackContextByKey = new Map<
    TrackKey,
    {
      track: Track<RawValue>;
      animation: Animation;
      namespaceId: string;
      instance: Namespace["animationInstances"][string];
      animatable: AnimatableValue;
    }
  >();
  const shouldPreview = Boolean(inputs.selectionState.instanceId === inputs.dragState?.instanceId);
  const draggedTrackIds = shouldPreview
    ? resolveDraggedTrackIds(inputs.dragState, inputs.selectionState)
    : undefined;
  const dragPreviewCache =
    shouldPreview && inputs.dragState
      ? {
          trackViews: new Map<TrackKey, ProjectedTrackView>(),
          viewsByTrackId: new Map<string, ProjectedTrackView>(),
          pendingDiffsByTrackId: new Map<string, TrackDiffOp[]>(),
          selectionCleanups: [] as SelectionCleanup[],
          draggedTrackIds: draggedTrackIds ?? new Set<string>(),
        }
      : undefined;
  const renderSampleCache: RenderSampleCache = { samples: {}, trackIndex: {} };

  Object.values(namespaces).forEach((namespace) => {
    Object.values(namespace.animationInstances).forEach((instance) => {
      const animation = animations[instance.animationId];
      if (!animation) return;

      animation.tracks.forEach((trackId) => {
        const track = tracks[trackId];
        if (!track) return;

        const animatable = animatables[track.animatableId];
        if (!animatable) return;

        const trackKey = buildTrackKey(namespace.id, instance.id, trackId);
        const compiledCurve = trackCurve(track as unknown as SimpleTrack, inputs.trackEvaluator);
        const canonicalCurve = compiledCurve ?? noCurve;
        const animDuration = resolveAnimationDuration(animation, inputs.tracks);
        const canonicalDerivative = compiledCurve?.velocity ?? noCurve;
        // A track the host checks shows the host's violations; an
        // uncompiled curve has no values to check; a track checked from the
        // same curve, duration, timescale and animatable keeps its last check.
        const cached = inputs.violationCache?.get(trackKey);
        checkedKeys.add(trackKey);
        let canonicalViolations: Violation[];
        const hosted = inputs.hostViolations?.[trackKey];
        if (hosted) {
          canonicalViolations = hosted;
        } else if (!compiledCurve) {
          canonicalViolations = [];
        } else if (
          cached &&
          cached.curve === compiledCurve &&
          cached.duration === animDuration &&
          cached.timescale === instance.settings.timescale &&
          cached.animatable === animatable
        ) {
          canonicalViolations = cached.violations;
        } else {
          canonicalViolations = withStableIds(
            cached?.violations,
            computeInstanceTrackViolations(
              compiledCurve,
              animDuration,
              instance.settings.timescale,
              trackId,
              namespace.id,
              instance.id,
              animatable,
            ),
          );
          inputs.violationCache?.set(trackKey, {
            curve: compiledCurve,
            duration: animDuration,
            timescale: instance.settings.timescale,
            animatable,
            violations: canonicalViolations,
          });
        }

        derivedTracks[trackKey] = {
          canonical: {
            curve: canonicalCurve,
            derivative: canonicalDerivative,
            violations: canonicalViolations,
          },
          metadata: {
            trackId,
            namespaceId: namespace.id,
            instanceId: instance.id,
            animatableId: track.animatableId,
            duration: animDuration,
            timescale: instance.settings.timescale,
            offset: instance.settings.offset,
            muted: track.settings?.muted,
          },
        };

        canonicalViolationsByTrackKey[trackKey] = canonicalViolations;
        trackContextByKey.set(trackKey, {
          track,
          animation,
          namespaceId: namespace.id,
          instance,
          animatable,
        });
      });
    });
  });

  const derivedRows: DerivedSnapshot["rows"] = {};
  Object.values(inputs.instancedTrackSources).forEach((sourceRow) => {
    const computed = computeRowData(
      sourceRow,
      inputs.tracks,
      canonicalViolationsByTrackKey,
      inputs.animatables,
      inputs.dragState,
      inputs.selectionState,
      {
        animations: inputs.animations,
        namespaces: inputs.namespaces,
        trackEvaluator: inputs.trackEvaluator,
        hostViolations: inputs.hostViolations,
        hostEntityViolations: inputs.hostEntityViolations,
      },
      dragPreviewCache,
      renderSampleCache,
    );

    const trackKeys = sourceRow.data.map((data) =>
      buildTrackKey(data.namespaceId, data.instanceId, data.trackId),
    );

    derivedRows[sourceRow.id] = {
      id: sourceRow.id,
      trackKeys,
      computed,
    };
  });

  if (dragPreviewCache) {
    dragPreviewCache.trackViews.forEach((view, trackKey) => {
      const target = derivedTracks[trackKey];
      const context = trackContextByKey.get(trackKey);
      if (!target || !context) {
        return;
      }
      const previewTrack: Track<RawValue> = { ...context.track, points: view.points };
      const previewCurve = trackCurve(
        previewTrack as unknown as SimpleTrack,
        inputs.trackEvaluator,
      );
      // A preview's violation keeps the id of the stored track's it continues.
      const previewViolations =
        inputs.hostViolations?.[trackKey] ??
        (!previewCurve
          ? []
          : withStableIds(
              canonicalViolationsByTrackKey[trackKey],
              computeInstanceTrackViolations(
                previewCurve,
                resolveAnimationDuration(context.animation, inputs.tracks),
                context.instance.settings.timescale,
                view.trackId,
                context.namespaceId,
                context.instance.id,
                context.animatable,
              ),
            ));
      target.preview = {
        track: previewTrack,
        curve: previewCurve ?? noCurve,
        violations: previewViolations,
      };
    });
  }

  const pendingDiffs =
    dragPreviewCache && dragPreviewCache.pendingDiffsByTrackId.size > 0
      ? Array.from(dragPreviewCache.pendingDiffsByTrackId.values()).flat()
      : inputs.dragState?.pendingDiffs;
  const pendingSelectionCleanups =
    dragPreviewCache && dragPreviewCache.selectionCleanups.length > 0
      ? dragPreviewCache.selectionCleanups
      : inputs.dragState?.pendingSelectionCleanups;
  const dragContext =
    inputs.dragState && (pendingDiffs || pendingSelectionCleanups)
      ? {
          ...inputs.dragState,
          pendingDiffs,
          pendingSelectionCleanups,
        }
      : inputs.dragState;

  return {
    version: inputs.version,
    dragContext,
    tracks: derivedTracks,
    rows: derivedRows,
    renderSampleCache:
      Object.keys(renderSampleCache.samples).length > 0 ? renderSampleCache : undefined,
  };
}
