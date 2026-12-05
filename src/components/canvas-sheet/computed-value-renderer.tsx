import { memo, useMemo } from "react";
import { DEFAULT_COLOR } from "../../constants";
import { computedTrace } from "../../functions/computed-trace";
import { useHostCurve } from "../../host-curves";
import { LayerBand, TrackRender, type SourceRow } from "../../types";
import type { DataRendererProps } from "./data-renderer";
import { TraceLine } from "./host-curve";

const timelineStamp = (stamp: number) => stamp;

/** A trace-only canvas branch: no key markers, handles or edit hit targets. */
export const ComputedValueRenderer = memo(function ComputedValueRenderer({
  row,
  height = 36,
  yOffset = 0,
  baseZ = 0,
  trackRender = TrackRender.Key,
}: DataRendererProps & { row: SourceRow }) {
  const host = useHostCurve(row.id);
  const { runs, bounds } = useMemo(() => computedTrace(host?.trace), [host?.trace]);
  if (row.computed?.visible === false) return null;
  return (
    <group position={[0, yOffset, baseZ]}>
      {runs.map((trace, index) => (
        <TraceLine
          key={index}
          trace={trace}
          xTransform={timelineStamp}
          trackRender={trackRender}
          height={height - 1}
          verticalBounds={bounds}
          layer={LayerBand.ForegroundLocked}
          color={row.computed?.color ?? DEFAULT_COLOR}
        />
      ))}
    </group>
  );
});
