import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import useMeasure from "react-use-measure";
import {
  AnimationSheet,
  AnimationContext,
  animationIconRegistry,
  createDenseAnimationStore,
  type AnimationStore,
} from "@semio/timeline-editor";
import { IconProvider } from "@semio/ui";
import { createValuesStore, DataStoreContext, valuesDataStore } from "@semio/data";
import { setViewport, viewportMotion } from "../src/viewport-state";
import fontUrl from "./fonts/roboto-regular.ttf?url";
import { installDrawCounter, runBenchmark, type RunResult, type BenchStore } from "./runner";
import "./styles.css";

// Before the sheet mounts: three.js keeps the context its first `getContext` returns.
installDrawCounter();

const BUILD = (import.meta.env.VITE_BENCH_BUILD as string | undefined) ?? "local";
const COMMIT = (import.meta.env.VITE_BENCH_COMMIT as string | undefined) ?? "unknown";
const STORAGE_KEY = "timeline-bench:results";
const params = new URLSearchParams(window.location.search);

const SIZES = [
  { label: "8 tracks × 120 keys", tracks: 8, keys: 120 },
  { label: "29 tracks × 300 keys", tracks: 29, keys: 300 },
] as const;

// A font served with the page, as a host serves its own, so the canvas text
// needs no font CDN and draws alike everywhere.
const FONTS = {
  mono: new URL(fontUrl, document.baseURI).href,
  ui: new URL(fontUrl, document.baseURI).href,
};

function Bench(): ReactNode {
  const [sizeIndex, setSizeIndex] = useState(() => (params.get("size") === "large" ? 1 : 0));
  const size = SIZES[sizeIndex];
  const [mount, setMount] = useState(0);
  const [status, setStatus] = useState("Ready. Keep this tab in front while it runs.");
  const [result, setResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [shown, setShown] = useState(true);
  const storeRef = useRef<AnimationStore | null>(null);
  const mountedRef = useRef<(() => void) | null>(null);

  const store = useMemo(() => {
    const created = createDenseAnimationStore({ tracks: size.tracks, keysPerTrack: size.keys });
    storeRef.current = created;
    // Exposed for scripts that check what a run did to the data.
    (window as unknown as { timelineStore?: AnimationStore }).timelineStore = created;
    return created;
    // A new mount number is a fresh store, so every run starts from the same data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, mount]);

  const onSheetMounted = useCallback(() => {
    mountedRef.current?.();
    mountedRef.current = null;
  }, []);

  const run = useCallback(async () => {
    setRunning(true);
    setResult(null);
    const outcome = await runBenchmark(
      {
        unmount: () =>
          new Promise<void>((resolve) => {
            setShown(false);
            requestAnimationFrame(() => resolve());
          }),
        remount: () =>
          new Promise<void>((resolve) => {
            mountedRef.current = resolve;
            setMount((n) => n + 1);
            setShown(true);
          }),
        store: () => storeRef.current as unknown as BenchStore,
        sheetElement: () => document.querySelector<HTMLElement>("[data-bench-sheet]"),
        viewport: { get: () => viewportMotion.get(), set: setViewport },
      },
      {
        build: BUILD,
        commit: COMMIT,
        tracks: size.tracks,
        keys: size.keys,
        // `?only=hover sweep,gpu loss` runs just those scenarios, for checking one change.
        only: params
          .get("only")
          ?.split(",")
          .map((name) => name.trim()),
        onProgress: setStatus,
      },
    );
    saveResult(outcome);
    setResult(outcome);
    setStatus("Done. Results are saved in this browser; the comparison page lists them.");
    setRunning(false);
    // For a script driving the page: the run's results, and a marker it can wait for.
    (window as unknown as { benchResult?: RunResult }).benchResult = outcome;
    // `?report=/results` posts the run to the server that serves the page, so
    // a script can collect runs from browsers it does not drive.
    const report = params.get("report");
    if (report) {
      await fetch(report, { method: "POST", body: JSON.stringify(outcome) }).catch(() => {
        setStatus("Done, but the results could not be posted; use Copy results.");
      });
    }
    document.body.dataset.benchDone = "true";
  }, [size]);

  // `?autorun` starts a run once the page has rested, so a script can drive
  // the page in a browser it cannot click in.
  useEffect(() => {
    if (!params.has("autorun")) return;
    const timer = setTimeout(() => void run(), 3000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="bench">
      <header className="bench-bar">
        <strong>Timeline benchmark</strong>
        <span className="bench-build">
          {BUILD} · {COMMIT.slice(0, 8)}
        </span>
        <select
          value={sizeIndex}
          disabled={running}
          onChange={(event) => setSizeIndex(Number(event.target.value))}
        >
          {SIZES.map((s, i) => (
            <option key={s.label} value={i}>
              {s.label}
            </option>
          ))}
        </select>
        <button type="button" disabled={running} onClick={() => void run()}>
          Run
        </button>
        <span className="bench-status">{status}</span>
        {result && (
          <button
            type="button"
            onClick={() =>
              navigator.clipboard.writeText(JSON.stringify(result, null, 2)).then(
                () => setStatus("Results copied."),
                () => setStatus("Copying was refused; select the table instead."),
              )
            }
          >
            Copy results
          </button>
        )}
        <a href="../index.html">Compare builds</a>
      </header>
      {result && <ResultTable result={result} />}
      {shown ? (
        <Sheet
          key={`${String(sizeIndex)}-${String(mount)}`}
          store={store}
          onReady={onSheetMounted}
        />
      ) : (
        <div className="bench-sheet" />
      )}
    </div>
  );
}

/**
 * Keeps the run where the comparison page reads it. Storage can be missing or
 * refuse access, as in a sandboxed frame; the run's table and Copy button
 * still work without it.
 */
function saveResult(result: RunResult): void {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as RunResult[];
    saved.push(result);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved.slice(-50)));
  } catch {
    // No storage: the results stay on this page only.
  }
}

function Sheet({ store, onReady }: { store: AnimationStore; onReady: () => void }): ReactNode {
  const [ref, bounds] = useMeasure();
  const values = useMemo(() => valuesDataStore(createValuesStore()), []);
  const hostRef = useRef<HTMLDivElement | null>(null);
  // Ready once the sheet marks itself so, after its fonts load and its
  // canvases mount; the open scenario's work starts there, not at React's mount.
  useEffect(() => {
    let handle = 0;
    const check = () => {
      if (hostRef.current?.querySelector("[data-sheet-ready] canvas")) onReady();
      else handle = requestAnimationFrame(check);
    };
    check();
    return () => cancelAnimationFrame(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <DataStoreContext.Provider value={values}>
      <AnimationContext.Provider value={store}>
        <div
          ref={(el) => {
            ref(el);
            hostRef.current = el;
          }}
          className="bench-sheet"
          data-bench-sheet=""
        >
          <AnimationSheet fonts={FONTS} height={bounds.height > 0 ? bounds.height : 600} />
        </div>
      </AnimationContext.Provider>
    </DataStoreContext.Provider>
  );
}

function ResultTable({ result }: { result: RunResult }): ReactNode {
  const env = result.environment;
  return (
    <section className="bench-result">
      <p>
        {env.gpu} · {env.viewport} @ {env.devicePixelRatio}x · frame {env.frameIntervalMs} ms ·{" "}
        {env.tracks}×{env.keys}
        {result.errors.length > 0 && (
          <span className="bench-errors"> · {result.errors.length} errors</span>
        )}
      </p>
      <table>
        <thead>
          <tr>
            <th>Scenario</th>
            <th>Time (ms)</th>
            <th>Frames</th>
            <th>p50 (ms)</th>
            <th>p95 (ms)</th>
            <th>Max (ms)</th>
            <th>Slow frames</th>
            <th>Canvas frames</th>
            <th>Draw calls</th>
            <th>Long tasks (ms)</th>
            <th>Heap (MB)</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {result.steps.map((s) => (
            <tr key={s.name}>
              <td>{s.name}</td>
              <td>{s.durationMs}</td>
              <td>{s.frames}</td>
              <td>{s.frameP50Ms}</td>
              <td>{s.frameP95Ms}</td>
              <td>{s.frameMaxMs}</td>
              <td>{s.slowFrames}</td>
              <td>{s.canvasFrames}</td>
              <td>{s.drawCalls}</td>
              <td>{s.longTaskMs ?? "–"}</td>
              <td>{s.heapMB ?? "–"}</td>
              <td className="bench-note">{s.detail ?? (s.timedOut ? "never settled" : "")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {result.errors.length > 0 && (
        <ul className="bench-errors">
          {result.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

const root = document.getElementById("root");
if (root) {
  // No StrictMode: its doubled renders and effects would be measured as the sheet's own cost.
  createRoot(root).render(
    <IconProvider registry={animationIconRegistry}>
      <Bench />
    </IconProvider>,
  );
}
