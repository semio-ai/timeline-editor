// Builds the benchmark page: one static folder that runs from any web server,
// with this package's source aliased in as Storybook aliases it.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/postcss";

const here = dirname(fileURLToPath(import.meta.url));

export default {
  root: here,
  // Relative asset paths, so the folder can be served under any path.
  base: "./",
  plugins: [react()],
  css: { postcss: { plugins: [tailwindcss()] } },
  resolve: {
    alias: [{ find: /^@semio\/timeline-editor$/, replacement: resolve(here, "../src/index.tsx") }],
  },
  build: {
    outDir: process.env.BENCH_OUT_DIR ?? resolve(here, "../bench-dist/local"),
    emptyOutDir: true,
    // One script and one stylesheet keep the folder small enough to host anywhere.
    rollupOptions: { output: { inlineDynamicImports: true } },
    chunkSizeWarningLimit: 10000,
  },
};
