import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useMemo, type ReactNode } from "react";
import useMeasure from "react-use-measure";
import {
  AnimationSheet,
  AnimationContext,
  AnimatableControlList,
  ColorContextProvider,
  NameContextProvider,
  LocalGlobalTransformContextProvider,
  createTestAnimationStore,
  type ControlListGroup,
} from "@semio/timeline-editor";
import { testTrackEvaluator } from "@semio/timeline-editor";

import { createValuesStore, DataStoreContext, valuesDataStore } from "@semio/data";

const meta = {
  title: "animation/ControlSidebarPreview",
  component: AnimationSheet,
  parameters: {
    layout: "fullscreen",
  },
} satisfies Meta<typeof AnimationSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

function ControlsList({ tree }: { tree?: ControlListGroup[] }): ReactNode {
  return <AnimatableControlList listClassName="gap-0 p-3" tree={tree} />;
}

/**
 * The test store's controls in host-defined nested groups: the animatables
 * with an axis group of their own under "Grouped › Vectors", the rest as
 * "Grouped"'s own controls. Every row keeps its status column (slot E) after
 * the key strip, empty where the row reports nothing.
 */
function nestedTree(store: import("@semio/timeline-editor").AnimationStore): ControlListGroup[] {
  const animatables = Object.values(store.getState().animatables);
  return [
    {
      id: "grouped",
      label: "Grouped",
      children: [
        {
          id: "grouped:vectors",
          label: "Vectors",
          animatableIds: animatables.filter((a) => a.group).map((a) => a.id),
        },
      ],
      animatableIds: animatables.filter((a) => !a.group).map((a) => a.id),
    },
  ];
}

/**
 * A standalone sheet using the test evaluator and an injected values store.
 */
function AnimationSheetWithControls({ nested = false }: { nested?: boolean }): ReactNode {
  const store = useMemo(() => createTestAnimationStore(), []);
  const values = useMemo(() => valuesDataStore(createValuesStore()), []);
  const tree = useMemo(() => (nested ? nestedTree(store) : undefined), [nested, store]);
  const [ref, bounds] = useMeasure();
  useEffect(() => attachTestEvaluator(store), [store]);

  return (
    <DataStoreContext.Provider value={values}>
      <AnimationContext.Provider value={store}>
        <ColorContextProvider>
          <NameContextProvider>
            <LocalGlobalTransformContextProvider>
              <div className="grid h-screen grid-cols-[2fr_1fr]">
                <div ref={ref} className="min-h-100">
                  <AnimationSheet height={bounds.height || 600} />
                </div>
                <div className="overflow-y-auto border-l border-neutral-800 bg-neutral-950">
                  <ControlsList tree={tree} />
                </div>
              </div>
            </LocalGlobalTransformContextProvider>
          </NameContextProvider>
        </ColorContextProvider>
      </AnimationContext.Provider>
    </DataStoreContext.Provider>
  );
}

export const Preview: Story = {
  render: () => <AnimationSheetWithControls />,
};

/** The control list nesting its rows in host-defined groups. */
export const NestedGroups: Story = {
  render: () => <AnimationSheetWithControls nested />,
};

function attachTestEvaluator(store: import("@semio/timeline-editor").AnimationStore) {
  store.setState({ trackEvaluator: testTrackEvaluator });
  return () => store.setState({ trackEvaluator: undefined });
}
