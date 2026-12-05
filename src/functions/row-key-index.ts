import type { RenderMarker, SelectionFrame } from "../types";

/**
 * A row's selection frames by id, and its render markers by `trackKey#id`:
 * the lookups each key drawn on a row makes into the row's own lists.
 *
 * Every key of a row looks itself up, so a lookup that scans the row costs the
 * row the square of its key count; a clip keyed at every frame (motion data,
 * a recorded take) has hundreds of keys per row. One index per list, shared by
 * the row's keys, makes each lookup constant.
 *
 * Built once per list and kept while the list lives: the derived snapshot
 * replaces a row's lists when they change, so an index never outlives the
 * list it was built from.
 */
const framesById = new WeakMap<readonly SelectionFrame[], Map<string, SelectionFrame>>();
const markersByKey = new WeakMap<readonly RenderMarker[], Map<string, RenderMarker>>();

const NO_FRAMES: ReadonlyMap<string, SelectionFrame> = new Map();
const NO_MARKERS: ReadonlyMap<string, RenderMarker> = new Map();

/** The key a selection point and its render marker share: the marker's track key and id. */
export function markerKey(trackKey: string, markerId: string): string {
  return `${trackKey}#${markerId}`;
}

/** `frames` by frame id; the first frame wins where two share an id. */
export function selectionFramesById(
  frames: readonly SelectionFrame[] | undefined,
): ReadonlyMap<string, SelectionFrame> {
  if (!frames) return NO_FRAMES;
  let index = framesById.get(frames);
  if (!index) {
    index = new Map();
    for (const frame of frames) {
      if (!index.has(frame.id)) index.set(frame.id, frame);
    }
    framesById.set(frames, index);
  }
  return index;
}

/** `markers` by {@link markerKey}; the last marker wins where two share a key. */
export function renderMarkersByKey(
  markers: readonly RenderMarker[] | undefined,
): ReadonlyMap<string, RenderMarker> {
  if (!markers) return NO_MARKERS;
  let index = markersByKey.get(markers);
  if (!index) {
    index = new Map();
    for (const marker of markers) index.set(markerKey(marker.trackKey, marker.id), marker);
    markersByKey.set(markers, index);
  }
  return index;
}
