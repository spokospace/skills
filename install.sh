#!/usr/bin/env bash
set -euo pipefail

if ! command -v npx >/dev/null 2>&1; then
  echo "Node.js and npm/npx are required. Install them from https://nodejs.org/." >&2
  exit 1
fi

# Installs every skill into every agent currently supported by the Skills CLI.
exec npx --yes skills add spokospace/skills --global --all --yes
