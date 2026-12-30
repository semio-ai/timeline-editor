import { memo } from "react";
import { useDevicePlayheads } from "../hooks";

/**
 * Names the device each coloured playhead belongs to, in the top right corner of
 * the tracks, or of the minimap in a sheet too short to show tracks. It draws
 * nothing while no device has a playhead, lets every pointer event through to
 * what it covers, and lets the lines under it show.
 */
export const DevicePlayheadsLegend = memo(function DevicePlayheadsLegend() {
  const playheads = useDevicePlayheads();
  if (playheads.length === 0) return null;

  return (
    <div
      className="pointer-events-none z-10 flex min-h-0 min-w-0 items-start justify-end overflow-clip"
      style={{ gridColumn: 2, gridRow: "4 / span 3" }}
    >
      <ul
        aria-label="Device playheads"
        className="m-1 flex min-w-0 flex-wrap justify-end gap-1 text-xs"
      >
        {playheads.map(({ id, name, color }) => (
          <li
            key={id}
            data-testid="robot-playhead"
            className="flex min-w-0 items-center gap-1 rounded-xs bg-white/50 px-1 py-0.5 text-black dark:bg-black/50 dark:text-white"
          >
            <span aria-hidden className="h-3 w-0.5 shrink-0" style={{ backgroundColor: color }} />
            <span className="truncate">{name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
});
