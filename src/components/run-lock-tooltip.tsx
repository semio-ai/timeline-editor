import { type ReactNode, useState } from "react";
import { clsx } from "clsx";
import { Tooltip } from "@semio/ui";

export interface RunLockTooltipProps {
  /** Why the controls inside are off, `undefined` while they are on. */
  runLock: string | undefined;
  children: ReactNode;
  className?: string;
  /** Whether the reason takes the focus while there is one, as it does by default. */
  focusable?: boolean;
}

/**
 * Says why the controls inside it are off while a run is locked (`runLockOf`).
 *
 * A disabled control takes no focus and may swallow the pointer, so the reason
 * belongs to a box around it. The box joins the focus order only while there is a
 * reason to read. The controls inside keep their state and focus as the lock
 * comes and goes.
 */
export function RunLockTooltip({
  runLock,
  children,
  className,
  focusable = true,
}: RunLockTooltipProps) {
  const locked = runLock !== undefined;
  const [open, setOpen] = useState(false);
  return (
    <Tooltip content={runLock} controlledState={[open && locked, setOpen]}>
      <span
        className={clsx("inline-flex min-w-0 items-center", className)}
        role={locked ? "group" : undefined}
        aria-label={runLock}
        aria-disabled={locked || undefined}
        tabIndex={locked && focusable ? 0 : undefined}
      >
        {children}
      </span>
    </Tooltip>
  );
}
