---
name: qa-screenshots
description: Before/after visual regression check for a web change - full-page and focus screenshots at 375, 768 and 1440 px plus axe, a pixel diff that separates the changed element (FOCUS) from the rest of the page, and evidence published to a qa-evidence/<issue> git tag with a ready "Screenshots" section for the PR. Use when a change can alter rendered HTML or CSS (components, layouts, styles, content, page data) and needs proof that nothing else moved, when reviewing such a PR's screenshot evidence, or when checking production after a merge against the PR's "after" screenshots. Works on any site reachable over HTTP (dev server, preview, production); runs in containers with a system Chromium (CHROME_PATH) and on laptops with Chrome.
license: MIT
---

# QA screenshots: before/after, diff, evidence

One procedure for three roles: the **author** proves a rendered change touched only what it should, the
**reviewer** checks that proof, and the **production check** compares the live site with the PR's "after" shots.
All work is done by the scripts next to this file; run them, do not rewrite them.

```bash
QA="sh <this skill's directory>/scripts/qa.sh"   # first run installs its runtime into $HOME/.cache/qa-screenshots
```

| Command | What it does |
|---|---|
| `$QA shots <out> <tag> <url>...` | full-page + FOCUS screenshots at 375/768/1440 px, axe (WCAG 2.0/2.1 A+AA) at 1440 px |
| `$QA dev-shots <repo dir> <tag> <port> '<dev command>' <path>...` | starts the dev server, waits for it, takes the shots into `$QA_OUT` (default `/tmp/qa/out`), always stops the server |
| `$QA diff <dir> [before] [after]` | pixel + axe comparison, writes `qa-diff-<before>-<after>.md` and `diff-*.png`; exit 0 = clean, 1 = findings |
| `$QA evidence <owner/repo> <issue nr> <dir> [before] [after]` | pushes everything to the tag `qa-evidence/<issue nr>`, prints the PR section with pinned image links |

Environment: `FOCUS` (CSS selector of the changed element, first match), `QA_MASK` (comma-separated selectors of
parts that change by themselves: animated canvas, rotating teasers, clocks; painted over in every shot),
`CHROME_PATH` (browser binary), `QA_LOCK` (lock file shared by all heavy jobs on the machine; builds, dev servers
and browsers wait for each other), `QA_DIFF_LIMIT` (percent of pixels outside FOCUS allowed to differ, default 0.1),
`QA_FOLD` (set to 1: `shots` also writes `<tag>-<slug>-<width>-fold.png`, the first screen alone),
`QA_STORAGE_STATE` (a signed-in session, see "Pages behind a sign-in").

## When a change is "rendered"

Anything that can change a page's HTML or CSS: components, layouts, styles, content, data shown on pages, build
configuration. When unsure, treat it as rendered. A change that only touches `<head>` metadata, scripts with no
visible effect or tooling can be proven by building the base and the branch and diffing the output directory
instead; say so in the PR.

## Author: before and after

1. Pick at most 5 paths: the home page plus every page type the change touches (one example of each). Pick `FOCUS`,
   the element you changed (`.wp-block-table`, `main h1`, `.site-footer`). Add `QA_MASK` for anything animated.
2. Take "before" from the base branch and "after" from your branch, from the same dev command and port, one after
   the other (never two servers at once):

   ```bash
   git worktree add /tmp/base-<nr> origin/<base>      # install dependencies there as for the gate
   export FOCUS='<selector>' QA_MASK='canvas'        # QA_MASK only when needed
   $QA dev-shots /tmp/base-<nr> before 4321 'npm run dev -- --port 4321' / /<page>/
   $QA dev-shots "$PWD"         after  4321 'npm run dev -- --port 4321' / /<page>/
   $QA diff /tmp/qa/out before after
   ```

   If the port is taken by a server you did not start, use another port for both runs.
3. Read the report. Expected: FOCUS `changed` on the pages you meant to change, `ok` everywhere else, no new axe
   violations. Look at `diff-before-after-*.png` for every row that is not `ok` (red pixels are the changes):
   - an animated or random part → add it to `QA_MASK`, take both sides again;
   - a real change outside FOCUS (layout shift, spacing, colour bleeding into other parts) → fix it, or the PR is
     not a candidate for unattended merge; say so in the PR;
   - FOCUS `same` although you changed it → wrong selector or the change is invisible at that width; check.
4. Publish and paste the printed section into the PR description:

   ```bash
   $QA evidence <owner/repo> <issue nr> /tmp/qa/out before after
   ```

5. Clean up: `git worktree remove /tmp/base-<nr>`, `rm -rf /tmp/qa/out`.

## Reviewer: check the evidence, do not trust the description

1. `git fetch https://github.com/<owner/repo>.git refs/tags/qa-evidence/<issue nr>` and `git checkout FETCH_HEAD`
   in a scratch directory (or open the tag on GitHub).
2. Read `qa-diff-before-after.md`. Re-run `$QA diff . before after` there if the report is missing or looks edited:
   the screenshots, not the report, are the evidence.
3. Open the FOCUS pairs at all three widths and the `diff-*.png` of every non-`ok` row. Reject when something outside
   FOCUS changed without a reason in the PR, when axe got worse, when screenshots are missing for a page the diff
   touches, or when the images in the PR do not point at the evidence commit.

## Production check after merge

1. Fetch the evidence tag, keep the `after-*` files and `after-meta.json` in one directory.
2. Take production shots into the same directory with tag `prod`, same paths, same `FOCUS` and `QA_MASK`:
   `$QA shots <dir> prod https://<site>/ https://<site>/<page>/`.
3. `$QA diff <dir> after prod`. Production has live data, so differences outside FOCUS are expected on pages with
   lists of recent content; FOCUS must be `same` (or differ only by that live data) and axe must not get worse.
   A broken FOCUS or a new axe violation is a failed deploy.

## Pages behind a sign-in

`shots` and `dev-shots` open every page with the session in `QA_STORAGE_STATE`, a Playwright `storageState` file
(`{"cookies": [...], "origins": [...]}`). The skill does not sign in and never sees a password: the file comes from
whatever owns the site under test, e.g. a test site's start script that writes one file per account, or
`context.storageState({ path })` at the end of a login script.

```bash
QA_STORAGE_STATE=/tmp/site/auth/admin.json  $QA shots /tmp/qa/out after-admin  http://127.0.0.1:8889/wp-admin/
QA_STORAGE_STATE=/tmp/site/auth/editor.json $QA shots /tmp/qa/out after-editor http://127.0.0.1:8889/wp-admin/
```

- One account per run; put the account in the tag (`after-admin`, `after-editor`) so the files do not overwrite
  each other and `diff` pairs `before-admin` with `after-admin`.
- The file is a live session: keep it outside the output directory (`shots` refuses one inside it, also when it
  is only linked from there, because `evidence` publishes every `.json` in it; `evidence` does not follow
  links), never commit it, delete it with the test site.
- A site that does not accept the session answers with its sign-in page, at once or from a script a moment
  later. `shots` then stops with exit 1, keeps no picture of that page (also none from an earlier run with the
  same tag) and no axe or meta file, so a sign-in form never passes as the page asked for. A page
  the account may not open but that answers at its own address (a "not allowed" message) is pictured as it is.
- `<tag>-meta.json` records `"signedIn": true`; nothing from the session file is written anywhere.
- Screens of a signed-in account can show its name or e-mail. Use test accounts, or cover the element with
  `QA_MASK`, before publishing evidence to a public repository.
- When the test site itself holds the shared lock for as long as it runs, call `shots` with `QA_LOCKED=1` (the
  caller already has the lock); otherwise `shots` waits for a lock that is not released until the site stops.

## Notes

- Shots wait for lazy content (the page is scrolled once, at most 30 000 px for feeds that keep loading), remove the
  Google consent banner and use reduced motion.
- Everything outside FOCUS is compared: content above FOCUS aligned to the top, the columns beside it, content below
  it aligned to FOCUS's bottom edge (so a FOCUS that grows does not count as a change everywhere under it), and rows
  that exist in only one screenshot beyond FOCUS's own growth (content added or removed) count as changed.
- Pages are paired by path and query, never by host, so a dev server and production compare with each other.
- Evidence lives under a tag, not a branch: it survives the merge, starts no build and keeps PR images working.
- The runtime (`playwright-core`, `@axe-core/playwright`, `pixelmatch`, `pngjs`) is pinned in
  `scripts/package.json`; `qa.sh` reinstalls it into the cache when that file changes.
