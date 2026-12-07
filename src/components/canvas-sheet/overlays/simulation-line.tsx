import { memo, useMemo } from "react";
import { Theme } from "@semio/ui";
import { useAnimationStore } from "../../../hooks";
import type { AnimationData } from "../../../store-types";
import { SIMULATION_LINE_COLORS, simulationLineSegments } from "../../../functions/simulation-line";

/** The line's thickness, in pixels. */
export const SIMULATION_LINE_PX = 2;

/**
 * The host's simulation spans (`simulationSpans`) as a line along the foot
 * of the top ruler, where it meets the rows: teal where the simulation
 * follows the motion, yellow where an edit invalidated it or it has not run.
 * It sits under the ruler's ticks and takes no pointer events, so scrubbing
 * the ruler works through it. With no spans it draws nothing.
 */
export const SimulationLine = memo(function SimulationLine({
  height,
  theme = Theme.Light,
}: {
  /** The ruler's height, in pixels; the line sits at its foot. */
  height: number;
  theme?: Theme.Light | Theme.Dark;
}) {
  const spans = useAnimationStore((state: AnimationData) => state.simulationSpans);
  const segments = useMemo(() => simulationLineSegments(spans), [spans]);
  const colors = SIMULATION_LINE_COLORS[theme];
  const y = -height / 2 + SIMULATION_LINE_PX / 2;

  return (
    <>
      {segments.map((segment, index) => (
        <mesh
          // By place, so a frontier moving as a simulation streams in moves its
          // segments' edges rather than mounting new ones.
          key={`${segment.state}:${String(index)}`}
          name={`simulation-line-${segment.state}`}
          position={[(segment.start + segment.end) / 2, y, -0.25]}
          scale={[segment.end - segment.start, SIMULATION_LINE_PX, 1]}
          raycast={() => null}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            color={colors[segment.state]}
            toneMapped={false}
            transparent
            depthWrite={false}
          />
        </mesh>
      ))}
    </>
  );
});
