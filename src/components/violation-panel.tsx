import { useContext, useMemo, type MouseEvent } from "react";
import { clsx } from "clsx";
import {
  Button,
  Icon,
  ListGrid,
  ROW_HEIGHT_PX,
  ScrollArea,
  Size,
  StaticIcon,
  Tooltip,
  defaultResolveRowVisual,
  type ListColumn,
  type ResolveRowVisual,
} from "@semio/ui";
import { uniq } from "lodash";
import { useShallow } from "zustand/shallow";
import { Violation, ViolationSegment } from "../types";
import { AnimationContext } from "../context";
import type { AnimationStore } from "../store";
import {
  ColorContext,
  ColorContextProvider,
  NameContextProvider,
  useAnimationStore,
  useColors,
  useNameLookup,
  useNames,
} from "../hooks";
import { getIconCode, getSemanticLabelForIconCode } from "../functions";
import {
  VIOLATION_TYPE_LABELS,
  violationTimeRange,
  violationWorldRange,
} from "../functions/violation-types";
import { DataIcon } from "./data-icon";

/** How many rows the popover shows before it scrolls. */
export const VIOLATION_PANEL_VISIBLE_ROWS = 5;
/** The list's height before it scrolls: that many rows at the size it draws them. */
const LIST_MAX_HEIGHT = VIOLATION_PANEL_VISIBLE_ROWS * ROW_HEIGHT_PX[Size.Md];

export interface ViolationPanelProps {
  segment: ViolationSegment;
  violations: Record<string, Violation>;
  /**
   * When provided, only violations whose trackId is in this set are surfaced
   * in the panel (header tracks, count, and the rows). Used by the "Selected
   * tracks only" violation visibility mode so a group-row popover doesn't list
   * violations from non-selected children.
   */
  selectedTrackIds?: ReadonlySet<string>;
}

interface ViolationRow {
  violation: Violation;
  track: string;
  kind: string;
  color: string;
  iconCode: string;
  frames: string;
}

const resolveRowVisual: ResolveRowVisual<ViolationRow> = (state, row) => ({
  ...defaultResolveRowVisual(state, row),
  color: row.color,
});

/**
 * The violation popover as a band's tooltip draws it. Don't render
 * {@link ViolationPanel} as tooltip content directly: the host drawing a
 * tooltip can sit outside the editor's providers — Studio keeps one host for
 * its whole app, above every pane's store — and the panel reads the store, so
 * it would throw there. The band hands over the store it reads, and this
 * provides it, with the names and colours derived from it, around the panel.
 */
export function ViolationPopover({
  store,
  ...panel
}: ViolationPanelProps & { store: AnimationStore }) {
  return (
    <AnimationContext.Provider value={store}>
      <ColorContextProvider>
        <NameContextProvider>
          <ViolationPanel {...panel} />
        </NameContextProvider>
      </ColorContextProvider>
    </AnimationContext.Provider>
  );
}

/**
 * The popover a violation band opens on the timeline: a header naming the
 * tracks and counting their violations, then one listing row per violation —
 * the track's type glyph in its colour, its name, its frames on the
 * timeline's clock (`violationWorldRange`), and Show Details, which opens it
 * in the host's inspector (`inspectViolation`). The
 * violation the inspector shows is the selected row, and selecting a row opens
 * it too. Five rows show before the list scrolls.
 *
 * A track breaking one kind of limit several times inside the segment is one
 * row per instance, its first interval. With a single track the header names
 * it, so each row names the kind alone.
 *
 * It reads the editor's store, so it renders inside the store's provider: a
 * band's tooltip draws {@link ViolationPopover}, which provides it.
 */
export function ViolationPanel({ segment, violations, selectedTrackIds }: ViolationPanelProps) {
  const displayedViolationIds = useMemo(() => {
    if (!selectedTrackIds) return segment.violations;
    return segment.violations.filter((vid) => {
      const trackId = violations[vid]?.trackId;
      return trackId !== undefined && selectedTrackIds.has(trackId);
    });
  }, [segment, violations, selectedTrackIds]);

  const uniqueTracks: string[] = useMemo(() => {
    return uniq(displayedViolationIds.map((violationId) => violations[violationId].trackId));
  }, [displayedViolationIds, violations]);

  const collapsedViolations = useMemo(
    () =>
      displayedViolationIds.reduce<Violation[]>((list, vid) => {
        const violation = violations[vid];
        if (!violation) return list;
        // One row per track, kind and instance: each instance's violation is
        // its own, with its own interval and its own id to inspect.
        const existing = list.find(
          (item) =>
            item.type === violation.type &&
            item.trackId === violation.trackId &&
            item.instanceId === violation.instanceId &&
            item.namespace === violation.namespace,
        );
        if (!existing) list.push(violation);
        return list;
      }, []),
    [displayedViolationIds, violations],
  );

  const name = useNames(uniqueTracks, "MultipleTracks");
  const color = useColors(uniqueTracks);

  return (
    <div className="w-72 flex-col">
      <div
        className={clsx(
          "bg-neutral-50/50 px-2 py-1.5 dark:bg-neutral-950/50",
          "flex flex-row items-center justify-between",
        )}
        style={{ color }}
      >
        <div className="flex flex-row items-center">
          <Icon name="alert" size="none" className="mr-2 size-[20px]" />
          {name}
        </div>
        <div className="min-w-6 text-center text-black" style={{ backgroundColor: color }}>
          {displayedViolationIds.length}
        </div>
      </div>
      <ViolationRows violations={collapsedViolations} onlyTrack={uniqueTracks.length <= 1} />
    </div>
  );
}

function ViolationRows({ violations, onlyTrack }: { violations: Violation[]; onlyTrack: boolean }) {
  const colors = useContext(ColorContext);
  const names = useNameLookup();
  const { tracks, animatables, namespaces, framerate, timeDisplay, inspectedId, inspectViolation } =
    useAnimationStore(
      useShallow((state) => ({
        tracks: state.tracks,
        animatables: state.animatables,
        namespaces: state.namespaces,
        framerate: state.framerate,
        timeDisplay: state.timeDisplay,
        inspectedId: state.inspectedViolationId,
        inspectViolation: state.inspectViolation,
      })),
    );

  const rows = useMemo<ViolationRow[]>(
    () =>
      violations.map((violation) => {
        const animatable = animatables[tracks[violation.trackId]?.animatableId ?? ""];
        return {
          violation,
          track: names[violation.trackId] || names.default,
          kind: VIOLATION_TYPE_LABELS[violation.type] ?? violation.type,
          color: colors[violation.trackId] || colors.default,
          iconCode: animatable ? getIconCode(animatable.type, animatable.pub?.units) : "none",
          frames: violationTimeRange(
            violationWorldRange(violation, namespaces),
            framerate,
            timeDisplay,
          ),
        };
      }),
    [violations, animatables, tracks, namespaces, names, colors, framerate, timeDisplay],
  );

  const columns = useMemo<ListColumn<ViolationRow>[]>(
    () => [
      {
        key: "name",
        flex: true,
        render: (row) => (
          <span className="flex min-w-0 items-center gap-2">
            <Tooltip content={getSemanticLabelForIconCode(row.iconCode)} invert>
              <span className="inline-flex shrink-0">
                <StaticIcon size={Size.Md} color={row.color}>
                  <DataIcon iconCode={row.iconCode} />
                </StaticIcon>
              </span>
            </Tooltip>
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="min-w-0 truncate text-sm">{onlyTrack ? row.kind : row.track}</span>
              {!onlyTrack && (
                <span className="min-w-0 shrink-[100] truncate text-xs text-neutral-500 dark:text-neutral-400">
                  {row.kind}
                </span>
              )}
            </span>
          </span>
        ),
      },
      {
        key: "frames",
        align: "right",
        render: (row) => (
          <span className="font-mono text-[11px] whitespace-nowrap text-neutral-500 tabular-nums dark:text-neutral-400">
            {row.frames}
          </span>
        ),
      },
      {
        key: "details",
        align: "right",
        render: (row) => (
          <Tooltip content="Show Details" invert>
            <span className="inline-flex">
              <Button
                visuals="inverted"
                size={Size.Sm}
                leftIcon="inspect"
                altText="Show details in the inspector"
                data-testid="violation-show-details"
                onClick={(event: MouseEvent) => {
                  event.stopPropagation();
                  inspectViolation(row.violation.id);
                }}
              />
            </span>
          </Tooltip>
        ),
      },
    ],
    [onlyTrack, inspectViolation],
  );

  const selected = useMemo(() => (inspectedId ? [inspectedId] : []), [inspectedId]);

  return (
    <ScrollArea
      orientation="vertical"
      style={{ maxHeight: LIST_MAX_HEIGHT }}
      showGutter={rows.length > VIOLATION_PANEL_VISIBLE_ROWS}
    >
      <ListGrid
        noHeader
        size={Size.Md}
        ariaLabel="Violations here"
        data={rows}
        getRowId={(row) => row.violation.id}
        resolveVisual={resolveRowVisual}
        selectionMode="single"
        selected={selected}
        onSelectionChange={(next) => {
          const [id] = [...next];
          if (id !== undefined) inspectViolation(id);
        }}
        columns={columns}
      />
    </ScrollArea>
  );
}
