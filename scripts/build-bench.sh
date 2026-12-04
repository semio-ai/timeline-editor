#!/usr/bin/env bash
# Builds the timeline benchmark page twice, around this checkout's timeline
# ("prototype") and around a base ref's ("base"), into bench-dist/ with a
# landing page that compares their results. Serve bench-dist/ from any static
# server and open it in each browser to be measured.
#
# Usage: scripts/build-bench.sh [base-ref]   (default: origin/a19/integration)
set -euo pipefail

repo="$(git rev-parse --show-toplevel)"
base_ref="${1:-origin/a19/integration}"
out="$repo/bench-dist"
worktree="$(mktemp -d)/timeline-bench-base"

cleanup() { git -C "$repo" worktree remove --force "$worktree" >/dev/null 2>&1 || true; }
trap cleanup EXIT

build() { # build <checkout> <label> <commit>
  (cd "$1" && VITE_BENCH_BUILD="$2" VITE_BENCH_COMMIT="$3" BENCH_OUT_DIR="$out/$2" \
    npx vite build --config bench/vite.config.mjs --logLevel warn)
}

rm -rf "$out"
mkdir -p "$out"

echo "Building prototype from $(git -C "$repo" rev-parse --short HEAD)"
build "$repo" prototype "$(git -C "$repo" rev-parse HEAD)"

echo "Building base from $base_ref"
git -C "$repo" fetch --quiet origin "${base_ref#origin/}" || true
git -C "$repo" worktree add --quiet --detach "$worktree" "$base_ref"
# The base timeline with this checkout's benchmark page. The page needs the
# dense-clip fixture; a base that predates it gets this checkout's copy of the
# fixture's file, which the timeline's own code never imports. A base that has
# a benchmark page of its own has it replaced, so both builds run the same one.
rm -rf "${worktree:?}/bench"
cp -R "$repo/bench" "$worktree/bench"
if ! grep -q "createDenseAnimationStore" "$worktree/src/test-fixtures/animation-store-factory.ts"; then
  cp "$repo/src/test-fixtures/animation-store-factory.ts" "$worktree/src/test-fixtures/animation-store-factory.ts"
fi
ln -s "$repo/node_modules" "$worktree/node_modules"
build "$worktree" base "$(git -C "$repo" rev-parse "$base_ref")"

cp "$repo/bench/site/index.html" "$out/index.html"
echo "Built $out. Serve it with: npx http-server $out -p 8080   (or python3 -m http.server -d $out 8080)"
