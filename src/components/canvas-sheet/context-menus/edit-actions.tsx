import { ReactNode } from "react";
import {
  Icon,
  NestedItem,
  NestedLabel,
  KeybindingHint,
  type CanvasContextMenuContext,
} from "@semio/ui";
import { AnimationAction } from "../../../keybindings";

/**
 * Shared "Edit Actions" section for canvas context menus.
 * Provides Cut, Copy, Paste, Delete.
 *
 * Store state and callbacks are passed as props since context menu content
 * renders in a Radix portal outside the animation context tree.
 */
export function EditActionsSection({
  ctx,
  hasSelection,
  hasClipboard,
  runLock,
  onCut,
  onCopy,
  onPaste,
  onDelete,
}: {
  ctx: CanvasContextMenuContext;
  hasSelection: boolean;
  hasClipboard: boolean;
  /** Why the run is locked, which turns these off; `undefined` while it is not. */
  runLock: string | undefined;
  onCut: () => void;
  onCopy: () => void;
  onPaste: (worldStamp: number) => void;
  onDelete: () => void;
}): ReactNode {
  return (
    <>
      <NestedLabel>Edit</NestedLabel>
      <NestedItem
        disabled={runLock !== undefined || !hasSelection}
        description={runLock}
        onClick={onCut}
        left={<Icon name="cut" />}
        right={<KeybindingHint action={AnimationAction.Cut} />}
      >
        Cut
      </NestedItem>
      <NestedItem
        disabled={!hasSelection}
        onClick={onCopy}
        left={<Icon name="copy" />}
        right={<KeybindingHint action={AnimationAction.Copy} />}
      >
        Copy
      </NestedItem>
      <NestedItem
        disabled={runLock !== undefined || !hasClipboard}
        description={runLock}
        onClick={() => onPaste(ctx.worldPosition[0])}
        left={<Icon name="paste" />}
        right={<KeybindingHint action={AnimationAction.Paste} />}
      >
        Paste
      </NestedItem>
      <NestedItem
        disabled={runLock !== undefined || !hasSelection}
        description={runLock}
        onClick={onDelete}
        left={<Icon name="delete" />}
        right={<KeybindingHint action={AnimationAction.Delete} />}
      >
        Delete
      </NestedItem>
    </>
  );
}
