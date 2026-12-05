#!/bin/sh
# qa-screenshots entry point: sh qa.sh <command> [args]
#   shots     <out dir> <tag> <url>...                          screenshots + axe (env FOCUS)
#   dev-shots <repo dir> <tag> <port> '<dev command>' <path>...  start a dev server, shots, stop it
#   diff      <dir> [before tag] [after tag]                    pixel + axe comparison, exit 1 on findings
#   evidence  <owner/repo> <issue nr> <dir> [before] [after]    push qa-evidence/<nr> tag, print PR section
#                                                               (QA_EVIDENCE_DRY=1: commit locally, push nothing)
# Env: CHROME_PATH (browser binary; else Chrome, else Playwright's own), FOCUS (CSS selector of the changed
# element), QA_OUT (dev-shots output, default /tmp/qa/out), QA_LOCK (lock file shared by heavy jobs; flock waits
# up to QA_LOCK_WAIT seconds, default 500; QA_LOCKED=1 when the caller already holds it), QA_HOME (runtime
# cache, default $HOME/.cache/qa-screenshots), QA_STORAGE_STATE (Playwright storageState file of a signed-in
# session for shots and dev-shots; kept outside the output directory).
set -e
SRC=$(cd "$(dirname "$0")" && pwd)
QA_HOME=${QA_HOME:-"$HOME/.cache/qa-screenshots"}
export QA_HOME

# The skill directory may be read-only (plugin cache) and ESM ignores NODE_PATH, so the scripts run from a cache
# copy next to their node_modules. Reinstalled when package.json changes; installed.json is written only after a
# successful install, so a failed one is retried on the next run.
setup() {
  mkdir -p "$QA_HOME"
  if ! cmp -s "$SRC/package.json" "$QA_HOME/installed.json" || [ ! -d "$QA_HOME/node_modules" ]; then
    rm -f "$QA_HOME/installed.json"
    cp "$SRC/package.json" "$QA_HOME/package.json"
    (cd "$QA_HOME" && npm install --omit=dev --no-audit --no-fund --loglevel=error) >&2
    cp "$SRC/package.json" "$QA_HOME/installed.json"
  fi
  cp "$SRC"/*.mjs "$QA_HOME/"
  rm -f "$QA_HOME"/*.test.mjs # the tests run from the skill directory, not from the cache
}

# Heavy commands take the shared lock when QA_LOCK is set and flock exists (Linux); QA_LOCKED stops nesting.
locked() {
  if [ -n "$QA_LOCK" ] && [ -z "$QA_LOCKED" ] && command -v flock >/dev/null 2>&1; then
    mkdir -p "$(dirname "$QA_LOCK")"
    QA_LOCKED=1 exec flock -w "${QA_LOCK_WAIT:-500}" "$QA_LOCK" nice -n 10 "$@"
  fi
  exec "$@"
}

cmd=$1; [ $# -gt 0 ] && shift
case "$cmd" in
  shots)
    setup
    locked node "$QA_HOME/shots.mjs" "$@"
    ;;
  dev-shots)
    setup
    locked sh "$SRC/dev-shots.sh" "$@"
    ;;
  diff)
    setup
    exec node "$QA_HOME/diff.mjs" "$@"
    ;;
  evidence)
    exec sh "$SRC/evidence.sh" "$@"
    ;;
  *)
    sed -n '2,12p' "$0" >&2
    exit 2
    ;;
esac
