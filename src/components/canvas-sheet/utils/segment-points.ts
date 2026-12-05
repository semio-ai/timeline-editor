import { TrackRender, type RenderSegment } from "../../../types";

/** The sample a segment is drawn from in `render`, falling back between Preview and Spline. */
export const resolveSample = (segment: RenderSegment, render: TrackRender) => {
  if (render === TrackRender.Preview) {
    return segment.samples[TrackRender.Preview] ?? segment.samples[TrackRender.Spline];
  }
  if (render === TrackRender.Spline) {
    return segment.samples[TrackRender.Spline] ?? segment.samples[TrackRender.Preview];
  }
  return segment.samples[render];
};

/** A sample's points as row-space `x, y` pairs, its values placed by `renderScaleY`. */
export const mapSampleToRowPoints = (
  sample: { points: Float32Array; stride: 2 | 3 },
  renderScaleY: (value: number) => number,
): Float32Array => {
  const raw = sample.points;
  const stride = sample.stride;
  const count = Math.floor(raw.length / stride);
  const mapped = new Float32Array(count * 2);
  for (let i = 0; i < count; i += 1) {
    const offset = i * stride;
    mapped[i * 2] = raw[offset];
    mapped[i * 2 + 1] = renderScaleY(raw[offset + 1]);
  }
  return mapped;
};
