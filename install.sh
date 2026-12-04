#!/usr/bin/env bash
set -e

DEST="$HOME/.claude/skills"
SRC="$(cd "$(dirname "$0")/skills" && pwd)"

mkdir -p "$DEST"

for skill_dir in "$SRC"/*/; do
  name=$(basename "$skill_dir")
  # Replace, not merge: cp -r into an existing folder would nest the new copy inside the old one.
  rm -rf "${DEST:?}/$name"
  cp -r "$skill_dir" "$DEST/$name"
  echo "Installed: $name"
done

echo "Done. Restart Claude Code to pick up new skills."
