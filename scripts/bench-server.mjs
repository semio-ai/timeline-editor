// Serves bench-dist/ and saves each run a benchmark page posts to /results
// as one JSON file under bench-results/, so runs in any browser on the
// machine (or the network) are collected without driving the browser.
// Usage: node scripts/bench-server.mjs [port]   (default 8080)
import { createServer } from "node:http";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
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

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "POST" && url.pathname === "/results") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      try {
        const run = JSON.parse(body);
        const env = run.environment;
        let browser = "safari";
        if (/Chrome\//.test(env.userAgent)) browser = "chrome";
        else if (/Firefox\//.test(env.userAgent)) browser = "firefox";
        const name = `${env.startedAt.replace(/[:.]/g, "-")}-${browser}-${env.build}-${env.tracks}x${env.keys}.json`;
        writeFileSync(join(results, name), JSON.stringify(run, null, 2));
        console.log(`saved ${name}`);
        res.writeHead(204).end();
      } catch (error) {
        res.writeHead(400).end(String(error));
      }
    });
    return;
  }
  let path = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!path.startsWith(root)) {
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
