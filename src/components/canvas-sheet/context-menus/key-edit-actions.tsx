import { ReactNode } from "react";
import { NestedItem, NestedLabel, KeybindingHint } from "@semio/ui";
import { KeyIcon } from "../../../icons/glyphs";
import { AnimationAction } from "../../../keybindings";

/**
 * "Keys" section for the canvas (tracks-area) right-click menu: Add Key /
 * Remove Key at the clicked time. Targets and enablement are resolved by the
 * caller (spline → current selection; non-spline → the clicked row), since the
 * menu content renders in a Radix portal outside the animation context tree.
 */
export function KeyEditActionsSection({
  addEnabled,
  removeEnabled,
  runLock,
  onAddKey,
  onRemoveKey,
}: {
  addEnabled: boolean;
  removeEnabled: boolean;
  /** Why the run is locked, which turns these off; `undefined` while it is not. */
  runLock: string | undefined;
  onAddKey: () => void;
  onRemoveKey: () => void;
}): ReactNode {
  return (
    <>
      <NestedLabel>Keys</NestedLabel>
      <NestedItem
        disabled={runLock !== undefined || !addEnabled}
        description={runLock}
        onClick={onAddKey}
        left={<KeyIcon fillOpacity={0} center="plus" />}
        right={<KeybindingHint action={AnimationAction.AddKey} />}
      >
        Add Key
      </NestedItem>
      <NestedItem
        disabled={runLock !== undefined || !removeEnabled}
        description={runLock}
        onClick={onRemoveKey}
        left={<KeyIcon fillOpacity={0} center="minus" />}
      >
        Remove Key
      </NestedItem>
    </>
  );
}
