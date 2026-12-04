#!/bin/sh
# Called by qa.sh (under the lock): dev-shots <repo dir> <tag> <port> '<dev command>' <path>...
# Starts the dev server in its own process group, waits for http://localhost:<port>/, takes the shots and always
# stops the whole group, so no server is left running.
dir=$1; tag=$2; port=$3; devcmd=$4
[ $# -ge 5 ] || { echo "usage: qa.sh dev-shots <repo dir> <tag> <port> '<dev command>' <path>..." >&2; exit 2; }
shift 4
out=${QA_OUT:-/tmp/qa/out}
mkdir -p "$out"
log="$out/dev-$tag.log"
cd "$dir" || exit 2
if command -v setsid >/dev/null 2>&1; then
  setsid sh -c "$devcmd" > "$log" 2>&1 &
else
  sh -c "$devcmd" > "$log" 2>&1 &
fi
pid=$!
stop() { kill -TERM -"$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null; sleep 1; kill -KILL -"$pid" 2>/dev/null; true; }
trap stop EXIT INT TERM
i=0
until curl -sf -o /dev/null "http://localhost:$port/"; do
  i=$((i + 1))
  if [ $i -gt 90 ] || ! kill -0 "$pid" 2>/dev/null; then
    echo "dev server did not answer on port $port; last lines of $log:" >&2
    tail -20 "$log" >&2
    exit 1
  fi
  sleep 2
done
urls=""
for p in "$@"; do urls="$urls http://localhost:$port$p"; done
# shellcheck disable=SC2086
node "$QA_HOME/shots.mjs" "$out" "$tag" $urls
