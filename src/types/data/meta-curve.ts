/**
 * Values the host derived from one track, over the track's own clip-local
 * time: `values[i]` at `timesMs[i]` milliseconds, in increasing time, both
 * arrays the same length. The editor draws it over the track's row in spline
 * mode, on the row's value axis, joining the points with straight lines.
 */
export interface MetaCurve {
  readonly timesMs: Float64Array;
  readonly values: Float64Array;
  /** Drawn dashed, to tell it from another curve the host draws over the same track. */
  readonly dashed?: boolean;
}
