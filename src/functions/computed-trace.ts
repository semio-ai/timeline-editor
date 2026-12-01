/**
 * A host trace is drawn as connected finite samples in the supplied order.
 * Invalid pairs split the line rather than bridging an unknown interval.
 */
export function computedTrace(trace: readonly [number, number][] = []): {
  runs: [number, number][][];
  bounds: { min: number; max: number };
} {
  const runs: [number, number][][] = [];
  let run: [number, number][] = [];
  let min = Infinity;
  let max = -Infinity;
  for (const [stamp, value] of trace) {
    if (!Number.isFinite(stamp) || !Number.isFinite(value)) {
      if (run.length > 1) runs.push(run);
      run = [];
      continue;
    }
    run.push([stamp, value]);
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (run.length > 1) runs.push(run);
  if (min === Infinity) return { runs, bounds: { min: 0, max: 1 } };
  return { runs, bounds: { min, max } };
}
