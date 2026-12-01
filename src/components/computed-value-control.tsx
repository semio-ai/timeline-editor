import { memo } from "react";
import type { SourceRow } from "../types";
import { ControlRow } from "./controls/control-row";

/** Host labels are displayed without a rename, key or property edit action. */
export const ComputedValueControl = memo(function ComputedValueControl({
  row,
}: {
  row: SourceRow;
}) {
  return (
    <ControlRow
      label={<span title={row.name}>{row.name}</span>}
      editor={<span className="text-xs text-neutral-500">Read Only</span>}
      controls={
        <>
          <div />
          <div />
          <div />
        </>
      }
    />
  );
});
