// Serves bench-dist/ and saves each run a benchmark page posts to /results
// as one JSON file under bench-results/, so runs in any browser on the
// machine (or the network) are collected without driving the browser.
// Usage: node scripts/bench-server.mjs [port]   (default 8080)
import { createServer } from "node:http";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(fileURLToPath(import.meta.url), "../..");
const root = join(repo, "bench-dist");
const results = join(repo, "bench-results");
const port = Number(process.argv[2] ?? 8080);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".ttf": "font/ttf",
  ".json": "application/json",
};

mkdirSync(results, { recursive: true });

// The server listens on the network and takes any body, so nothing a client
// sends may steer a file path: each part of a result's name keeps only safe
// characters, and a served path must stay inside bench-dist/.
const safe = (value) =>
  String(value ?? "")
    .replace(/[^A-Za-z0-9_-]/g, "-")
    .slice(0, 64);
const inside = (path, dir) => path === dir || path.startsWith(dir + sep);
// A run's results are tens of kilobytes; anything far larger is not one, and
// buffering it unbounded would let one client exhaust the server's memory.
const MAX_BODY_BYTES = 1024 * 1024;

createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url ?? "/", "http://localhost");
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (req.method === "POST" && url.pathname === "/results") {
    let body = "";
    let tooLarge = false;
    req.on("data", (chunk) => {
      if (tooLarge) return;
      body += chunk;
      if (body.length > MAX_BODY_BYTES) {
        tooLarge = true;
        body = "";
        res.writeHead(413, { connection: "close" }).end();
        req.destroy();
      }
    });
    req.on("end", () => {
      if (tooLarge) return;
      try {
        const run = JSON.parse(body);
        const env = run.environment;
        let browser = "safari";
        if (/Chrome\//.test(env.userAgent)) browser = "chrome";
        else if (/Firefox\//.test(env.userAgent)) browser = "firefox";
        const name = `${safe(env.startedAt)}-${browser}-${safe(env.build)}-${safe(env.tracks)}x${safe(env.keys)}.json`;
        const file = join(results, name);
        if (!inside(file, results)) throw new Error("Bad result name");
        writeFileSync(file, JSON.stringify(run, null, 2));
        console.log(`saved ${name}`);
        res.writeHead(204).end();
      } catch (error) {
        res.writeHead(400).end(String(error));
      }
    });
    return;
  }
  let path;
  try {
    path = normalize(join(root, decodeURIComponent(url.pathname)));
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (!inside(path, root)) {
    res.writeHead(403).end();
    return;
  }
  try {
    if (statSync(path).isDirectory()) path = join(path, "index.html");
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
    res.end(readFileSync(path));
  } catch {
    res.writeHead(404).end();
  }
}).listen(port, () => console.log(`Serving ${root} at http://localhost:${port}/`));
