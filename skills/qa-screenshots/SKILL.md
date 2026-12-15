---
name: qa-screenshots
description: Before/after visual regression check for a web change - full-page and focus screenshots at 320, 375, 768 and 1440 px, axe (WCAG 2.2 A+AA) at every width, layout and readability checks (sideways scroll, cut, covered, invisible or tiny text, tables unreadable on phones) and text contrast axe leaves undecided measured from pixels, a pixel diff that separates the changed element (FOCUS) from the rest of the page, and evidence published to a qa-evidence/<issue> git tag with a ready "Screenshots" section for the PR. Use when a change can alter rendered HTML or CSS (components, layouts, styles, content, page data) and needs proof that nothing else moved and nothing got harder to read, when reviewing such a PR's screenshot evidence, or when checking production after a merge against the PR's "after" screenshots. Works on any site reachable over HTTP (dev server, preview, production); runs in containers with a system Chromium (CHROME_PATH) and on laptops with Chrome.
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
| `$QA shots <out> <tag> <url>...` | full-page + FOCUS screenshots at 320/375/768/1440 px; at every width axe (WCAG 2.2 A+AA), the layout and readability checks and undecided contrast from pixels |
| `$QA dev-shots <repo dir> <tag> <port> '<dev command>' <path>...` | starts the dev server, waits for it, takes the shots into `$QA_OUT` (default `/tmp/qa/out`), always stops the server |
| `$QA diff <dir> [before] [after]` | pixel + axe + layout comparison, writes `qa-diff-<before>-<after>.md` and `diff-*.png`; exit 0 = clean, 1 = findings |
| `$QA evidence <owner/repo> <issue nr> <dir> [before] [after]` | pushes everything to the tag `qa-evidence/<issue nr>`, prints the PR section with pinned image links |

Environment: `FOCUS` (CSS selector of the changed element, first match), `QA_MASK` (comma-separated selectors of
parts that change by themselves: animated canvas, rotating teasers, clocks; painted over in every shot),
`CHROME_PATH` (browser binary), `QA_LOCK` (lock file shared by all heavy jobs on the machine; builds, dev servers
and browsers wait for each other), `QA_DIFF_LIMIT` (percent of pixels outside FOCUS allowed to differ, default 0.1),
`QA_FOLD` (set to 1: `shots` also writes `<tag>-<slug>-<width>-fold.png`, the first screen alone),
`QA_STORAGE_STATE` (a signed-in session, see "Pages behind a sign-in"), `QA_WIDTHS` (comma-separated widths,
default `320,375,768,1440`; 1440 must be one of them: the axe file is taken there, and the PR's evidence section
finds the pages by it, then shows every width taken on both sides).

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
   violations, no `new` or `worse` row under "Layout and readability" (see that section below). Look at
   `diff-before-after-*.png` for every row that is not `ok` (red pixels are the changes):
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
3. Open the FOCUS pairs at every width and the `diff-*.png` of every non-`ok` row. Reject when something outside
   FOCUS changed without a reason in the PR, when axe got worse, when screenshots are missing for a page the diff
   touches, or when the images in the PR do not point at the evidence commit. A `new` or `worse` layout finding of
   severity `high` needs a fix or a reason in the PR; open the screenshot at the width the row names.

## Production check after merge

1. Fetch the evidence tag, keep the `after-*` files and `after-meta.json` in one directory.
2. Take production shots into the same directory with tag `prod`, same paths, same `FOCUS` and `QA_MASK`:
   `$QA shots <dir> prod https://<site>/ https://<site>/<page>/`.
3. `$QA diff <dir> after prod`. Production has live data, so differences outside FOCUS are expected on pages with
   lists of recent content; FOCUS must be `same` (or differ only by that live data) and axe must not get worse.
   A broken FOCUS or a new axe violation is a failed deploy. A `new` layout finding in production that the PR's
   "after" did not have is a failed deploy too (a CSS file that did not ship, a font that did not load). Evidence
   taken before the layout checks existed has no `after-checks.json`: the report then says the layout was not
   compared and keeps the axe comparison it always made.

## Layout and readability checks

`shots` runs them at every width after the pictures and writes them to `<tag>-checks.json`; `diff` compares them.
A finding is `new` when the run before the change has none with the same check and key (the text, or the table's
caption or first headers, never CSS classes, which the change under test may rename), `worse` when its measure moved
the wrong way by more than 10%, `already there` when both runs have it (listed, does not count) and `fixed` when only
the run before has it. A key that repeats on a page (two tables with the same headers) is paired one to one, the same
place first, so a second copy is `new`. Every `new` and `worse` row is in the report; `already there` and `fixed` stop
at 40 rows each, the rest is in the checks files. Severity: `high` = content cannot be read or reached, `medium` = it can, with effort, `low` =
worth a look.

| check | what it finds | severity |
|---|---|---|
| `page-scroll` | the page scrolls sideways; names the outermost elements that stick out | high |
| `cut-off` | `overflow-x: hidden` on html/body hides the scroll, and a control, link or meaningful image is cut in half (decoration and panels wholly off canvas are left alone) | high |
| `text-cut` | text partly cut by a box (`overflow: hidden`, a fixed height after wrapping, also inside a box that scrolls sideways) or by the window; with an ellipsis or a line clamp it is deliberate and `low` (`medium` in a table). Letters in `overflow: hidden` spans with a tight line height (an animated heading) are not cut: up to a third of the font size past the box is the font's own height | high |
| `text-covered` | an opaque element over the middle of a text's first line (an inline SVG counts where its shapes paint, not over its whole box; anything faded under 50% does not count); a fixed or sticky bar counts only when no scroll position brings the text out from under it: a fixed header over the top of the hero, a bottom bar over the end of a page that leaves no room for it | high |
| `text-invisible` | text in the content left at opacity under 0.1 or with a transparent fill (a fade-in that never ran); menus, dialogs, tooltips and gradient text are left alone | high |
| `small-text` | text under 12 px after `transform: scale` and `zoom`, a small span inside a normal paragraph too; one finding per page with the count; `medium` when some of it is under 10 px | low |
| `table-overflow` | a table wider than its room with nothing to scroll it | high |
| `table-wide` | a table more than twice the width of its scroll box (over three times: `high`) | medium |
| `table-first-column` | a table over 1.5 times its scroll box, three or more columns, the first column not sticky: the reader loses the row | low |
| `table-broken-words` | cells where a word is spread over two or more lines (`word-break`, `overflow-wrap` in a column too narrow for it); a break after a hyphen, dash or slash is where a line may end and does not count; a word over three lines or more is `high` | medium |
| `table-narrow-column` | cells with four or more lines of under 10 characters each | medium |
| `table-small-text` | text in a table under 12 px, after scaling | medium |
| `table-headers-hidden` | the header row is hidden at this width (a card layout) and the cells carry no column label (a displayed `::before` from `data-label`, or the header text in the cell) | high |
| `contrast` | text axe left undecided (over an image, a gradient, a pseudo-element) whose colour fails 4.5:1 (3:1 for large text) against the worst 5% of the pixels behind its letters | high |

Why tables get checks of their own: WCAG 1.4.10 (Reflow) exempts two-dimensional content such as data tables from
"no horizontal scrolling", so a table in a scroll box passes axe and every reflow check however unreadable it is on a
phone. These are readability limits beyond WCAG; 2×, 1.5×, 4 lines, 10 characters, 12 px and the worst 5% are
starting values, set in `layout.mjs` and `contrast.mjs`.

Contrast: axe decides text contrast where it can compute the background; where it cannot, it reports the text as
"incomplete", which an axe gate never fails. `shots` captures the page around each such text (up to 400 per page and
width) twice, with the text shown and with it made transparent: the pixels that differ are the ones its letters
paint, and the text colour is judged against what is behind them in the second capture. Only the letters count, not
the box around them, which also takes in the neighbours (a bar beside a chart label, a swatch beside its name); text
over a photo fails when its letters cross a light patch, not because of one stray highlight. Only the letters in the
text's own colour are hidden: a highlight or a badge of another colour inside it keeps its letters. Texts whose boxes
overlap (a link in a paragraph) are hidden in turns. Fixed and sticky bars that float over the page (a header, a
dock, a consent banner) are hidden while the page's text is captured; text in such a bar is captured in the window
where it shows (a fixed one at the end of the page, where a footer fixed behind the content appears; a sticky one
scrolled into view), with the other bars hidden. Pixels that change between two captures with the text shown (a
blurred backdrop, an animation) are not counted as letters, and a change over most of a text's box is left
unmeasured. The report counts what axe left undecided, how much of it was measured, what was left as decoration
(`aria-hidden` text that no ancestor's `aria-label` repeats, which WCAG 1.4.3 exempts) and what could not be measured
(text in a frame or a shadow root, gradient text, text covered where it stands, text under an `opacity` that also
fades a background painted inside it, which blends letters and background in one layer). A text shadow is hidden with the
text, so a halo that lifts the contrast does not count.

A finding that is wrong for your page (a deliberate ellipsis, an overlap that is the design) stays `already there`
in every later comparison, so it does not block; say in the PR why a `new` one is fine.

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
- `<tag>-axe.json` keeps what it always held (WCAG 2.0/2.1 at 1440 px), so a new run still compares with evidence
  taken by an older version; WCAG 2.2 and the other widths are in `<tag>-checks.json`.
- Tests: `node --test "skills/qa-screenshots/scripts/*.test.mjs"` with the runtime installed and a browser
  (`CHROME_PATH`); without the runtime the browser tests are skipped and say so.
