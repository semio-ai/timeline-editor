import type { ReactNode } from "react";
import { useCallback, useMemo } from "react";
import { clsx } from "clsx";
import { SelectTree, Size, TreeOption, Variant } from "@semio/ui";
import { useShallow } from "zustand/react/shallow";
import { uniq } from "lodash";
import { useAnimationStore, useColors, useKeyControlState, useNameLookup } from "../hooks";
import { computeTreeOptionsFromSources } from "../functions/compute-tree-options-from-sources";
import { computeVisibleSourceTracks } from "../functions/compute-visible-source-tracks";
import { getInstanceSources } from "../functions/source-tree-utils";
import { buildFilteredSourceRowId } from "../functions/view-filtered-source-row";
import { AnimationActions, AnimationData } from "../store-types";
import type { SimpleKeypoint } from "../types/data/simple-track";
import type { SourceRow } from "../types";
import { buildTrackKey } from "../utils/track-key";
import { useTrackValueReader } from "../hooks/use-track-value-reader";
import { usePlayer } from "../hooks/use-player";
import { KeyStrip } from "./key-strip";
import { DataIcon } from "./data-icon";
import { ViolationMarker } from "./controls/violation-marker";
import { useRowStatusItems } from "./controls/label-with-notice";

export function TimelineControl({ viewId }: { viewId: string }): ReactNode {
  const { source, namespaces, animations, globalSourceTree, viewData } = useAnimationStore(
    useShallow((state: AnimationData) => ({
      source:
        state.instancedTrackSources[buildFilteredSourceRowId(viewId, "global")] ??
        state.instancedTrackSources.global,
      namespaces: state.namespaces,
      animations: state.animations,
      globalSourceTree: state.globalSourceTree,
      viewData: state.editorViews[viewId],
    })),
  );

  const readTrackValue = useTrackValueReader();

  const fallbackSource = useMemo<SourceRow>(
    () => source ?? { id: "global-fallback", data: [] },
    [source],
  );

  // Aggregate non-editable state across every leaf in the global source —
  // when *every* track is readonly or user-locked, the global hex (which
  // would add/remove keys across all tracks) becomes a no-op and should
  // be visually disabled. Navigation (prev/next) stays available.
  const allNonEditable = useMemo(
    () =>
      fallbackSource.data.length > 0 &&
      fallbackSource.data.every((entry) => entry.editable === false),
    [fallbackSource],
  );

  const includedTrackIds = useMemo(
    () => uniq(fallbackSource.data.map((s) => s.trackId)),
    [fallbackSource],
  );
  const color = useColors(includedTrackIds);
  const statusItems = useRowStatusItems(fallbackSource);

  const nameLookup = useNameLookup();

  const { updateKeypoints, removeKeypoints, updateViewTrackVisibility } = useAnimationStore(
    useShallow((state: AnimationActions & AnimationData) => ({
      updateKeypoints: state.updateKeypoints,
      removeKeypoints: state.removeKeypoints,
      updateViewTrackVisibility: state.updateViewTrackVisibility,
    })),
  );

  const running = usePlayer(useShallow((state) => state.player.running));
  const playerStore = useAnimationStore((state) => state.playerStore);
  const { keyStateNow } = useKeyControlState(fallbackSource);

  const { treeOptions, treeValues }: { treeOptions: TreeOption[]; treeValues: string[] } =
    useMemo(() => {
      // Build a set of treeOptions and the current values based on the source data and the "hidden" field for leaf sourceTracks
      const options: TreeOption[] = [];
      const values: string[] = [];

      const hiddenSourceTrackIds = new Set(viewData?.hiddenSourceTrackIds ?? []);
      Object.values(namespaces).forEach((namespace) => {
        // Create a tree option group for the namespace;
        const namespaceOption: TreeOption = {
          value: namespace.id,
          label: namespace.name,
          children: [],
          icon: <DataIcon iconCode="group" />,
        };

        // For each animation instance, add a group to the namespace option
        Object.values(namespace.animationInstances).forEach((instance) => {
          const instanceOption: TreeOption = {
            value: `${namespace.id}/${instance.id}`,
            label: animations[instance.animationId]?.name || "Unnamed Instance",
            icon: <DataIcon iconCode="group" />,
            children: computeTreeOptionsFromSources(
              getInstanceSources(globalSourceTree, instance.id),
              nameLookup,
            ),
          };

          // Then add the instance option to the namespace option;
          namespaceOption.children!.push(instanceOption);
          // Add visible tracks to the values;
          const visibleTracks = computeVisibleSourceTracks(
            getInstanceSources(globalSourceTree, instance.id),
            {
              hiddenSourceTrackIds,
            },
          );
          visibleTracks.forEach((t) => values.push(t));
        });

        options.push(namespaceOption);
      });

      return { treeOptions: options, treeValues: values };
    }, [globalSourceTree, namespaces, nameLookup, animations, viewData]);

  const hasTrackOptions = useMemo(() => globalSourceTree.length > 0, [globalSourceTree]);
  const hasView = Boolean(viewData);
  const controlsDisabled = !source || !hasTrackOptions || !hasView || running;

  const handleChangeSelection = useCallback(
    (_: string[], changes: { id: string; operation: "add" | "remove" }[]) => {
      if (controlsDisabled) return;
      const base: Record<string, { hidden: boolean }> = {};
      const updates: Record<string, { hidden: boolean }> = changes.reduce((acc, change) => {
        if (change.operation === "add") {
          // When adding, we are un-hiding a source row.
          acc[change.id] = { hidden: false };
        } else if (change.operation === "remove") {
          // When removing, we are hiding a source row.
          acc[change.id] = { hidden: true };
        }
        return acc;
      }, base);

      updateViewTrackVisibility(viewId, updates);
    },
    [controlsDisabled, updateViewTrackVisibility, viewId],
  );

  return (
    <>
      <div
        className={clsx(
          "w-full min-w-0 items-center",
          controlsDisabled && "pointer-events-none opacity-50",
        )}
        aria-disabled={controlsDisabled}
      >
        <SelectTree
          label={hasTrackOptions ? "Select Track" : "No tracks"}
          variant={Variant.Default}
          size={Size.Sm}
          options={treeOptions}
          value={treeValues}
          onChange={handleChangeSelection}
        />
      </div>
      <KeyStrip
        source={fallbackSource}
        color={color}
        // `disabled` blanks the strip during playback / before content
        // resolves; `authoringDisabled` only blanks the center hex when
        // every leaf is non-editable, so navigation stays available for
        // viewers inspecting a fully-readonly project.
        disabled={controlsDisabled}
        authoringDisabled={allNonEditable}
        onHexClick={() => {
          if (controlsDisabled) return;
          // The keys at the playhead as the state has them now: the strip
          // shows the published snapshot, which can trail it.
          const {
            keyState,
            currentFrame,
            missingEntries,
            targetPoints,
            entries,
            keyedStamp,
            addStampIn,
          } = keyStateNow();
          if (keyState === "full" && currentFrame) {
            const removals: { trackId: string; keypointId: string }[] = targetPoints.map((p) => ({
              trackId: p.trackId,
              keypointId: p.id,
            }));
            removeKeypoints(removals);
            return;
          }

          // Read stamp at click-fire time so this control doesn't have to
          // re-render every 25ms playback tick just to keep the closure's
          // stamp fresh. Keys added beside the row's key at the playhead go
          // at that key's time, so the row's keys there stay one frame.
          const stamp = keyedStamp ?? playerStore.getState().player.stamp;
          const targets = keyState === "partial" ? missingEntries : entries;
          const updates: { trackId: string; keypoint: Partial<SimpleKeypoint> }[] = targets
            .map((datum) => {
              const localStamp = addStampIn(datum);
              const valueKey = buildTrackKey(
                datum.namespaceId as string,
                datum.instanceId as string,
                datum.trackId as string,
              );
              const value = readTrackValue(valueKey, stamp);
              return {
                trackId: datum.trackId,
                keypoint: {
                  value,
                  stamp: localStamp,
                },
              };
            })
            .filter((u) => u.keypoint.value !== undefined);
          if (updates.length > 0 && !running) {
            updateKeypoints(updates, true);
          }
        }}
      />
      {/* The status column, as on every track row: the violations of the
          tracks the picker includes and the host's statements about them,
          read from the same row the strip keys. */}
      <div className="flex items-center justify-center">
        <ViolationMarker
          sourceRowId={fallbackSource.id}
          trackIds={includedTrackIds}
          color={color}
          items={statusItems}
        />
      </div>
    </>
  );
}
