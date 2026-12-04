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
  VIOLATION_TYPE_SHORT_LABELS,
  inViolationSelection,
  violationSubjectKey,
  violationTimeRange,
  violationWorldRange,
  type ViolationSelection,
} from "../functions/violation-types";
import { DataIcon } from "./data-icon";
import type { RowStatusEntry } from "./controls/label-with-notice";

/** How many rows the popover shows before it scrolls. */
export const VIOLATION_PANEL_VISIBLE_ROWS = 5;

/**
 * The popover's width, fixed: wide enough for a long joint name beside a
 * kind's short name, its frames and Show Details; a longer name truncates,
 * whole on hover. It cannot size to its rows: the list is a CSS container
 * (`ListGrid`'s `@container`), which measures its own width as if it were
 * empty, so it would give the popover nothing to grow to.
 */
const PANEL_WIDTH = "w-96";
/** The list's height before it scrolls: that many rows at the size it draws them. */
const LIST_MAX_HEIGHT = VIOLATION_PANEL_VISIBLE_ROWS * ROW_HEIGHT_PX[Size.Md];

export interface ViolationPanelProps {
  segment: ViolationSegment;
  violations: Record<string, Violation>;
  /**
   * When provided, only the violations the selection covers are surfaced in
   * the panel (header, count, and the rows). Used by the Selected Tracks
   * visibility so a group-row popover doesn't list violations from
   * non-selected children.
   */
  selection?: ViolationSelection;
  /**
   * List every violation in the segment, one row each, rather than one row
   * per track, kind and instance. A row's violation marker counts each one, so
   * its popover lists each one; a band's segment is a single interval, where
   * one row per kind is enough.
   */
  everyOccurrence?: boolean;
  /**
   * The host's statements about the row's tracks (`RowNoticeContext`), listed
   * after its violations: warnings, then notes. Each reads as a violation's
   * entry does, the track's name and colour beside its statement, without
   * frames or details to show.
   */
  notices?: readonly RowStatusEntry[];
}

/** Warnings before notes, after every violation. */
const NOTICE_ORDER = { warning: 0, note: 1 } as const;

interface ViolationRow {
  id: string;
  /** The violation the entry lists; none for a host's statement. */
  violation?: Violation;
  track: string;
  /** The kind as the row shows it, and in full for its hover. */
  kind: string;
  kindLabel: string;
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
 * tooltip can sit outside the editor's providers, such as an app-wide host
 * above every pane's store, and the panel reads the store, so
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
 * The popover a violation band opens on the timeline: a header naming what
 * broke a limit and counting its violations, then one listing row per
 * violation — the track's type glyph in its colour, its name, its frames on
 * the timeline's clock (`violationWorldRange`), and Show Details, which opens
 * it in the host's inspector (`inspectViolation`). The violation the
 * inspector shows is the selected row, and selecting a row opens it too. Five
 * rows show before the list scrolls.
 *
 * What broke is a track, or for an entity's own violation its `subject` (a
 * robot's joint), named as the host names it, in the default colour. One
 * breaking one kind of limit several times inside the segment is one row per
 * instance, its first interval. With a single one the header names it, so
 * each row names the kind alone, in full; with several the header counts
 * them — "2 tracks", "1 track and UR3", or the entity's name for its own —
 * and each row names its track and the kind's short name, as every row is a
 * limit's.
 *
 * It reads the editor's store, so it renders inside the store's provider: a
 * band's tooltip draws {@link ViolationPopover}, which provides it.
 */
export function ViolationPanel({
  segment,
  violations,
  selection,
  everyOccurrence = false,
  notices = [],
}: ViolationPanelProps) {
  const displayedViolationIds = useMemo(() => {
    if (!selection) return segment.violations;
    return segment.violations.filter((vid) => {
      const violation = violations[vid];
      return violation !== undefined && inViolationSelection(violation, selection);
    });
  }, [segment, violations, selection]);

  const displayed = useMemo(
    () => displayedViolationIds.map((violationId) => violations[violationId]).filter(Boolean),
    [displayedViolationIds, violations],
  );
  const orderedNotices = useMemo(
    () =>
      notices
        .slice()
        .sort((left, right) => NOTICE_ORDER[left.severity] - NOTICE_ORDER[right.severity]),
    [notices],
  );
  // A host's statement is about a track, as a track's violation is.
  const subjects = useMemo(
    () =>
      uniq([
        ...displayed.map(violationSubjectKey),
        // A track's subject key is its id (`violationSubjectKey`).
        ...orderedNotices.map((notice) => notice.trackId),
      ]),
    [displayed, orderedNotices],
  );
  const uniqueTracks = useMemo(
    () =>
      uniq([
        ...displayed.flatMap((violation) =>
          violation.trackId === undefined ? [] : [violation.trackId],
        ),
        ...orderedNotices.map((notice) => notice.trackId),
      ]),
    [displayed, orderedNotices],
  );
  const entityOwn = displayed.filter((violation) => violation.trackId === undefined);

  const collapsedViolations = useMemo(
    () =>
      displayedViolationIds.reduce<Violation[]>((list, vid) => {
        const violation = violations[vid];
        if (!violation) return list;
        if (everyOccurrence) {
          list.push(violation);
          return list;
        }
        // One row per track (or subject), kind and instance: each instance's
        // violation is its own, with its own interval and its own id to
        // inspect.
        const existing = list.find(
          (item) =>
            item.type === violation.type &&
            violationSubjectKey(item) === violationSubjectKey(violation) &&
            item.instanceId === violation.instanceId &&
            item.namespace === violation.namespace,
        );
        if (!existing) list.push(violation);
        return list;
      }, []),
    [displayedViolationIds, everyOccurrence, violations],
  );

  // An entity's own violation is named by its subject and takes the default
  // colour, so a header over one alongside a track counts several.
  const namespaces = useAnimationStore((state) => state.namespaces);
  const trackName = useNames(uniqueTracks);
  const color = useColors(entityOwn.length > 0 ? [] : uniqueTracks);
  const name = useMemo(() => {
    if (subjects.length <= 1) return entityOwn[0]?.subject ?? trackName;
    const entities = uniq(
      entityOwn.map((violation) => namespaces[violation.namespace]?.name || violation.namespace),
    );
    const parts = [
      ...(uniqueTracks.length > 0
        ? [`${uniqueTracks.length.toString()} ${uniqueTracks.length === 1 ? "track" : "tracks"}`]
        : []),
      ...entities,
    ];
    return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)!}` : parts[0];
  }, [subjects, entityOwn, trackName, uniqueTracks, namespaces]);

  // The highest-weighing entry sets the header's icon, as it does the marker's.
  const onlyNotes =
    displayedViolationIds.length === 0 &&
    orderedNotices.length > 0 &&
    orderedNotices.every((notice) => notice.severity === "note");

  return (
    <div className={clsx(PANEL_WIDTH, "flex-col")} data-testid="violation-panel">
      <div
        className={clsx(
          "bg-neutral-50/50 px-2 py-1.5 dark:bg-neutral-950/50",
          "flex flex-row items-center justify-between",
        )}
        style={{ color }}
      >
        <div className="flex min-w-0 flex-row items-center">
          <Icon
            name={onlyNotes ? "danger-circle" : "alert"}
            size="none"
            className="mr-2 size-[20px] shrink-0"
          />
          <span className="min-w-0 truncate" title={name}>
            {name}
          </span>
        </div>
        <div className="min-w-6 text-center text-black" style={{ backgroundColor: color }}>
          {displayedViolationIds.length + orderedNotices.length}
        </div>
      </div>
      <ViolationRows
        violations={collapsedViolations}
        notices={orderedNotices}
        onlyTrack={subjects.length <= 1}
      />
    </div>
  );
}

function ViolationRows({
  violations,
  notices,
  onlyTrack,
}: {
  violations: Violation[];
  notices: readonly RowStatusEntry[];
  onlyTrack: boolean;
}) {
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
    () => [
      ...violations.map((violation) => {
        const { trackId } = violation;
        const animatable =
          trackId === undefined ? undefined : animatables[tracks[trackId]?.animatableId ?? ""];
        return {
          id: violation.id,
          violation,
          track:
            trackId === undefined
              ? (violation.subject ?? names.default)
              : names[trackId] || names.default,
          kind: VIOLATION_TYPE_SHORT_LABELS[violation.type] ?? violation.type,
          kindLabel: VIOLATION_TYPE_LABELS[violation.type] ?? violation.type,
          color: (trackId === undefined ? undefined : colors[trackId]) || colors.default,
          iconCode: animatable ? getIconCode(animatable.type, animatable.pub?.units) : "none",
          frames: violationTimeRange(
            violationWorldRange(violation, namespaces),
            framerate,
            timeDisplay,
          ),
        };
      }),
      ...notices.map((notice, index) => {
        // A statement about a control with no track names the control itself
        // (`RowStatusEntry.trackId`), whose animatable gives its glyph.
        const animatable = animatables[tracks[notice.trackId]?.animatableId ?? notice.trackId];
        return {
          id: `notice:${String(index)}`,
          track: names[notice.trackId] || names.default,
          kind: notice.text,
          kindLabel: notice.text,
          color: colors[notice.trackId] || colors.default,
          iconCode: animatable ? getIconCode(animatable.type, animatable.pub?.units) : "none",
          frames: "",
        };
      }),
    ],
    [violations, notices, animatables, tracks, namespaces, names, colors, framerate, timeDisplay],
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
              <span
                className="min-w-0 truncate text-sm"
                title={onlyTrack ? row.kindLabel : row.track}
              >
                {onlyTrack ? row.kindLabel : row.track}
              </span>
              {!onlyTrack && (
                <span
                  className="min-w-0 shrink-[100] truncate text-xs text-neutral-500 dark:text-neutral-400"
                  title={row.kindLabel}
                >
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
        render: (row) =>
          row.violation && (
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
                    if (row.violation) inspectViolation(row.violation.id);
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
        getRowId={(row) => row.id}
        resolveVisual={resolveRowVisual}
        selectionMode="single"
        selected={selected}
        onSelectionChange={(next) => {
          const [id] = [...next];
          // A host's statement has no details to open.
          if (id !== undefined && !String(id).startsWith("notice:")) inspectViolation(id);
        }}
        columns={columns}
      />
    </ScrollArea>
  );
}
