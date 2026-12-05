/**
 * Runs the timeline through scripted editing scenarios in the page itself and
 * reports frame timing, canvas draws and, where the browser exposes them, long
 * tasks and heap size.
 *
 * Everything is measured from inside the page so the same build runs
 * unchanged in Chrome, Safari and Firefox on real hardware, with no driver.
 * Input is synthetic pointer events dispatched where a real pointer would land
 * (`elementFromPoint`), so the timeline's own hit testing and handlers run.
 */

import { calculatePaddedFrustum } from "../src/viewport-utils";

/** One scenario's measurements. */
export interface StepResult {
  name: string;
  /** Wall time from the scenario's first action until it went quiet. */
  durationMs: number;
  /** Animation frames the page produced while the scenario ran. */
  frames: number;
  frameP50Ms: number;
  frameP95Ms: number;
  frameMaxMs: number;
  /** Frames that took more than twice the display's frame interval. */
  slowFrames: number;
  /** Frames in which any timeline canvas issued a draw call. */
  canvasFrames: number;
  drawCalls: number;
  /** Total long-task time, where the browser reports long tasks (Chromium). */
  longTaskMs: number | null;
  /** JS heap in use at the end of the scenario, where the browser reports it (Chromium). */
  heapMB: number | null;
  /** The page never settled within the time allowed; `durationMs` is that limit. */
  timedOut: boolean;
  /** What a scenario found that the numbers do not say, such as how drawing resumed. */
  detail: string | null;
}

/** What a scenario can report in place of the step's own timing. */
interface StepOutcome {
  durationMs?: number;
  detail?: string;
}

export interface Environment {
  build: string;
  commit: string;
  userAgent: string;
  gpu: string;
  devicePixelRatio: number;
  viewport: string;
  /** The display's frame interval, measured at rest before the run. */
  frameIntervalMs: number;
  tracks: number;
  keys: number;
  startedAt: string;
}

export interface RunResult {
  environment: Environment;
  steps: StepResult[];
  errors: string[];
}

/** What the runner needs from the page that hosts the sheet. */
export interface BenchHost {
  /** Removes the sheet from the page; resolves once it is gone. */
  unmount: () => Promise<void>;
  /** Mounts the sheet on a fresh store; resolves once the sheet reports itself ready. */
  remount: () => Promise<void>;
  /** The current store, as the sheet reads it. */
  store: () => BenchStore;
  /** The element the sheet fills; a scenario resizes it as a host's layout would. */
  sheetElement: () => HTMLElement | null;
  /** The horizontal viewport, in ms, and a way to set it. */
  viewport: { get: () => [number, number]; set: (start: number, end: number) => void };
}

/** The slice of the animation store the scenarios drive. */
export interface BenchStore {
  getState: () => {
    editorViews: Record<string, unknown>;
    updateView: (id: string, patch: { trackRender: string }) => void;
    derivedSnapshot?: {
      rows: Record<
        string,
        { computed?: { selection?: { id: string; stamp: number }[] } } | undefined
      >;
    };
    playerStore: {
      getState: () => { player: { stamp: number; duration: number; running: boolean } };
      setState: (partial: { player: Record<string, unknown> }) => void;
    };
  };
}

// --- Canvas draw counting -------------------------------------------------

const draws = { calls: 0 };
/** Every WebGL context created, so a scenario can lose and restore them. */
const contexts: { canvas: HTMLCanvasElement; gl: WebGLRenderingContext }[] = [];
const DRAW_METHODS = [
  "drawArrays",
  "drawElements",
  "drawArraysInstanced",
  "drawElementsInstanced",
  "drawRangeElements",
] as const;

/**
 * Wraps every WebGL context the page creates so each draw call is counted.
 * Installed before the sheet mounts, because three.js keeps the context it
 * gets from its first `getContext` call.
 */
export function installDrawCounter(): void {
  const proto = HTMLCanvasElement.prototype as unknown as {
    getContext: (this: HTMLCanvasElement, type: string, attrs?: unknown) => unknown;
    __benchWrapped?: boolean;
  };
  if (proto.__benchWrapped) return;
  proto.__benchWrapped = true;
  const original = proto.getContext;
  proto.getContext = function (this: HTMLCanvasElement, type: string, attrs?: unknown) {
    const context = original.call(this, type, attrs) as Record<string, unknown> | null;
    if (context && type.startsWith("webgl") && !context.__benchWrapped) {
      context.__benchWrapped = true;
      contexts.push({ canvas: this, gl: context as unknown as WebGLRenderingContext });
      for (const name of DRAW_METHODS) {
        const method = context[name];
        if (typeof method !== "function") continue;
        context[name] = function (this: unknown, ...args: unknown[]) {
          draws.calls += 1;
          return (method as (...a: unknown[]) => unknown).apply(this, args);
        };
      }
    }
    return context;
  };
}

// --- Frame sampling -------------------------------------------------------

/** Records every animation frame's time and interval, and whether a canvas drew in it. */
class FrameSampler {
  /** Each frame's timestamp and the interval that ended at it. */
  frames: { at: number; interval: number }[] = [];
  private canvasFrames = 0;
  private lastTime = 0;
  private lastDraws = 0;
  private handle = 0;
  private running = false;

  start(): void {
    this.frames = [];
    this.canvasFrames = 0;
    this.lastDraws = draws.calls;
    this.lastTime = performance.now();
    this.running = true;
    const tick = (now: number) => {
      if (!this.running) return;
      this.frames.push({ at: now, interval: now - this.lastTime });
      if (draws.calls !== this.lastDraws) {
        this.canvasFrames += 1;
        this.lastDraws = draws.calls;
      }
      this.lastTime = now;
      this.handle = requestAnimationFrame(tick);
    };
    this.handle = requestAnimationFrame(tick);
  }

  stop(): { intervals: number[]; canvasFrames: number } {
    this.running = false;
    cancelAnimationFrame(this.handle);
    return { intervals: this.frames.map((f) => f.interval), canvasFrames: this.canvasFrames };
  }
}

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

// --- Long tasks and heap --------------------------------------------------

const longTasks: { start: number; duration: number }[] = [];
const longTasksSupported =
  typeof PerformanceObserver !== "undefined" &&
  PerformanceObserver.supportedEntryTypes.includes("longtask");
if (longTasksSupported) {
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      longTasks.push({ start: entry.startTime, duration: entry.duration });
    }
  }).observe({ type: "longtask", buffered: true });
}

function heapMB(): number | null {
  const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return memory ? Math.round(memory.usedJSHeapSize / 1e6) : null;
}

// --- Synthetic pointer input ----------------------------------------------

function pointer(type: string, x: number, y: number, buttons: number): void {
  const target = document.elementFromPoint(x, y) ?? document.body;
  const init: PointerEventInit = {
    clientX: x,
    clientY: y,
    screenX: x,
    screenY: y,
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    button: type === "pointermove" ? -1 : 0,
    buttons,
  };
  target.dispatchEvent(new PointerEvent(type, init));
  if (type === "pointerup") {
    target.dispatchEvent(new MouseEvent("click", init));
  }
}

/**
 * Pointer capture needs a pointer the browser knows is down, which a synthetic
 * one is not; handlers that capture would throw and abandon the gesture.
 * Capture only redirects later events to the same element, which the scripted
 * gesture already targets, so ignoring the refusal changes nothing measured.
 */
function tolerateSyntheticCapture(): () => void {
  const proto = Element.prototype;
  const set = proto.setPointerCapture;
  const release = proto.releasePointerCapture;
  proto.setPointerCapture = function (this: Element, id: number) {
    try {
      set.call(this, id);
    } catch {
      // A synthetic pointer is never active.
    }
  };
  proto.releasePointerCapture = function (this: Element, id: number) {
    try {
      release.call(this, id);
    } catch {
      // A synthetic pointer is never active.
    }
  };
  return () => {
    proto.setPointerCapture = set;
    proto.releasePointerCapture = release;
  };
}

// --- Geometry -------------------------------------------------------------

/** The canvas the tracks draw in: the largest one on the page. */
function tracksCanvas(): DOMRect {
  const rects = [...document.querySelectorAll("canvas")].map((c) => c.getBoundingClientRect());
  const largest = rects.sort((a, b) => b.width * b.height - a.width * a.height).at(0);
  if (!largest) throw new Error("No canvas on the page");
  return largest;
}

/**
 * The vertical centre of the first track's row, read from the track list,
 * where the name is an editable field in some versions and text in others.
 */
function firstRowY(): number {
  const centre = (el: Element) => {
    const rect = el.getBoundingClientRect();
    return rect.height > 0 ? rect.top + rect.height / 2 : undefined;
  };
  for (const input of document.querySelectorAll("input")) {
    if (input.value.trim() !== "Joint 0") continue;
    const y = centre(input);
    if (y !== undefined) return y;
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.trim() !== "Joint 0" || !node.parentElement) continue;
    const y = centre(node.parentElement);
    if (y !== undefined) return y;
  }
  throw new Error("Track 'Joint 0' is not in the track list");
}

const FIRST_ROW = "default/main/track-joint-0";

/**
 * Where a stamp is drawn on the canvas. The camera pads the data viewport on
 * both sides (`calculatePaddedFrustum`), so mapping the viewport straight
 * onto the canvas's width lands off a key, by more the further it is from
 * the middle.
 */
function stampToX(stamp: number, canvas: DOMRect, viewport: [number, number]): number {
  const { left, right } = calculatePaddedFrustum(viewport, canvas.width);
  return canvas.left + ((stamp - left) / (right - left)) * canvas.width;
}

// --- The run --------------------------------------------------------------

export interface RunOptions {
  build: string;
  commit: string;
  tracks: number;
  keys: number;
  /** Scenario names to run; the rest are skipped. Opening the sheet always runs. */
  only?: string[];
  onProgress?: (message: string) => void;
}

export async function runBenchmark(host: BenchHost, options: RunOptions): Promise<RunResult> {
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => errors.push(String(event.message).slice(0, 300));
  window.addEventListener("error", onError);
  const progress = options.onProgress ?? (() => {});

  // The sheet's resting cadence, before anything happens: a frame counts as
  // work once it takes twice that, or 50 ms if that is longer. A sheet that
  // draws every frame on a slow GPU rests above 50 ms, and only its spikes are work.
  const quietLimitMs = Math.max(50, (await measureFrameInterval()) * 2);
  // The display's own cadence, measured with no sheet on the page: a sheet
  // that draws every frame would otherwise set the yardstick it is measured by.
  await host.unmount();
  const frameIntervalMs = await measureFrameInterval();
  const sampler = new FrameSampler();
  const steps: StepResult[] = [];

  const step = async (name: string, action: () => Promise<void | StepOutcome>, settle = true) => {
    if (options.only && name !== "open" && !options.only.includes(name)) return;
    progress(`Running: ${name}`);
    const longStart = longTasks.length;
    const drawStart = draws.calls;
    const t0 = performance.now();
    sampler.start();
    let outcome: void | StepOutcome = undefined;
    try {
      outcome = await action();
    } catch (error) {
      errors.push(`${name}: ${String(error).slice(0, 300)}`);
    }
    let end = performance.now();
    let timedOut = false;
    if (settle) ({ end, timedOut } = await waitForQuiet(sampler, t0, end, quietLimitMs));
    const { intervals, canvasFrames } = sampler.stop();
    const sorted = [...intervals].sort((a, b) => a - b);
    const longTaskMs = longTasksSupported
      ? Math.round(longTasks.slice(longStart).reduce((sum, t) => sum + t.duration, 0))
      : null;
    steps.push({
      name,
      durationMs: Math.round(outcome?.durationMs ?? end - t0),
      frames: intervals.length,
      frameP50Ms: round1(percentile(sorted, 50)),
      frameP95Ms: round1(percentile(sorted, 95)),
      frameMaxMs: round1(sorted.at(-1) ?? 0),
      slowFrames: intervals.filter((i) => i > frameIntervalMs * 2).length,
      canvasFrames,
      drawCalls: draws.calls - drawStart,
      longTaskMs,
      heapMB: heapMB(),
      timedOut,
      detail: outcome?.detail ?? null,
    });
    await sleep(300);
  };

  await step("open", () => host.remount());

  for (const view of ["spline", "preview", "transition", "key"]) {
    await step(`view: ${view}`, async () => {
      const state = host.store().getState();
      for (const id of Object.keys(state.editorViews)) state.updateView(id, { trackRender: view });
      await nextFrame();
    });
  }

  await step(
    "hover sweep",
    async () => {
      const canvas = tracksCanvas();
      const y = firstRowY();
      const moves = 240;
      for (let i = 0; i <= moves; i += 1) {
        pointer("pointermove", canvas.left + 20 + (i / moves) * (canvas.width - 40), y, 0);
        await nextFrame();
      }
      pointer("pointermove", canvas.left + 4, canvas.top + 4, 0);
    },
    false,
  );

  await step(
    "held drag",
    async () => {
      const restore = tolerateSyntheticCapture();
      try {
        const canvas = tracksCanvas();
        const viewport = host.viewport.get();
        const keys =
          host.store().getState().derivedSnapshot?.rows[FIRST_ROW]?.computed?.selection ?? [];
        const visible = keys.filter((k) => k.stamp > viewport[0] && k.stamp < viewport[1]);
        if (visible.length < 40)
          throw new Error(`Only ${visible.length} keys in view to drag across`);
        const from = visible[Math.floor(visible.length * 0.2)];
        const to = visible[Math.floor(visible.length * 0.2) + 30];
        const y = firstRowY();
        const x0 = stampToX(from.stamp, canvas, viewport);
        const x1 = stampToX(to.stamp, canvas, viewport);
        // Approach and rest on the key first, as a person does before pressing.
        for (let i = 8; i >= 0; i -= 1) {
          pointer("pointermove", x0 - i * 3, y, 0);
          await nextFrame();
        }
        await sleep(200);
        pointer("pointerdown", x0, y, 1);
        await nextFrame();
        const moves = 90;
        for (let i = 1; i <= moves; i += 1) {
          pointer("pointermove", x0 + ((x1 - x0) * i) / moves, y, 1);
          await nextFrame();
        }
        pointer("pointerup", x1, y, 0);
        await nextFrame();
      } finally {
        restore();
      }
    },
    true,
  );

  await step(
    "pan and zoom",
    async () => {
      const [start, end] = host.viewport.get();
      const width = end - start;
      for (let i = 1; i <= 120; i += 1) {
        const shift = (width * 0.5 * i) / 120;
        host.viewport.set(start + shift, end + shift);
        await nextFrame();
      }
      for (let i = 1; i <= 120; i += 1) {
        const scale = 1 + Math.sin((i / 120) * Math.PI) * 1.5;
        const middle = start + width;
        host.viewport.set(middle - (width * scale) / 2, middle + (width * scale) / 2);
        await nextFrame();
      }
      host.viewport.set(start, end);
      await nextFrame();
    },
    false,
  );

  await step(
    "playback",
    async () => {
      const player = host.store().getState().playerStore;
      const duration = player.getState().player.duration || 6000;
      let last = performance.now();
      let stamp = 0;
      // Advances the playhead from the frame clock, as a host's transport does.
      for (let i = 0; i < 300; i += 1) {
        const now = await nextFrame();
        stamp = (stamp + (now - last)) % duration;
        last = now;
        player.setState({ player: { ...player.getState().player, stamp, running: true } });
      }
      player.setState({ player: { ...player.getState().player, running: false } });
      await nextFrame();
    },
    false,
  );

  await step("resize", () => resizeSheet(host), false);

  await step(
    "idle 5 s",
    async () => {
      await sleep(5000);
    },
    false,
  );

  await step("gpu loss", () => loseAndRestore(), false);

  window.removeEventListener("error", onError);
  const rect = document.documentElement.getBoundingClientRect();
  return {
    environment: {
      build: options.build,
      commit: options.commit,
      userAgent: navigator.userAgent,
      gpu: gpuName(),
      devicePixelRatio: window.devicePixelRatio,
      viewport: `${Math.round(rect.width)}x${Math.round(window.innerHeight)}`,
      frameIntervalMs: round1(frameIntervalMs),
      tracks: options.tracks,
      keys: options.keys,
      startedAt: new Date().toISOString(),
    },
    steps,
    errors,
  };
}

/**
 * Narrows the sheet to 60% of its width and back, then shortens it to half
 * its height and back, one step per frame, as dragging a panel edge does.
 * Each frame it checks every canvas's drawing buffer against the size the
 * canvas shows at: a buffer that has not caught up draws the timeline
 * stretched, out of line with the track list and toolbar beside it.
 */
async function resizeSheet(host: BenchHost): Promise<StepOutcome> {
  const sheet = host.sheetElement();
  if (!sheet) return { detail: "no sheet element to resize" };
  const width = sheet.clientWidth;
  const height = sheet.clientHeight;
  const canvases = () => [...sheet.querySelectorAll("canvas")].filter((c) => c.clientWidth > 0);
  // Each canvas's buffer pixels per CSS pixel at rest, which a renderer may cap below the device's.
  const ratio = new Map(canvases().map((c) => [c, c.width / c.clientWidth]));
  let checked = 0;
  let stretched = 0;
  const check = () => {
    checked += 1;
    const off = canvases().some((c) => {
      const r = ratio.get(c) ?? window.devicePixelRatio;
      return (
        Math.abs(c.width - c.clientWidth * r) > 2 || Math.abs(c.height - c.clientHeight * r) > 2
      );
    });
    if (off) stretched += 1;
  };
  const frames = 120;
  try {
    for (let i = 1; i <= frames; i += 1) {
      sheet.style.width = `${String(width * (1 - 0.4 * Math.sin((i / frames) * Math.PI)))}px`;
      await nextFrame();
      check();
    }
    sheet.style.width = "";
    for (let i = 1; i <= frames; i += 1) {
      sheet.style.flex = `0 0 ${String(height * (1 - 0.5 * Math.sin((i / frames) * Math.PI)))}px`;
      await nextFrame();
      check();
    }
  } finally {
    sheet.style.width = "";
    sheet.style.flex = "";
  }
  await nextFrame();
  return { detail: `${String(stretched)} of ${String(checked)} frames drew a canvas stretched` };
}

/**
 * Loses every timeline WebGL context, restores them half a second later, and
 * times how long the timeline takes to draw again. A timeline that draws only
 * on change may wait for something to change before it redraws, so after two
 * seconds without a draw the pointer moves over it once.
 *
 * This is the browser's own context-loss path, the one `WEBGL_lose_context`
 * drives. It is not the same as Safari's GPU process exiting, after which the
 * browser may refuse new contexts altogether, but it is repeatable and shows
 * whether the timeline rebuilds at all.
 */
async function loseAndRestore(): Promise<StepOutcome> {
  const live = contexts.filter((c) => c.canvas.isConnected);
  const handles = live
    .map((c) => c.gl.getExtension("WEBGL_lose_context"))
    .filter((ext): ext is WEBGL_lose_context => ext !== null);
  if (handles.length === 0) return { detail: "no context could be lost" };
  for (const ext of handles) ext.loseContext();
  await sleep(500);
  for (const ext of handles) ext.restoreContext();
  const restoredAt = performance.now();
  const before = draws.calls;

  const waitForDraw = async (untilMs: number) => {
    while (performance.now() - restoredAt < untilMs) {
      await nextFrame();
      if (draws.calls !== before) return performance.now() - restoredAt;
    }
    return undefined;
  };

  const unprompted = await waitForDraw(2000);
  if (unprompted !== undefined) {
    return { durationMs: unprompted, detail: `${handles.length} contexts; redrew on its own` };
  }
  const canvas = tracksCanvas();
  pointer("pointermove", canvas.left + canvas.width / 2, canvas.top + canvas.height / 2, 0);
  const prompted = await waitForDraw(6000);
  if (prompted !== undefined) {
    return {
      durationMs: prompted,
      detail: `${handles.length} contexts; redrew only after the pointer moved`,
    };
  }
  return { durationMs: 6000, detail: `${handles.length} contexts; never redrew` };
}

/**
 * Waits until a full second after the action passes with no frame over
 * `limitMs`, or a minute runs out. Returns when the page last worked: its last
 * frame over the limit, or the action's end if that came later.
 */
async function waitForQuiet(
  sampler: FrameSampler,
  t0: number,
  actionEnd: number,
  limitMs: number,
): Promise<{ end: number; timedOut: boolean }> {
  const deadline = t0 + 60_000;
  for (;;) {
    await sleep(100);
    const now = performance.now();
    if (now > deadline) return { end: now, timedOut: true };
    const lastSpike = sampler.frames.findLast((f) => f.interval > limitMs)?.at ?? 0;
    const lastWork = Math.max(lastSpike, actionEnd);
    if (now - lastWork >= 1000) return { end: lastWork, timedOut: false };
  }
}

/** The display's frame interval: the median of a short run of frames at rest. */
async function measureFrameInterval(): Promise<number> {
  const times: number[] = [];
  let last = await nextFrame();
  for (let i = 0; i < 60; i += 1) {
    const now = await nextFrame();
    times.push(now - last);
    last = now;
  }
  times.sort((a, b) => a - b);
  return percentile(times, 50);
}

function gpuName(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    if (!gl) return "no WebGL";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info
      ? (gl.getParameter(info.UNMASKED_RENDERER_WEBGL) as string)
      : (gl.getParameter(gl.RENDERER) as string);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return name;
  } catch {
    return "unknown";
  }
}
