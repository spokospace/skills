#!/bin/sh
# qa.sh evidence <owner/repo> <issue nr> <dir> [before tag] [after tag]
# Publishes the screenshots, axe files and diff report as one commit under the tag qa-evidence/<issue nr> (a tag, not
# a branch: it survives the merge, starts no build, and pull requests cannot take file uploads through the API), then
# prints the "Screenshots" section for the PR description, with image links pinned to that commit.
set -e
repo=$1; nr=$2; dir=$3; before=${4:-before}; after=${5:-after}
[ -n "$repo" ] && [ -n "$nr" ] && [ -d "$dir" ] || { echo "usage: qa.sh evidence <owner/repo> <issue nr> <dir> [before] [after]" >&2; exit 2; }
tmp=$(mktemp -d)
# Links are not followed: one that points at a file kept outside the directory (a session file) is not evidence.
for f in "$dir"/*.png "$dir"/*.json "$dir"/*.md; do [ -e "$f" ] && [ ! -L "$f" ] && cp "$f" "$tmp/"; done
cd "$tmp"
git init -q
git add .
if [ -z "$(git config user.email)" ]; then set -- -c user.name=qa-screenshots -c user.email=qa-screenshots@users.noreply.github.com; else set --; fi
git "$@" commit -qm "QA evidence for #$nr"
if [ -n "$QA_EVIDENCE_DRY" ]; then echo "(dry run: nothing pushed)" >&2; else git push -qf "https://github.com/$repo.git" "HEAD:refs/tags/qa-evidence/$nr"; fi
sha=$(git rev-parse HEAD)
base="https://github.com/$repo/blob/$sha"
echo "Evidence: https://github.com/$repo/tree/qa-evidence/$nr (commit $sha)"
echo
echo "## Screenshots"
[ -f "$before-meta.json" ] && sel=$(sed -n 's/.*"focusSelector": *"\(.*\)".*/\1/p' "$before-meta.json" | head -1) && [ -n "$sel" ] && echo "FOCUS: \`$sel\`"
[ -f "qa-diff-$before-$after.md" ] && echo "Diff report: $base/qa-diff-$before-$after.md"
for slug in $(ls "$before"-*-1440.png 2>/dev/null | sed "s/^$before-//; s/-1440\.png$//"); do
  echo
  echo "\`$slug\`"
  echo "| | $before | $after |"
  echo "|---|---|---|"
  # Every width taken on both sides, narrowest first (320, 375, 768, 1440 by default; older evidence has no 320).
  for width in $(ls "$before-$slug"-*.png | sed -n "s/^$before-$slug-\([0-9]*\)\.png$/\1/p" | sort -n); do
    [ -f "$after-$slug-$width.png" ] || continue
    suffix=""
    [ -f "$before-$slug-$width-focus.png" ] && [ -f "$after-$slug-$width-focus.png" ] && suffix="-focus"
    echo "| $width px | ![]($base/$before-$slug-$width$suffix.png?raw=true) | ![]($base/$after-$slug-$width$suffix.png?raw=true) |"
  done
done
cd / && rm -rf "$tmp"
