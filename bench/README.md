# Timeline benchmark

A page that runs the timeline through scripted editing on a dense clip and
reports how smoothly the browser kept up. It measures from inside the page, so
it runs in Chrome, Safari and Firefox on real hardware with no driver or
extension. That matters because headless and software-rendered runs say little
about the GPU work that dominates a dense timeline.

## Build and serve

```sh
scripts/build-bench.sh            # base defaults to origin/a19/integration
npx http-server bench-dist -p 8080
```

`bench-dist/` holds two copies of the same page: `prototype/` around this
checkout's timeline and `base/` around the base ref's. Its `index.html` links
both and compares their saved results. Give the script another ref to compare
against something else.

To measure one checkout alone during development:

```sh
npx vite build --config bench/vite.config.mjs   # writes bench-dist/local
```

## Running it

1. Plug the laptop in and close other heavy tabs. A battery saver can halve
   the display's frame rate, and a background tab is throttled.
2. Open a build, pick a size and press **Run**. Leave the tab in front and the
   pointer off the timeline until it says **Done**; a full run takes about a
   minute on a GPU.
3. Run the other build the same way, then open the comparison page. Results
   stay in that browser's local storage. **Copy results** on a build, or
   **Copy all results** on the comparison page, sends them to someone else.

## Running every combination on a Mac

```sh
scripts/run-bench-mac.sh
```

The script builds `bench-dist/` if it is missing, serves it with
`scripts/bench-server.mjs`, and opens each build at each size in Chrome and
then Safari, one run at a time, keeping the Mac awake. Each page posts its run
back to the server, which saves it under `bench-results/`. At the end, the
session's runs are merged into one `bench-results/combined-*.json`.
`BENCH_BROWSERS` and `BENCH_SIZES` narrow what runs. macOS asks once for
permission to let the terminal control each browser, which the script uses to
close a finished run's tab.

## Driving it from a script

`?autorun` on a build's URL starts a run three seconds after the page loads.
When it ends, `document.body.dataset.benchDone` is `"true"` and
`window.benchResult` holds the run's results, which a WebDriver or Playwright
script can read. `?report=/results` also posts the run to the server that
serves the page. `?size=large` picks 29 tracks × 300 keys, and
`?only=hover sweep,resize` runs only the named scenarios after opening.

## What each scenario does

| Scenario                               | Action                                                             | Read it as                                                       |
| -------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| open                                   | Mounts the sheet on a fresh store                                  | Busy time: until a second passes with no slow frame              |
| view: spline, preview, transition, key | Switches every view's track render                                 | The same busy time                                               |
| hover sweep                            | Moves the pointer across the first row, one move per frame         | Frame time p95                                                   |
| held drag                              | Rests on a key, presses, drags it across 30 keys and releases      | Frame time p95                                                   |
| pan and zoom                           | Pans half a viewport, then zooms out and back, one step per frame  | Frame time p95                                                   |
| playback                               | Advances the playhead from the frame clock for 300 frames          | Frame time p95                                                   |
| resize                                 | Narrows the sheet to 60% and back, then halves its height and back | Frame time p95, and frames that drew a canvas stretched          |
| idle 5 s                               | Nothing                                                            | Canvas frames: how often the timeline draws when nothing changes |
| gpu loss                               | Loses every timeline WebGL context and restores it                 | Time to the first draw after restore, and whether it took input  |

A frame counts as slow for the busy time when it takes over twice the sheet's
own resting frame, measured before the run, or 50 ms if that is longer. A
sheet that draws every frame on a slow GPU rests above 50 ms, so only its
spikes count. A step that never settles is cut off after a minute and marked.

Each row also reports frames, slow frames (over twice the display's interval),
canvas frames (frames in which any timeline canvas drew), draw calls, and, in
Chromium only, long-task time and JS heap.

## Limits

- Input is synthetic pointer events dispatched where a real pointer would
  land, so the timeline's own hit testing and handlers run. Pointer capture
  is not available to a synthetic pointer; the page ignores that refusal
  while a gesture runs.
- Each build draws as it ships. The base timeline draws every frame and the
  prototype only when something changes, so idle and playback differ by
  design.
- The GPU-loss scenario uses the browser's own context-loss path
  (`WEBGL_lose_context`). Safari's GPU process exiting can go further and
  refuse new contexts for the rest of the page, which no page can reproduce.
- GPU memory is not measured here. Safari's Web Inspector (Timelines,
  Memory) and Chrome's task manager give it by hand.
