import { memo } from "react";
import { useDevicePlayheads } from "../hooks";

/**
 * Names the device each coloured playhead belongs to. It draws nothing while no
 * device has a playhead, and lets every pointer event through to what it covers.
 */
export const DevicePlayheadsLegend = memo(function DevicePlayheadsLegend() {
  const playheads = useDevicePlayheads();
  if (playheads.length === 0) return null;

  return (
    <ul
      aria-label="Device playheads"
      className="pointer-events-none z-10 m-1 flex max-w-full flex-wrap justify-end gap-1 self-start justify-self-end text-xs"
      style={{ gridColumn: 2, gridRow: 4 }}
    >
      {playheads.map(({ id, name, color }) => (
        <li
          key={id}
          data-testid="robot-playhead"
          className="flex min-w-0 items-center gap-1 rounded-xs bg-white/80 px-1 py-0.5 text-black dark:bg-black/80 dark:text-white"
        >
          <span aria-hidden className="h-3 w-0.5 shrink-0" style={{ backgroundColor: color }} />
          <span className="truncate">{name}</span>
        </li>
      ))}
    </ul>
  );
});
