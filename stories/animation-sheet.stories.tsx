import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useMemo, type ReactNode } from "react";
import useMeasure from "react-use-measure";
import {
  AnimationSheet,
  AnimationContext,
  type AnimationSheetProps,
  type AnimationStore,
  createTestAnimationStore,
  createMinimalAnimationStore,
  createDenseAnimationStore,
  INSTANCE_IDS,
  setTimelineFrameloop,
  type SimulationSpan,
  TrackRender,
  useAnimationStore,
} from "@semio/timeline-editor";
import { testTrackEvaluator } from "@semio/timeline-editor";

import { Text, TextRole } from "@semio/ui";
import { CanvasFrameloop } from "@semio/utils";
import { createValuesStore, DataStoreContext, valuesDataStore } from "@semio/data";

const meta = {
  title: "animation/AnimationSheet",
  component: AnimationSheet,
  parameters: {
    layout: "fullscreen",
  },
} satisfies Meta<typeof AnimationSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A standalone sheet using the test evaluator and an injected values store.
 */
function AnimationSheetWithStore({
  storeType = "full",
  evaluate = true,
  trackRender,
  simulationSpans,
  ...props
}: AnimationSheetProps & {
  storeType?: "full" | "minimal" | "namespaceA" | "namespaceB" | "dense";
  evaluate?: boolean;
  /** How every view of the sheet draws its tracks, when not the store's default. */
  trackRender?: TrackRender;
  /** The host's simulation spans, for the line along the top ruler. */
  simulationSpans?: readonly SimulationSpan[];
}): ReactNode {
  const [ref, bounds] = useMeasure();
  const values = useMemo(() => valuesDataStore(createValuesStore()), []);

  const store = useMemo((): AnimationStore => {
    switch (storeType) {
      case "minimal":
        return createMinimalAnimationStore();
      case "dense": {
        // `?tracks=&keys=` on the story's URL size the clip, for measuring.
        const params = new URLSearchParams(window.location.search);
        const tracks = Number(params.get("tracks")) || undefined;
        const keysPerTrack = Number(params.get("keys")) || undefined;
        return createDenseAnimationStore({ tracks, keysPerTrack });
      }
      case "namespaceA":
        return createTestAnimationStore({
          includeNamespaceA: true,
          includeNamespaceB: false,
          activeInstance: INSTANCE_IDS.ALPHA_SHARED,
        });
      case "namespaceB":
        return createTestAnimationStore({
          includeNamespaceA: false,
          includeNamespaceB: true,
          activeInstance: INSTANCE_IDS.BETA_SHARED,
        });
      default:
        return createTestAnimationStore();
    }
  }, [storeType]);

  useEffect(() => (evaluate ? attachTestEvaluator(store) : undefined), [store, evaluate]);
  // The story's store, for scripts that drive the sheet (switch views, select).
  useEffect(() => {
    (window as unknown as { timelineStore?: AnimationStore }).timelineStore = store;
  }, [store]);
  useEffect(() => {
    if (simulationSpans === undefined) return;
    store.setState({ simulationSpans });
    return () => store.setState({ simulationSpans: undefined });
  }, [store, simulationSpans]);
  useEffect(() => {
    if (trackRender === undefined) return;
    for (const viewId of Object.keys(store.getState().editorViews)) {
      store.getState().updateView(viewId, { trackRender });
    }
  }, [store, trackRender]);

  return (
    <DataStoreContext.Provider value={values}>
      <AnimationContext.Provider value={store}>
        <div
          style={{
            width: "100vw",
            height: "100vh",
            minHeight: 400,
            display: "flex",
            flexDirection: "column",
          }}
        >
          {evaluate && <EvaluationStatus />}
          {/* The sheet takes the height left below the status line, measured here. */}
          <div ref={ref} style={{ flex: "1 1 0", minHeight: 0 }}>
            <AnimationSheet
              fonts={storyFonts()}
              {...props}
              height={props.height ?? (bounds.height > 0 ? bounds.height : 600)}
            />
          </div>
        </div>
      </AnimationContext.Provider>
    </DataStoreContext.Provider>
  );
}

/**
 * `?font=` on the story's URL, as both canvas fonts: a script running the
 * story where the font CDN is unreachable serves its own font there.
 */
function storyFonts(): AnimationSheetProps["fonts"] {
  const font = new URLSearchParams(window.location.search).get("font");
  return font ? { mono: font, ui: font } : undefined;
}

/**
 * `?frameloop=always` or `?frameloop=demand` on the story's URL sets the
 * timeline canvases' render loop; without it they keep their default, drawing
 * on demand. A script comparing the two sees the work a change causes against
 * a redraw every frame.
 */
const storyFrameloop = new URLSearchParams(window.location.search).get("frameloop");
if (storyFrameloop === CanvasFrameloop.Always || storyFrameloop === CanvasFrameloop.Demand) {
  setTimelineFrameloop(storyFrameloop);
}

/** How many of the sheet's tracks have a curve the test evaluator evaluated. */
function EvaluationStatus(): ReactNode {
  const tracks = useAnimationStore((state) => state.derivedSnapshot?.tracks);
  const all = Object.values(tracks ?? {});
  const evaluated = all.filter((track) => track.canonical.curve(0) !== undefined).length;
  return (
    <Text role={TextRole.Note} data-testid="evaluate-status">
      Curves evaluated by the test evaluator: {evaluated} of {all.length} tracks
    </Text>
  );
}

/**
 * Default animation sheet with two namespaces and shared animations
 */
export const Default: Story = {
  render: () => <AnimationSheetWithStore storeType="full" />,
};

/**
 * Animation sheet with only Namespace A animations
 */
export const NamespaceAOnly: Story = {
  render: () => <AnimationSheetWithStore storeType="namespaceA" />,
};

/**
 * Animation sheet with only Namespace B animations
 */
export const NamespaceBOnly: Story = {
  render: () => <AnimationSheetWithStore storeType="namespaceB" />,
};

/**
 * Minimal animation sheet with single track
 */
export const Minimal: Story = {
  render: () => <AnimationSheetWithStore storeType="minimal" />,
};

/**
 * The spline view: each value row's curve, as the test evaluator evaluates it
 */
export const Splines: Story = {
  render: () => <AnimationSheetWithStore storeType="full" trackRender={TrackRender.Spline} />,
};

/**
 * A clip keyed at every frame, as recorded motion is: 29 tracks of 300 keys,
 * 20 ms apart
 */
export const DenseClip: Story = {
  render: () => <AnimationSheetWithStore storeType="dense" />,
};

/**
 * The dense clip in the spline view
 */
export const DenseClipSplines: Story = {
  render: () => <AnimationSheetWithStore storeType="dense" trackRender={TrackRender.Spline} />,
};

/**
 * The simulation line along the top ruler, as a host streaming a simulation
 * draws it: simulated to 1.2 s, invalidated past it
 */
export const SimulationLine: Story = {
  render: () => <AnimationSheetWithStore storeType="full" simulationSpans={STREAMING_SPANS} />,
};

const STREAMING_SPANS: readonly SimulationSpan[] = [
  { start: 0, end: 1200, state: "simulated" },
  { start: 1200, end: 4000, state: "invalidated" },
];

/**
 * Nothing evaluates: curves drawn from the authored Béziers, no values or violations
 */
export const WithoutEvaluator: Story = {
  render: () => <AnimationSheetWithStore storeType="full" evaluate={false} />,
};

function attachTestEvaluator(store: import("@semio/timeline-editor").AnimationStore) {
  store.setState({ trackEvaluator: testTrackEvaluator });
  return () => store.setState({ trackEvaluator: undefined });
}
