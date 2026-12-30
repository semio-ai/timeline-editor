import { forwardRef, type ReactNode } from "react";
import { Button, Tooltip, type ButtonProps } from "@semio/ui";

export interface ToolbarTooltipButtonProps extends ButtonProps {
  /** What the button does. Not shown while it is disabled: whoever disables it says why. */
  tooltip: ReactNode;
  tooltipSide?: "top" | "right" | "bottom" | "left";
}

export const ToolbarTooltipButton = forwardRef<HTMLButtonElement, ToolbarTooltipButtonProps>(
  ({ tooltip, tooltipSide = "top", ...props }, ref) => {
    return (
      <Tooltip content={tooltip} side={tooltipSide} disabled={props.disabled}>
        <Button ref={ref} {...props} />
      </Tooltip>
    );
  },
);

ToolbarTooltipButton.displayName = "ToolbarTooltipButton";
