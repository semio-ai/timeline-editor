import { isAnimatableEmphasized, isRowEmphasized } from "../functions/emphasis";
import { useAnimationStore } from "./use-animation-store";

/** Whether a row shows as emphasized (`isRowEmphasized`). */
export function useRowEmphasis(rowId: string | undefined): boolean {
  return useAnimationStore((state) => (rowId ? isRowEmphasized(state, rowId) : false));
}

/** Whether a control for an animatable shows as emphasized (`isAnimatableEmphasized`). */
export function useAnimatableEmphasis(
  namespaceId: string | undefined,
  animatableId: string,
): boolean {
  return useAnimationStore((state) => isAnimatableEmphasized(state, namespaceId, animatableId));
}
