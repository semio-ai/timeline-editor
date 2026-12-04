import type { AnimationData } from "../store-types";

/**
 * An animatable as every surface that shows it can name it: the namespace it
 * lives in and its id there. A row, a control, a scene gizmo and a scene part
 * all resolve to these, so emphasis passes between them by this pair.
 */
export interface EmphasisTarget {
  namespaceId: string;
  animatableId: string;
}

type EmphasisState = Pick<
  AnimationData,
  "emphasisRowId" | "emphasisTargets" | "linkedEmphasis" | "dragState" | "instancedTrackSources"
>;

/**
 * The row the editor itself emphasizes: the row being dragged while a drag
 * lasts, otherwise the row under the pointer.
 *
 * A drag holds its row's emphasis whatever the pointer passes over, so the
 * line it is dragging does not flick between its hover colour and its own as
 * the pointer crosses the line, a key or another row on the way.
 */
export function heldEmphasisRowId(state: Pick<EmphasisState, "emphasisRowId" | "dragState">) {
  return state.dragState?.anchor.rowId ?? state.emphasisRowId;
}

/** The animatables a row shows, one per track entry, with no repeats. */
export function rowEmphasisTargets(
  state: Pick<EmphasisState, "instancedTrackSources">,
  rowId: string,
): EmphasisTarget[] {
  const targets: EmphasisTarget[] = [];
  for (const datum of state.instancedTrackSources[rowId]?.data ?? []) {
    if (!datum.animatableId) continue;
    if (targets.some((t) => sameTarget(t, datum))) continue;
    targets.push({ namespaceId: datum.namespaceId, animatableId: datum.animatableId });
  }
  return targets;
}

/**
 * What the editor's own surfaces emphasize, for a host to show elsewhere: the
 * held row's animatables, or while no drag holds a row, those of the control
 * under the pointer. The host's own `linkedEmphasis` is not part of it, so a
 * host that sends this out and reads its own hover back in does not echo.
 */
export function ownEmphasisTargets(state: EmphasisState): EmphasisTarget[] {
  const rowId = heldEmphasisRowId(state);
  const fromRow = rowId ? rowEmphasisTargets(state, rowId) : [];
  if (state.dragState) return fromRow;
  const targets = [...fromRow];
  for (const target of state.emphasisTargets) {
    if (!targets.some((t) => sameTarget(t, target))) targets.push(target);
  }
  return targets;
}

/**
 * Whether a row shows as emphasized: it is the held row, or every animatable
 * it shows is one the host reports hovered elsewhere (`linkedEmphasis`).
 *
 * Every, not any, so a group row lights for a hover on the whole of it, such
 * as a rig target's gizmo, and not for a hover on one of its children, as a
 * hover on a child's own row does not light its group either.
 */
export function isRowEmphasized(state: EmphasisState, rowId: string): boolean {
  if (heldEmphasisRowId(state) === rowId) return true;
  if (state.linkedEmphasis.length === 0) return false;
  const data = state.instancedTrackSources[rowId]?.data ?? [];
  return (
    data.length > 0 &&
    data.every((datum) => state.linkedEmphasis.some((target) => sameTarget(target, datum)))
  );
}

/**
 * Whether a control for `animatableId` shows as emphasized: some surface,
 * this editor's or the host's, emphasizes that animatable. Without a
 * namespace, any namespace's animatable of that id counts.
 */
export function isAnimatableEmphasized(
  state: EmphasisState,
  namespaceId: string | undefined,
  animatableId: string,
): boolean {
  const matches = (target: EmphasisTarget) =>
    target.animatableId === animatableId &&
    (namespaceId === undefined || target.namespaceId === namespaceId);
  return ownEmphasisTargets(state).some(matches) || state.linkedEmphasis.some(matches);
}

/** Whether two emphasis targets name the same animatable. */
export function sameTarget(a: EmphasisTarget, b: EmphasisTarget): boolean {
  return a.animatableId === b.animatableId && a.namespaceId === b.namespaceId;
}

/** Whether two target lists hold the same targets in the same order. */
export function sameTargets(a: readonly EmphasisTarget[], b: readonly EmphasisTarget[]): boolean {
  return a.length === b.length && a.every((target, index) => sameTarget(target, b[index]));
}
