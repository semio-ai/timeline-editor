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
      <ViewToolbarSection viewId={viewId} />
      <KeyToolbarSection />
      <ViolationsToolbarSection />
      <ViewportToolbarSection viewId={viewId} />
      {hostItems !== undefined && (
        <div data-testid="toolbar-host-items" className="flex shrink-0 items-center gap-2">
          {hostItems}
        </div>
      )}
    </ToolbarWrapper>
  );
});
