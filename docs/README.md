# @semio/timeline-editor Documentation

`@semio/timeline-editor` provides the shared timeline, selection, and gesture system used by Studio and Storybook demos.

This README is the source of truth for package architecture and current behavior. Keep short-lived implementation notes in PRs or issues.

## Package Anatomy

| Path                                  | Purpose                                                                       |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| `src/index.tsx`                       | Public package entry point and exports.                                       |
| `src/store.ts` / `src/store-types.ts` | Zustand store wiring, canonical data model, and actions.                      |
| `src/actions/`                        | Immer reducers for animation, track, keypoint, selection, and drag mutations. |
| `src/functions/`                      | Pure helpers for derivation, curves, drag math, and transforms.               |
| `src/subscriptions/`                  | Derived-state orchestration and store subscriptions.                          |
| `src/components/`                     | Timeline UI, controls, and canvas renderers.                                  |
| `src/hooks/`                          | Store selectors, gesture hooks, and rendering hooks.                          |
| `src/types/`                          | Data + utility types used across the package.                                 |
| `src/test-fixtures/`                  | Shared fixtures for tests and stories.                                        |
| `src/tests/`                          | Vitest coverage for reducers and derived behavior.                            |

## Architecture Snapshot

- Canonical state is `AnimationData`; render-facing state is published through `derivedSnapshot` with a monotonic `version`.
- Drag workflows stage preview state in `dragState` and commit through dedicated drag actions.
- Selection is keyed by track/keypoint references and consumed by both controls and canvas renderers.
- Track values and velocities are keyed with `buildTrackKey(namespaceId, instanceId, trackId)` in derived outputs.
- Keep complex derivation in `src/functions`/`src/subscriptions`, not inline inside components.

## Rendering Notes

- `AnimationSheet` composes controls + canvas and is the primary consumer-facing editor surface.
- `canvas-sheet/` owns marker/segment/handle rendering and gesture-driven interactions.
- The three canvases draw on demand by default (`frameloop="demand"`), so an idle sheet draws nothing and requests no animation frames. The timeline keeps its own setting, apart from `@semio/utils`' shared one, so a host's other canvases are unaffected: `setTimelineFrameloop(CanvasFrameloop.Always)` draws every frame, and `setTimelineFrameloop(undefined)` follows the shared setting. See [Drawing on demand](#drawing-on-demand).
- [`bench/`](../bench/) is a benchmark page that measures the timeline from inside the browser, so it runs in Chrome and Safari on real GPUs; `scripts/build-bench.sh` builds it around this checkout and a base ref for comparison. See its [README](../bench/README.md).
- Storybook stories live in [`stories/`](../stories/). Run `npm run storybook` from the package root for port 6008, or `npm run build-storybook` for a static site. In Studio, `npx turbo run storybook --filter=@semio/timeline-editor` from Studio's root builds workspace dependencies first.

### Drawing on demand

R3F draws a demand canvas when a three.js object's React props change, and at
no other time. Anything that changes what a canvas shows outside React asks for
the frame itself, through `canvas-sheet/shared/redraw.ts`:

- `<RedrawOnChange />`, inside each canvas, redraws it on any change to the
  animation store or its player (playback, scrubbing, selection, drag previews
  and the host's writes, however they arrive) and registers the canvas so that
  the viewport's shared motion values (pan, zoom, vertical scroll, the spline
  camera, edge scroll) redraw all three. It also redraws its canvas when the
  browser restores a lost WebGL context: the loss discards the last frame, and
  without a change to prompt one the canvas would stay blank.
- `useCanvasMotionValueEvent` replaces motion's `useMotionValueEvent` inside the
  canvases and redraws after each change, so springs, tweens and the view-switch
  morph draw until they settle. ESLint bars motion's own hook in `canvas-sheet/`
  and `use-diagonal-material`. A raw `.on("change")` there calls `invalidate()`.
- A `useFrame` that animates by itself (the batched row's backdrop spring) calls
  `invalidate()` while it moves. A `useFrame` that only follows the camera needs
  nothing: it runs in every frame something else asked for.
- `requestTimelineRedraw()` is for a host changing what the timeline draws by a
  path the timeline cannot observe. It asks only the timeline's canvases; R3F's
  global `invalidate()` would also draw the host's other canvases.

A motion value notifies only when its value changes, so a `useFrame` that
rewrites the same number every frame does not keep a canvas drawing. One that
writes a new object or array every frame would; keep such writes out of
values a canvas subscribes to. `src/tests/canvas-redraw.test.tsx` covers the
redraw sources.

Paused key controls subscribe to the current frame, follower state and adjacent
navigation times, rather than the raw playhead stamp. Scrubbing between keys
does not render a strip whose outputs stay the same; reaching or leaving a key,
follower key or follower span updates the affected strips. During playback the
disabled strips retain their running-clock gate. Event handlers read live time
and current derived data when invoked, and value readouts independently subscribe
to actual value changes through `useTrackValue`.

`src/tests/playhead-render-cost.test.tsx` measures component renders across the
shared 31-row fixture. Twenty paused moves between unchanged key states produce
zero key-control renders (620 before the output subscription), while changing
readouts continue updating. This is React render-count evidence, not a browser
frame-time or GPU benchmark.

Timeline curves, key/handle lines and `MotionCubicBezierLine` use the internal
`TimelineLine` primitive: connected, single-colour lines with the existing style,
pointer and ref contracts. Its line and material live until unmount; each edit
replaces and disposes only geometry, recomputes line distances and invalidates a
demand canvas. Material cleanup is independent of geometry cleanup, avoiding the
installed Drei `Line` cleanup path that disposes its material on every geometry
replacement. `src/tests/timeline-line-lifetime.test.tsx` verifies 20 geometry edits
dispose 20 old geometries and zero materials, and unmount disposes the final
geometry and the material once. Shader link counts and GPU frame times have not
been measured.

## Rows with many keys

A key drawn as a key of its own is a `DataPoint`: a component with pointer
handling, drag gestures, a context menu and, in the Preview and Transition views,
a stamp line. Each segment to its neighbour is a `TransitionSegment`: a curve
line, a wider hit line and, in those views, a fill. A row keyed at every frame of
a recorded clip (motion data, a tracked take) has hundreds of each, and mounting
them all stalls the page for seconds.

A row of at most `ROW_KEYS_DRAWN_ONE_BY_ONE` (64) keys draws every key and
segment as a component of its own. A longer row is drawn by
`canvas-sheet/batched-row.tsx`, and looks exactly as it would drawn one by one:

- **The look is drawn as batches.** The hexagons are one instanced mesh, the
  stamp lines one line set per colour, the curve one line per run of segments
  that meet end to start, and the area under it one mesh. Every rule that decides
  a key's or segment's look at rest is in `functions/batched-row-data.ts`, written
  from `DataPoint`'s and `TransitionSegment`'s, and `canvas-sheet/utils/key-look.ts`
  holds the colours both draw from. Change a rule in one place and change it in
  the other. The view-switch morph and the selected backdrop's spring are
  replayed on the batch.
- **Interaction is the real components.** An invisible plane across the row
  follows the pointer along it. The keys within
  `PROMOTE_RADIUS_PX` (12 px) of it, at most `PROMOTE_CAP` (24), are mounted as
  `DataPoint`s and leave the batch's mesh, since hover recolours them. The
  segments within that distance are mounted as `TransitionSegment`s drawing only
  their hit line (`hitOnly`), since the batch's curve already matches them,
  emphasis included. Hover, drag, menus, clicks and notes therefore behave as
  they do on a short row, because they are the same code.
- **Promotion holds while a button is down and through a drag**, and the
  dragged key (the drag state's `anchorFrameId`) stays mounted wherever it
  moves, by id, so the component holding the gesture and its pointer capture is
  never unmounted. The promoted keys share one instanced mesh whose key does not
  change with their count (`stableInstances`), so keys coming and going near the
  pointer never remount the one under it.
- **A press that reaches a key before its component does is replayed.** A tap
  on a touch screen or with a pen has no pointer move before it, and a pointer
  that jumps and presses at once mounts the key in the same frame; a newly
  mounted key takes the pointer only from the next frame. The row's plane sits
  behind the row's data, so it gets only the presses no key took; one that lands
  on a key's hexagon is held, with the events after it, and dispatched again
  once the key has been drawn.

A row's keys are drawn this way at every zoom, so nothing appears or disappears
as the view zooms. Spline handles are drawn as on any row.

Each key's own lookups go through `functions/row-key-index.ts`, one index per
row list shared by all its keys: a lookup that scanned the row cost the row the
square of its key count on every store change. `useAltKeyPressed` serves every
component from one pair of window listeners for the same reason.

## Wheel and pinch input

`PanZoomControls` (`src/components/controls/pan-zoom-controls.tsx`) owns wheel and
pinch input on all three canvases. Its `onWheel` handles every wheel event, including
a trackpad pinch that Chromium delivers as a ctrlKey wheel, and calls
`preventDefault()` on every ctrlKey wheel it receives, so the browser does not zoom
the page over an enabled canvas. The tracks canvas disables its controls during a
box select, and a ctrlKey wheel then reaches the browser. The pinch handler is not
bound to wheel events (`pinchOnWheel: false`), so no event is handled twice; it
handles Safari's gesture events and touchscreens.

| Input                                | Spline mode                                                                      | Other modes     |
| ------------------------------------ | -------------------------------------------------------------------------------- | --------------- |
| Wheel, vertical (tracks canvas only) | Pan the value axis                                                               | Scroll the rows |
| Shift+wheel, or a horizontal swipe   | Pan time                                                                         | Pan time        |
| Ctrl/Cmd+wheel                       | Zoom the value axis                                                              | Zoom time       |
| Ctrl/Cmd+Shift+wheel                 | Zoom time                                                                        | Zoom time       |
| Pinch                                | Zoom both axes; two fingers on a touchscreen zoom the axis they are spread along | Zoom time       |

Rates come from `src/functions/wheel-input.ts`:

- **Zoom.** Every input zooms in proportion to its delta, so a stream zooms the same
  however the browser splits or coalesces it. A mouse wheel notch zooms 1.1× per
  notch's worth of delta (100px, 3 lines or 1 page); a mouse set to scroll further per
  notch zooms further too. Continuous input (a pinch, a trackpad scroll) zooms by
  `exp(-delta / 100)`, which inverts Chromium's pinch encoding
  (`deltaY = -100 · ln(scale)`), so a pinch tracks the fingers. Updates are never
  dropped for being small. A gesture, touch or
  pointer pinch zooms each update by its ratio to the previous one, carried in
  use-gesture's per-gesture `memo`; `first` and `last` are stale on the
  below-threshold updates that `triggerAllEvents` delivers, a gesture's start
  included. A touchscreen pinch's axis comes from use-gesture's finger angle (`da`),
  since pointer events carry no `touches`.
- **Pan.** Vertical scroll damps a notch by `panSpeed` and takes continuous input 1:1.
  Horizontal pan applies `panSpeed` to every input.

Each handler reads the event's own delta, never use-gesture's `delta`, which is the
difference of offsets accumulated over the canvas's life and loses a notch's exact
integer value after any trackpad input.

A wheel event's `ctrlKey` is set both for Ctrl+wheel and for a Chromium trackpad
pinch, so `useControlKeyHeld` (`src/hooks/use-control-key-held.ts`) follows the
physical Control key from the page's key and pointer events, as three.js's
`OrbitControls` does, and a ctrlKey wheel reads as a pinch only while Control is not
held. Losing window focus clears it.

`isLikelyMouseWheel` tells a notch from continuous input per event, by its size and
integer value, which leaves these misreadings:

- Chromium on macOS reports a mouse wheel in accelerated fractional pixels, so a Mac
  mouse reads as continuous input: its vertical scroll is not damped, and its zoom
  follows the accelerated distance at the pinch rate.
- Integer deltas either side of 50px change zoom rate between events. A trackpad's
  deltas are fractional, so it never reads as notches.
- A Control press the page never sees, with no key or pointer event since, leaves a
  continuous Ctrl+wheel reading as a pinch.

## Playback speed controls

`PlaybackSettings` offers 0.1×, 0.5×, 1×, 1.5× and 2× playback, from
`PLAYBACK_SPEED_OPTIONS` (`src/components/playback-speed-options.ts`). Each option's
value is the string form of the store's multiplier, so the select matches it with
`speed.toString()`. Each speed shows its multiplier glyph, `playback-<rate>` from
`animationIconRegistry`; the key keeps one decimal (`playback-1.0`) while the
value does not (`"1"`).

## Clip document and persistence

Studio reads formats 1, 2 and 3 and writes format 2 through
`writeAnimationForStorage`. `readStoredAnimation` validates required fields and
units before conversion; format 3 requires safe-integer `timeNs` and `dtNs`, finite
`dv`, and scalar values of one kind per track. Formats 1 and 2 require a defined
value (composites remain valid) and finite x/y handles or named transitions, with
legacy optional transition metadata preserved. A v3 `stamp` or x/y handle and a
v1/v2 `timeNs` or nanosecond handle are refused. Duplicate track ids are refused
in every format, and a track's optional `inputKey` must be a string in every
format. Unknown versions are refused before tracks are read.
The `@semio/timeline-editor/format` entry point exposes the codec without loading the UI.

`StoredAnimation` is the embedded millisecond model; `PersistedAnimation` describes
format 3 with optional `defaultViewportExtentNs` and no stored length.
`writeStoredAnimation` writes format 3, rounding stamps and handle time deltas to
nanoseconds, throwing for unsafe integer conversions or invalid content rather
than emitting unreadable documents or omitting handles. Switching the save boundary
to it is a one-line change once clients that read format 3 are in production.
Composite tracks with known schemas are
flattened by `migrateAnimationData`; unresolved composites save in format 2.
Both asset save hooks use the save boundary through `toAssetUploadBytes` in core.
`clipDocument` prepares a playable clip whose `lengthNs` follows
`resolveAnimationDuration`: content end, viewport hint or one second, whichever
is latest. Device conversion resolves the whole animation before filtering tracks.
Engine clip encoding and track evaluation preserve fractional handle nanoseconds
for exact v2 curves. Track evaluation and effective-motion export need no engine
clip length.

## A track on an input beyond the model

A track animates an animatable of the entity's model, `animatableId`, or an
input the entity's runtime declares beyond the model, which `inputKey` names by
its key (`fan.target_value`, `speaker/gain`). Such a track's `animatableId` is
`runtimeInputId(inputKey)` (`@semio/data`), the id under which the host keeps
the input's record among the animatables, so its rows, curves and controls are
an animatable's; `createTrack` sets `inputKey` for a track created on such an
id. It plays on an entity whose runtime declares the key, and nowhere else.

It is stored as every track is, in the animation's content (`StoredAnimation`,
the JSON an animation asset saves), with `inputKey` one more optional field;
the rest of the shape is unchanged, and no Firestore document or rule reads
tracks. A client that does not know the field reads the track as one on an
animatable its model lacks, as after a model update removed one: it lists the
track, draws and plays none of it, and keeps the field when it saves the
animation, since a track is stored whole.

## Exact curves

The host injects `store.trackEvaluator`. Studio supplies `@semio/studio-arora`'s
`CompiledTrack`; tests and stories use `testTrackEvaluator`, a test-only resolver
with 64-step bisection. `trackCurve(track, evaluator)` compiles `clipTrackJson(track)`
once per content and evaluator, with up to 512 entries; eviction frees the compiled
curve. Tracks hold their endpoint values before and after their keypoints, including
negative clip-local times. A track curve has no animation duration.

Rows sample all their value segments in one values batch. Violations batch values
and exact velocities at 10 ms world intervals. Endpoint differences also detect a
velocity violation across an interval whose sampled velocities are held values:
its average speed proves some velocity within that interval exceeds the limit.
The instance timescale multiplies local velocities into world velocities. Derived
snapshots and readouts use exact values and velocities; insertion uses the same
compiled curve. Without an evaluator, values and violations are absent, rendering
uses authored Béziers, and insertion preserves its containing segment with a de Casteljau split.
Numeric splits use effective control points and the host's inserted value. Adjacent
inferred handles re-resolve when the inserted key changes their neighbouring key.

Handle pointer time is mapped through `xInverse` into local time before storing
its delta. Thus a timeline delta is multiplied by the instance timescale and value
deltas keep their units. The component and drag-start inference judge pairing in
screen units; `handlePointerDelta` and `handlesWithinSnapTolerance` provide the pure
math exercised by action-level round-trip tests.

## Computed value rows

The optional `AnimationData.computedRows` list declares numeric rows supplied by
the host. The editor creates `SourceRow.kind = "computed"` rows with empty `data`:
they have no animation, track, authored key, selectable key, or edit gesture.
`ComputedValueRow` and `computedRowId` are exported from the package root.

```ts
import { computedRowId, setHostCurves } from "@semio/timeline-editor";

store.setState({
  computedRows: [{ id: "head/sent", name: "Head sent", color: "#3e8ed0" }],
});
setHostCurves(
  new Map([
    [
      computedRowId("head/sent"),
      {
        trace: [
          [0, 0.1],
          [500, 0.4],
          [1000, 0.2],
        ],
      },
    ],
  ]),
);
```

Ids in `computedRows` must be unique and stable. `computedRowId(id)` adds the
reserved `computed:` prefix; use its result for the `HostCurve` map and for a
view's `hiddenSourceTrackIds`. Keep ordinary source ids out of that reserved
namespace. `hostCurveFor(rowId)` reads the current host curve outside a render;
it returns `undefined` for a missing row. `setHostCurves` replaces the complete
global host-curve map, including
curves on authored rows; combine all entries in one call and replace the map and
changed curve objects when data changes. Clear the map when its host unmounts.
The editor does not infer leading levels, run a solver, or write computed samples.

A computed trace's stamps are **timeline/world milliseconds**, already transformed
by the host from any animation instance time. Values are numeric host units.
Samples connect linearly in their supplied order: the host chooses sampling rate
and ordering. Non-finite stamps or values break the line; fewer than two contiguous
finite samples draw no line. Each computed row scales to its own finite sample
range; an empty range is safe and a constant trace is centered. As with existing
host traces, key/transition views normalize the curve's shape, while preview and
spline views draw values. Computed traces do not join the authored tracks' uniform
value axis or minimap, and they do not extend playback duration or fit-to-content;
the host supplies an appropriate timeline viewport and transport duration.

Rows append after the authored hierarchy, independently of group collapse.
`visible: false` hides a row in every view, each view can hide it by its row id,
and text filtering matches its id/name. Replace `computedRows` with `[]` to remove
all computed rows; their samples can then be removed from the host-curve map.
The sidebar shows the host label and "Read Only", with no rename, key, or property
controls. Only `HostCurve.trace` is drawn on this row kind; `followerKeys`, notes
and unused/follow spans remain decorations of authored rows.

Computed definitions and samples never enter animation saves, effective-motion
export, key selection, playback evaluation or undo history. Any persistence of
these host-owned values is a separate host decision.

## Meta curves

`metaCurves` holds values the host derived from tracks, by track id
(`MetaCurve`: `timesMs` and `values` in the track's clip-local time). The host
writes it with `setState`; the editor only reads it. A single-track row in
spline mode draws its track's entry as a line on the row's value axis, through
the row's instance transform (`MetaCurveLine`).

A host that derives on edits follows `tracks`: a keyframe or handle drag holds
its preview in `dragState` and writes `tracks` once, when it is committed, so a
drag changes `tracks` on release only and a cancelled drag not at all.

## Host violations

`hostViolations` holds violations a host computed, by track key
(`namespace/instance/track`, `buildTrackKey`). A key present there, even with
an empty list, is a track the host checks: the editor runs none of its own
checks on it and shows the host's violations, in the stored tracks and in a
drag's preview alike. The host keeps the field in step with both: with the
tracks when an edit is committed, and with the drag's preview tracks while a
drag is in progress. Every other track keeps the editor's own checks (bounds,
velocity, rate).

The kinds only a host reports are `Acceleration`, `Jerk`, `Torque` and
`Reach`; `Reach` is about a rig target, not a track's values, so it is in
`VIOLATION_TYPES` (the Types menu's list) but not `TRACK_VIOLATION_TYPES`. A host
violation can carry its `detail`: the worst value in its range, when it
occurs, and the limit it broke.

`hostEntityViolations` holds violations of an entity as a whole, by namespace
id, where no track applies: a robot's joint that no track moves breaking its
torque limit while the robot's other joints move. Such a violation names no
track or instance, names what broke in `subject`, and its stamps are the
timeline's own rather than an instance's. A namespace present there is an
entity the host checks as a whole, and it always has its entity's row, even as
the only entity, so its own violations have somewhere to sit and its rows keep
their place as violations come and go. They show on the entity's row and the
timeline's row, in the popover under their subject's name, and in
`violationEntries` under the entity's row.

An entity's violation about some of its controls names the host control group
that holds them in `group`, with the instance whose rows show it: a rig whose
solved pose falls short of its target (`Reach`) names the target's group. It
then also sits on that group's row and every row above it (`groupHolders`, by
`parentId`), as a track's violation sits on every row holding its track, so a
marker on a parent row always leads to a child showing the same violation. A
group draws a row only where the instance's animation keys one of its
controls; for one that draws none, the closest group enclosing it in
`controlGroups` that draws one takes its place, since it holds every control
the group does. With none, the violation stays on the entity's row and the
timeline's.

Selected Tracks shows an entity's own violations only
while the entity's row is the selection's anchor (`violationSelection`): an
animation's tracks keep their ids on every entity it plays on, so the anchor,
not the selected tracks, tells which entity is selected.

A row draws its bands in its own time: its one instance's, or the timeline's
when it holds several instances or is an entity's row. Each violation is
placed through the timeline (`violationWorldRange`) into the row's time, so a
band on a row over several instances sits where its instance plays it.

## Violation ids

A violation keeps its id while it moves, so a reader holding one — the
inspector's selection — keeps holding it while a key is dragged. When a track
is checked again, each violation takes the id of the previous one of the same
instance, track and kind whose range it overlaps (`withStableIds`), and is the
very same object when nothing about it changed; a drag's preview keeps the ids
of the stored track's violations it continues. The derived orchestrator keeps
its coalesced write, async provider subscription and unchanged-row reuse paths.
Its default `FeedbackProvider` caches checks by track identity, duration,
timescale, animatable and evaluator; direct snapshot builds may share a
`ViolationCache`. A selection or view change checks no unchanged track again.
Host violation arrays override provider checks, including empty arrays, while
entity feedback changes invalidate reused rows. Violations keep their original
instance-local stamps for the inspector; only the band's intervals are placed
into row time. A host gives its own violations stable ids with `withStableIds`.

## Testing Notes

- Prefer action-level and function-level coverage for gesture-heavy behavior.
- Reuse `src/test-fixtures` so tests and Storybook scenarios stay aligned.
- For UI flows that are hard to test in Vitest browser mode (three.js / react-three/fiber), validate behavior through store action tests and document manual QA in PR notes.

## Editor MVP Checklist

Current status snapshot:

- [x] Correct interpolation methods (cubic-bezier + transition settings)
- [ ] Full handle support
  - [x] Handles on Bezier curves
  - [ ] Hotkey to reset handles to flat
  - [x] Key addition in mid-transitions (use a tangent calculation)
- [ ] Selection
  - [x] Single selection
  - [x] Multi selection (Shift + Click, CTRL + Click)
  - [ ] Box selection (Click + Drag) (?)
- [ ] Move selected keyframes (Click + Drag)
  - [x] Click + Drag
  - [ ] Mode switching with T or G keys (plus X/Y)
- [ ] Cut/Copy/Paste keyframes (CTRL + X, CTRL + C, CTRL + V)
- [ ] Locking specific tracks/splines
- [ ] Show/Hide of individual tracks (specific visual depending on TrackRender mode)
- [ ] Scaling when multiple keyframes are selected (with S keybinding)

## Icons

`animationIconRegistry` (`src/icons/registry.ts`) is the second of three registry
layers. An `IconProvider` composes it over `@semio/ui`'s default registry with
no overlapping keys. The editor owns its 41 timeline glyph keys and exports their
components and prop types from `src/icons/glyphs.ts`, including `KeyIcon` and
`IconHandleIndicator`. Local glyphs use ui's public `GlyphProps`; the internal
`createGlyph` helper provides the shared SVG canvas. `IconKey` and every handle
indicator variant forward native SVG props, merge caller classes and styles, and
support `mirrored` and `alt` titles (falling back to `title` when `alt` is absent).
Their own options are consumed before native props reach the SVG. The package requires
`@semio/ui ^0.6.0`. Its registry also provides:
editor actions (`edit`, `menu`, `settings`, `delete`, `cut`, `paste`), playback
(`playback-*`), data types (`data-*`), units (`unit-*`), timeline views (`view-*`)
and easing (`transition-*`). Studio adds its own keys on top without redefining
these. A standalone consumer supplies `animationIconRegistry` through
`IconProvider` to render the same editor artwork as Studio. Shared roles such as `add`, `copy` and
`remove` come from `@semio/ui`. How keys resolve and how a consumer overrides one is
in the [UI icon registry guide](https://github.com/semio-ai/semio-ui/blob/main/docs/icon-registry.md).

Conventions the registry encodes:

- Actions and states are separate keys: `mute`, `hide` and `unlock` are verbs;
  `state-muted`, `state-hidden` and `state-locked` describe the current value, and
  each can be restyled without the other.
- Start and end bound glyphs carry their own orientation: `playback-seek-start-bounds`
  and `move-player-start-bounds` are the end-bound artwork turned half a turn, composed
  with any transform or `mirrored` the caller passes, so call sites do not flip them.
- Deprecated keys stay registered with the key to use instead: `speed-slow`,
  `speed-normal`, `speed-fast` and `speed-fastest` resolve to `playback-0.5`,
  `playback-1.0`, `playback-1.5` and `playback-2.0`.

The registry uses `@solar-icons/react-perf` components directly, which is why that
package is a dependency here. Solar artwork is by 480 Design under CC BY 4.0; this
package's `NOTICE` carries the attributions for local artwork and glyphs it
renders through `@semio/ui`. Registry ownership and glyph prop contracts are
covered by `src/tests/icon-ownership.test.tsx` and
`src/tests/glyph-contract.test.tsx`.

## Shared animatable control properties

`AnimatableControl` and its group rows honor `preferences.controlStripMode`, the
same preference as timeline rows. `ControlStripModeToggle` is shared by the editor
and hosts. A host may supply `propertyControls` (the `TrackPropertiesStrip` props)
for direct controls or groups mixing tracked and trackless children; track-backed
rows otherwise retain the editor's source-flag actions.

`AnimatableControlList` accepts `sourceNamespaceId` and `sourceInstanceId` to scope
backing rows explicitly. Passing `sourceInstanceId={null}` excludes all track
associations, including group rows. Without an explicit scope, the list retains
its selection-based behavior. These options keep host-specific entity identity
resolution outside the animation package.

Host-provided property state and callbacks also drive track-row and mixed-group
context menus. A namespace scope without an instance scope includes that
namespace's instances; `sourceInstanceId={null}` explicitly selects direct controls.

## Stored animation compatibility

`classifyAnimationFormat` recognizes absent/1 as normalized v1, 2 as millisecond
v2, and 3 as the current nanosecond format. Every other version is unreadable.
`readStoredAnimation` validates content before conversion; `addAnimation`,
composite migration and the fixture loader use this reader.
`migrateToMillisecondStamps` rescales v1 stamps, preserves v2 content and delegates
v3 conversion to the reader. Its guard also refuses v1 keypoints without numeric
stamps so direct migration cannot invent times. The shared core asset parser
applies the same version and structural checks to persisted bytes. A numeric
version above 3 asks the person to reload Studio. Refused content must not enter the editable
store or a save payload, including when it replaces already-loaded content.

The [engine reference](../conformance/README.md) records exact values and world
velocities for the fixture animations and dedicated semantic cases. Regenerate it
with `npm run conformance:generate --workspace=@semio/timeline-editor` from the root.

## Host physics rate declarations

Composite migration and normalization preserve optional numeric `acceleration`
and `jerk` limits alongside `min`, `max` and `velocity`. The physics host already
supplies these fields, while the standalone lockfile installs `@semio/data 0.1.0`,
whose declarations only name the earlier limits. Local typed intersections keep
this additive pass-through precise until the producer publishes the declarations;
they do not change the package dependency or impose new limits on legacy values.

## Host key actions and insertion slopes

The editable key marker context menu can invoke `setFollowerKeyHandler` with
its row, entries and marker world stamp, sharing the follower-circle contract.
The host decides the lead; the editor does not infer a level policy.
`setNewHandleSlopeProvider` supplies value units per clip-local second for each
side of a numeric key inserted through `insertKeypointAtWorldStamp`. Finite
slopes become explicit handle value deltas using local millisecond offsets;
missing providers, declined or non-finite slopes, and sides without a numeric
neighbor preserve the insertion's existing transition. See the package README
for the public contract and preview behavior.
