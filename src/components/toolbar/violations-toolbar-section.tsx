import { CSSProperties, memo, useMemo } from "react";
import {
  Dropdown,
  Icon,
  NestedItem,
  NestedLabel,
  NestedRadio,
  NestedSelect,
  NestedSeparator,
  Size,
} from "@semio/ui";
import { clsx } from "clsx";
import { useShallow } from "zustand/shallow";
import { useAnimationStore, useColors } from "../../hooks";
import { ViolationSalience, ViolationVisibility } from "../../store-types";
import {
  TRACK_VIOLATION_TYPES,
  VIOLATION_TYPE_LABELS,
  selectsAny,
  shownViolations,
  violationCountLabel,
  violationSelection,
} from "../../functions/violation-types";
import { ToolbarTooltipButton } from "./toolbar-tooltip-button";
import { TOOLBAR_DENSITY } from "./toolbar-density";

const VISIBILITY_OPTIONS = [
  { value: ViolationVisibility.Visible, label: "Always" },
  { value: ViolationVisibility.Selection, label: "Selected Tracks" },
  { value: ViolationVisibility.Hidden, label: "Never" },
];

const SALIENCE_OPTIONS = [
  { value: ViolationSalience.High, label: "High" },
  { value: ViolationSalience.Medium, label: "Medium" },
  { value: ViolationSalience.Low, label: "Low" },
];

/** The default grey of the count with no track selected; never red, which would read as a track colour. */
const COUNT_DEFAULT_COLOR = "var(--color-neutral-500)";

/**
 * The toolbar's Violations block: a segmented control whose count opens and
 * closes the host's violation list (`violationListOpen`), and whose chevron
 * opens the Violations menu — Visibility (when bands draw), Salience (how
 * strongly) and Types (which kinds the timeline shows).
 *
 * The count counts the selected tracks' violations, in their colour, as the
 * handle block takes it, or every violation in the default grey with no track
 * selected; hidden kinds are left out. An entity's own violations count while
 * its row is selected (`violationSelection`), and its tooltip names the
 * entity beside the tracks. Three monospaced characters are
 * reserved so the toolbar never shifts, and counts past 99 read `99+`.
 *
 * A kind the host could not check (`uncheckedViolationTypes`) is marked as not
 * checked in Types, with the host's reasons. At the Menu density the block is
 * one button whose menu holds Show in Inspector and the three settings.
 */
export const ViolationsToolbarSection = memo(function ViolationsToolbarSection() {
  const {
    rows,
    namespaces,
    selectionState,
    visibility,
    salience,
    hiddenTypes,
    unchecked,
    listOpen,
    setPreferences,
    setViolationListOpen,
  } = useAnimationStore(
    useShallow((state) => ({
      rows: state.derivedSnapshot?.rows,
      namespaces: state.namespaces,
      selectionState: state.selectionState,
      visibility: state.preferences.violationVisibility ?? ViolationVisibility.Visible,
      salience: state.preferences.violationSalience ?? ViolationSalience.Medium,
      hiddenTypes: state.preferences.hiddenViolationTypes,
      unchecked: state.uncheckedViolationTypes,
      listOpen: state.violationListOpen ?? false,
      setPreferences: state.setPreferences,
      setViolationListOpen: state.setViolationListOpen,
    })),
  );

  const selection = useMemo(() => violationSelection(selectionState), [selectionState]);
  const selectedTrackIds = useMemo(() => [...selection.trackIds], [selection]);
  const hasSelection = selectsAny(selection);
  const hidden = useMemo(() => new Set(hiddenTypes ?? []), [hiddenTypes]);
  const counted = useMemo(
    () => shownViolations(rows, hidden, hasSelection ? selection : undefined),
    [rows, hidden, hasSelection, selection],
  );
  const selectionColor = useColors(selectedTrackIds);
  const color = hasSelection ? selectionColor : COUNT_DEFAULT_COLOR;

  const trackCount = new Set(
    counted.flatMap((violation) => (violation.trackId === undefined ? [] : [violation.trackId])),
  ).size;
  // An entity's own violations are on the entity, named as its row is.
  const entityNames = [
    ...new Set(
      counted
        .filter((violation) => violation.trackId === undefined)
        .map((violation) => namespaces[violation.namespace]?.name ?? violation.namespace),
    ),
  ];
  const where = hasSelection
    ? ["the selected tracks"]
    : [
        ...(trackCount > 0
          ? [`${trackCount.toString()} ${trackCount === 1 ? "track" : "tracks"}`]
          : []),
        ...entityNames,
      ];
  const summary =
    counted.length === 0
      ? hasSelection
        ? "No violations on the selected tracks"
        : "No violations"
      : `${counted.length.toString()} ${counted.length === 1 ? "violation" : "violations"} on ${
          where.length > 1 ? `${where.slice(0, -1).join(", ")} and ${where.at(-1)!}` : where[0]
        }`;
  const countTooltip = `${summary}. ${listOpen ? "Close" : "Open"} the violation list`;

  const typeOptions = TRACK_VIOLATION_TYPES.map((type) => {
    const reasons = unchecked?.[type];
    return {
      value: type,
      label: reasons?.length
        ? `${VIOLATION_TYPE_LABELS[type]} · not checked`
        : VIOLATION_TYPE_LABELS[type],
      description: reasons?.length ? `Not checked: ${reasons.join("; ")}` : undefined,
    };
  });
  const shownTypes = TRACK_VIOLATION_TYPES.filter((type) => !hidden.has(type));

  const settingsItems = (
    <>
      <NestedLabel>Visibility</NestedLabel>
      <NestedRadio
        value={visibility}
        onChange={(value) => setPreferences({ violationVisibility: value as ViolationVisibility })}
        options={VISIBILITY_OPTIONS}
      />
      <NestedSeparator />
      <NestedLabel>Salience</NestedLabel>
      <NestedRadio
        value={salience}
        onChange={(value) => setPreferences({ violationSalience: value as ViolationSalience })}
        options={SALIENCE_OPTIONS}
      />
      <NestedSeparator />
      <NestedLabel>Types</NestedLabel>
      <NestedSelect
        values={shownTypes}
        onChange={(values) =>
          setPreferences({
            hiddenViolationTypes: TRACK_VIOLATION_TYPES.filter((type) => !values.includes(type)),
          })
        }
        options={typeOptions}
      />
    </>
  );

  return (
    <div
      data-testid="violations-toolbar-section"
      className={clsx(
        "variant-scope custom-color variant-responsive-persistent-outline toolbar-segments flex gap-0.5 rounded-sm p-0.5",
        hasSelection ? "outline-2" : "outline-1",
      )}
      style={{ "--custom-color": color } as CSSProperties}
    >
      <div className={clsx(TOOLBAR_DENSITY.groupFlex, "gap-0.5")} data-density="group">
        <ToolbarTooltipButton
          tooltip={countTooltip}
          altText={countTooltip}
          color={color}
          visuals="inverted"
          size={Size.Sm}
          leftIcon={<Icon name="status-error" />}
          aria-pressed={listOpen}
          data-testid="violation-count"
          onClick={() => setViolationListOpen(!listOpen)}
          className={clsx(
            "rounded-l-xs hover:bg-neutral-500/25",
            listOpen ? "bg-neutral-500/30" : "bg-neutral-500/10",
          )}
        >
          <span className="inline-block w-[3ch] text-right font-mono tabular-nums">
            {violationCountLabel(counted.length)}
          </span>
        </ToolbarTooltipButton>
        <Dropdown
          side="top"
          trigger={
            <ToolbarTooltipButton
              tooltip="Violation settings"
              altText="Violation settings"
              color={color}
              visuals="inverted"
              size={Size.Sm}
              leftIcon="select-indicator"
              data-testid="violation-settings"
              className="rounded-r-xs bg-neutral-500/10 hover:bg-neutral-500/25"
            />
          }
        >
          {settingsItems}
        </Dropdown>
      </div>
      {/* At the Menu density the group is one button holding everything it has. */}
      <div className={TOOLBAR_DENSITY.menuFlex} data-density="menu">
        <Dropdown
          side="top"
          trigger={
            <ToolbarTooltipButton
              tooltip={summary}
              altText={`Violations: ${summary}`}
              color={color}
              visuals="inverted"
              size={Size.Sm}
              leftIcon={<Icon name="status-error" />}
              data-testid="violations-menu"
              className="rounded-xs bg-neutral-500/10 hover:bg-neutral-500/25"
            />
          }
        >
          <NestedItem onClick={() => setViolationListOpen(!listOpen)} left={<Icon name="list" />}>
            {listOpen ? "Hide in Inspector" : "Show in Inspector"}
          </NestedItem>
          <NestedSeparator />
          {settingsItems}
        </Dropdown>
      </div>
    </div>
  );
});
