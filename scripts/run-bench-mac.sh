#!/usr/bin/env bash
# Runs the benchmark page on this Mac: each build (base, prototype) at each
# size, in each browser, one run at a time in the browser's front tab. The
# page posts each run to scripts/bench-server.mjs, which saves it under
# bench-results/; at the end every run of this session is merged into one file.
#
# Usage: scripts/run-bench-mac.sh
#   BENCH_BROWSERS="Google Chrome:Safari"  browsers to run, as `open -a` names them
#   BENCH_SIZES="small large"              sizes to run
#   BENCH_PORT=8080
set -euo pipefail

repo="$(git rev-parse --show-toplevel)"
cd "$repo"
port="${BENCH_PORT:-8080}"
IFS=":" read -r -a browsers <<<"${BENCH_BROWSERS:-Google Chrome:Safari}"
read -r -a sizes <<<"${BENCH_SIZES:-small large}"
builds=(base prototype)
timeout_s=1200

[ -f bench-dist/index.html ] || scripts/build-bench.sh
mkdir -p bench-results

node scripts/bench-server.mjs "$port" &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
# Keep the display and the machine awake while this script runs.
caffeinate -dimsu -w $$ &
sleep 1

session=()
for browser in "${browsers[@]}"; do
  for size in "${sizes[@]}"; do
    for build in "${builds[@]}"; do
      url="http://localhost:$port/$build/index.html?autorun&report=/results"
      [ "$size" = large ] && url="$url&size=large"
      before="$(ls bench-results | sort)"
      echo "$(date +%T) $browser · $build · $size"
      open -a "$browser" "$url"
      waited=0
      new=""
      while [ "$waited" -lt "$timeout_s" ]; do
        sleep 5
        waited=$((waited + 5))
        new="$(comm -13 <(echo "$before") <(ls bench-results | sort) | head -n 1)"
        [ -n "$new" ] && break
      done
      if [ -n "$new" ]; then
        session+=("bench-results/$new")
        echo "  saved $new after ${waited}s"
      else
        echo "  no result after ${timeout_s}s; moving on"
      fi
      # Close the run's tab, so a build that draws every frame stops before the
      # next run. macOS asks once for permission to control the browser.
      case "$browser" in
        # By URL, not the front tab: another window can be in front by now.
        Safari) osascript -e "tell application \"Safari\" to close (every tab of every window whose URL contains \"localhost:$port/\")" >/dev/null 2>&1 || true ;;
        "Google Chrome") osascript -e "tell application \"Google Chrome\" to close (every tab of every window whose URL contains \"localhost:$port/\")" >/dev/null 2>&1 || true ;;
      esac
      sleep 3
    done
  done
done

combined="bench-results/combined-$(date +%Y%m%d-%H%M%S).json"
OUT="$combined" node -e '
  const fs = require("node:fs");
  const runs = process.argv.slice(1).map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
  fs.writeFileSync(process.env.OUT, JSON.stringify(runs, null, 2));
' ${session[@]+"${session[@]}"} < /dev/null
echo "Merged ${#session[@]} runs into $combined"
