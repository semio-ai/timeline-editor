import { memo, type ReactNode } from "react";
import { KeyToolbarSection } from "./toolbar/key-toolbar-section";
import { ToolbarWrapper } from "./toolbar/toolbar-wrapper";
import { ViewToolbarSection } from "./toolbar/view-toolbar-section";
import { ViewportToolbarSection } from "./toolbar/viewport-toolbar-section";
import { ViolationsToolbarSection } from "./toolbar/violations-toolbar-section";

export interface ToolbarProps {
  viewId: string;
  viewIds: string[];
  onSelectView: (viewId: string) => void;
  onCreateView: () => void;
  onCopyView: (viewId: string) => void;
  onRemoveView: (viewId: string) => void;
  onToggleExpand?: (expanded: boolean) => void;
  expanded?: boolean;
  /** The host's items, after the editor's own sections (`AnimationSheetProps.toolbarItems`). */
  hostItems?: ReactNode;
}

export const Toolbar = memo(function Toolbar({ viewId, hostItems }: ToolbarProps) {
  return (
    <ToolbarWrapper leftPadding={1}>
      {/* The groups take their density from the width left to them beside the host's
          items (`TOOLBAR_DENSITY`): measured across the whole row, they would keep
          their labels and push the host's items off its end. */}
      <div
        data-testid="toolbar-groups"
        className="@container flex min-w-0 flex-1 flex-row items-center justify-between gap-2"
      >
        <ViewToolbarSection viewId={viewId} />
        <KeyToolbarSection />
        <ViolationsToolbarSection />
        <ViewportToolbarSection viewId={viewId} />
      </div>
      {hostItems !== undefined && (
        <div data-testid="toolbar-host-items" className="flex shrink-0 items-center gap-2">
          {hostItems}
        </div>
      )}
    </ToolbarWrapper>
  );
});
