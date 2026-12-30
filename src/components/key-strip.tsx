import { useEffect, useState } from "react";
import { KeyIcon } from "../icons/glyphs";
import { useKeyControlState } from "../hooks";
import { useRunLock } from "../hooks/use-player";
import { SourceRow } from "../types";
import { ControlStrip } from "./controls";
import { RunLockTooltip } from "./run-lock-tooltip";

export interface KeyStripProps {
  color?: string;
  onHexClick?: () => void;
  source: SourceRow;
  /**
   * Blanket-disable every button in the strip. Use for states where even
   * navigation should be off (e.g. `playing`).
   */
  disabled?: boolean;
  /**
   * Disable only the center hex (add/remove key) — prev/next navigation
   * remains usable. Pass `true` when the row's tracks are non-editable
   * (readonly or user-locked) so viewers can still scrub between
   * keypoints to inspect them but can't author edits.
   */
  authoringDisabled?: boolean;
}

export function KeyStrip({
  color = "#737373",
  onHexClick,
  source,
  disabled,
  authoringDisabled,
}: KeyStripProps) {
  const {
    prevEnabled,
    nextEnabled,
    dashed,
    keyState,
    onPrev,
    onNext,
    onPrevPreviewEnter,
    onPrevPreviewLeave,
    onNextPreviewEnter,
    onNextPreviewLeave,
    trackIds,
  } = useKeyControlState(source);

  const runLock = useRunLock();

  const off = disabled || runLock !== undefined;

  const [pointed, setPointed] = useState<"prev" | "center" | "next">();
  // A button turned off under the pointer does not hear it leave.
  useEffect(() => {
    if (pointed === "prev" && (off || !prevEnabled)) onPrevPreviewLeave();
    else if (pointed === "next" && (off || !nextEnabled)) onNextPreviewLeave();
    else if (pointed !== "center" || !(off || authoringDisabled)) return;
    setPointed(undefined);
  }, [
    pointed,
    off,
    authoringDisabled,
    prevEnabled,
    nextEnabled,
    onPrevPreviewLeave,
    onNextPreviewLeave,
  ]);

  const hovered = pointed === "center";
  const center = getCenter(hovered, keyState);
  const fillOpacity = getFillOpacity(hovered, keyState);
  const keyDashed = keyState === "none" ? dashed : false;

  return (
    // The box takes the row's three slots, and its buttons one each. There is one
    // on every row, so the reason is left to the pointer.
    <RunLockTooltip
      runLock={runLock}
      focusable={false}
      className="col-span-3 grid! grid-cols-subgrid"
    >
      <ControlStrip
        color={color}
        disabled={off}
        authoringDisabled={authoringDisabled}
        prevEnabled={prevEnabled}
        nextEnabled={nextEnabled}
        onPrev={onPrev}
        onNext={onNext}
        onPrevEnter={() => {
          setPointed("prev");
          onPrevPreviewEnter();
        }}
        onPrevLeave={() => {
          setPointed(undefined);
          onPrevPreviewLeave();
        }}
        onNextEnter={() => {
          setPointed("next");
          onNextPreviewEnter();
        }}
        onNextLeave={() => {
          setPointed(undefined);
          onNextPreviewLeave();
        }}
        onCenter={onHexClick}
        onCenterEnter={() => setPointed("center")}
        onCenterLeave={() => setPointed(undefined)}
        centerDeemphasize={trackIds.length === 0}
        centerContent={
          <KeyIcon
            size="none"
            className="size-[16px]"
            fillOpacity={fillOpacity}
            dashed={keyDashed}
            center={center}
          />
        }
        centerAltText={keyState !== "full" ? "Add Key" : "Remove Key"}
      />
    </RunLockTooltip>
  );
}

function getCenter(
  hovered: boolean,
  keyState: "none" | "partial" | "full",
): "plus" | "minus" | undefined {
  if (!hovered) return undefined;
  if (keyState === "full") return "minus";
  return "plus";
}

function getFillOpacity(hovered: boolean, keyState: "none" | "partial" | "full"): number {
  if (keyState === "partial") return 0.5;
  if (hovered) return 0.5;
  if (keyState === "full") return 1;
  return 0;
}
