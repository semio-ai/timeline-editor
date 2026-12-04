/**
 * Which of a row's keys the timeline draws as keys of their own, and whether
 * it draws the row's keys and curve as one batch instead.
 *
 * A key of its own is a component with its pointer handling, drag gestures
 * and menu, and each costs about a millisecond to mount, with two more lines
 * for the curve to its neighbour. A row keyed at every frame of a recorded
 * clip has hundreds of keys; at a zoom where they sit closer than a key's own
 * width they cannot be picked out one by one, and mounting them all stalls the
 * page for seconds. So:
 *
 * - A row of at most {@link ROW_KEYS_ALWAYS_DRAWN} keys draws them all, at any
 *   zoom, as it always has.
 * - A longer row with more keys in view than the view can show
 *   {@link KEY_PICK_SPACING_PX} apart is dense: drawn as one batch whose keys
 *   take no pointer. Zooming in brings its keys back.
 * - A longer row that is not dense draws the keys in view and an overscan of
 *   half as many on each side. The window keeps one length while the view pans,
 *   so moving it mounts only the keys it gains rather than remounting the row.
 *
 * A dense row leaves that state only once its keys in view would sit
 * {@link KEY_PICK_SPACING_PX} / {@link LEAVE_DENSE} (30 px) apart, a quarter
 * further than the spacing that made it dense, so a zoom resting at the
 * boundary does not flip the row back and forth.
 */

/** The most keys a row draws one by one at any zoom. */
export const ROW_KEYS_ALWAYS_DRAWN = 64;

/** The spacing, in pixels, at which keys in view can be picked out one by one. */
export const KEY_PICK_SPACING_PX = 24;

/**
 * The share of the view a dense row's keys in view, at {@link KEY_PICK_SPACING_PX}
 * each, must fit in for the row to leave the dense state.
 */
export const LEAVE_DENSE = 0.8;

/** Keys `from` (inclusive) to `to` (exclusive), in stamp order, drawn one by one; or the whole row as one batch. */
export interface RowKeyWindow {
  dense: boolean;
  from: number;
  to: number;
}

/** The visible stretch of the timeline, in world units, and the world units one pixel spans. */
export interface RowView {
  left: number;
  right: number;
  worldPerPixel: number;
}

/** The first index whose position is at least `value`. */
export function lowerBound(sorted: ArrayLike<number>, value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sorted[mid] < value) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** The first index whose position is greater than `value`. */
export function upperBound(sorted: ArrayLike<number>, value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sorted[mid] <= value) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** Whether `positions` never decrease. */
export function isSorted(positions: ArrayLike<number>): boolean {
  for (let i = 1; i < positions.length; i += 1) {
    if (!(positions[i] >= positions[i - 1])) return false;
  }
  return true;
}

function same(previous: RowKeyWindow | undefined, next: RowKeyWindow): RowKeyWindow {
  if (
    previous &&
    previous.dense === next.dense &&
    previous.from === next.from &&
    previous.to === next.to
  ) {
    return previous;
  }
  return next;
}

/**
 * The window a row of keys at `positions` (world x, in stamp order) is drawn
 * through in `view`, following `previous`: `previous` itself when nothing
 * changes, so a caller can compare by identity.
 */
export function nextRowKeyWindow(
  previous: RowKeyWindow | undefined,
  positions: ArrayLike<number>,
  view: RowView,
): RowKeyWindow {
  const count = positions.length;
  if (count <= ROW_KEYS_ALWAYS_DRAWN) {
    return same(previous, { dense: false, from: 0, to: count });
  }
  const widthPx = (view.right - view.left) / view.worldPerPixel;
  if (!(widthPx > 0) || !Number.isFinite(widthPx)) {
    // A view with no size yet, or none at all: draw the batch, which costs the least.
    return same(previous, { dense: true, from: 0, to: count });
  }

  const inViewFrom = lowerBound(positions, view.left);
  const inViewTo = upperBound(positions, view.right);
  const inView = inViewTo - inViewFrom;
  const crowding = inView * KEY_PICK_SPACING_PX;
  const dense = previous?.dense ? crowding > widthPx * LEAVE_DENSE : crowding > widthPx;
  if (dense) {
    return same(previous, { dense: true, from: 0, to: count });
  }

  // At least one key either side, so a view between two keys still draws the
  // segment that crosses it.
  const overscan = Math.max(1, Math.ceil(inView / 2));
  const length = Math.min(count, inView + 2 * overscan);
  if (
    previous &&
    !previous.dense &&
    previous.to <= count &&
    previous.to - previous.from === length &&
    previous.from <= inViewFrom &&
    inViewTo <= previous.to
  ) {
    return previous;
  }
  const from = Math.max(0, Math.min(inViewFrom - overscan, count - length));
  return same(previous, { dense: false, from, to: from + length });
}

/**
 * The keys a window draws one by one: none when dense, the whole list when it
 * covers them all, and otherwise the window's keys plus the key `keep` names
 * (a key being dragged, which keeps its component wherever it moves).
 */
export function framesInWindow<T extends { id: string }>(
  frames: T[],
  window: RowKeyWindow,
  keep?: string,
): T[] {
  if (window.dense) return [];
  if (window.from <= 0 && window.to >= frames.length) return frames;
  const from = Math.max(0, window.from);
  const shown = frames.slice(from, window.to);
  if (keep === undefined || shown.some((frame) => frame.id === keep)) return shown;
  const kept = frames.findIndex((frame) => frame.id === keep);
  if (kept < 0) return shown;
  return kept < from ? [frames[kept], ...shown] : [...shown, frames[kept]];
}

/**
 * The segments drawn with a window's keys: none when dense, all of them when
 * the window covers every key, and otherwise those whose stretch of the row
 * (`spans`, world x, matched to `segments` by index) reaches the first or last
 * key drawn or lies between them. A segment without a span is drawn.
 */
export function segmentsInWindow<T>(
  segments: T[],
  spans: readonly (readonly [number, number] | undefined)[],
  positions: ArrayLike<number> | undefined,
  window: RowKeyWindow,
): T[] {
  if (window.dense) return [];
  if (!positions || (window.from <= 0 && window.to >= positions.length)) return segments;
  if (window.to <= window.from || window.from >= positions.length) return [];
  const from = positions[window.from];
  const to = positions[Math.min(window.to, positions.length) - 1];
  return segments.filter((_, index) => {
    const span = spans[index];
    return span === undefined || (span[1] >= from && span[0] <= to);
  });
}
