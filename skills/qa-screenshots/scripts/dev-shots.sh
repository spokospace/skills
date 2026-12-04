#!/bin/sh
# Called by qa.sh (under the lock): dev-shots <repo dir> <tag> <port> '<dev command>' <path>...
# Starts the dev server in its own process group, waits for http://localhost:<port>/, takes the shots and always
# stops the whole group, so no server is left running.
dir=$1; tag=$2; port=$3; devcmd=$4
[ $# -ge 5 ] || { echo "usage: qa.sh dev-shots <repo dir> <tag> <port> '<dev command>' <path>..." >&2; exit 2; }
shift 4
out=${QA_OUT:-/tmp/qa/out}
mkdir -p "$out"
out=$(cd "$out" && pwd) # absolute: the server log and the shots must not follow the cd below
log="$out/dev-$tag.log"
cd "$dir" || exit 2
# The server gets its own process group, so stop() reaches every child of the dev command (npm -> node -> esbuild
# ...), not only the shell that started them. Node starts it detached (a new session, like setsid, which macOS lacks
# and dash's job control cannot replace without a terminal) and prints its pid.
pid=$(QA_DEVCMD=$devcmd QA_DEVLOG=$log node -e '
  const fs = require("node:fs");
  const fd = fs.openSync(process.env.QA_DEVLOG, "w");
  const c = require("node:child_process").spawn("sh", ["-c", process.env.QA_DEVCMD], { detached: true, stdio: ["ignore", fd, fd] });
  console.log(c.pid);
  c.unref();
') || exit 2
i=0
until kill -0 -"$pid" 2>/dev/null; do # the group exists once setsid has run in the child
  i=$((i + 1))
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "dev command exited at once; last lines of $log:" >&2
    tail -20 "$log" >&2
    exit 1
  fi
  if [ $i -gt 20 ]; then
    echo "dev server is not in its own process group; refusing to run a server this script cannot stop" >&2
    kill -TERM "$pid" 2>/dev/null
    exit 2
  fi
  sleep 0.1
done
stop() { kill -TERM -"$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null; sleep 1; kill -KILL -"$pid" 2>/dev/null; true; }
trap stop EXIT INT TERM
i=0
until curl -sf --max-time 10 -o /dev/null "http://localhost:$port/"; do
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
