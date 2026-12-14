---
name: frontend-review
description: Reviews Vue, React, Astro, Tailwind/UnoCSS and Playwright changes using four specialist checklists (accessibility, frontend quality, layout/performance, and test coverage). Use before committing or opening a PR for frontend changes. Delegates checks in parallel when subagents are available; otherwise runs them sequentially. Applies high-confidence fixes, proposes medium-risk fixes, and reports low-priority findings.
---

# Frontend Code Review

Specialist code review tailored to Vue 3 + Astro + Tailwind/UnoCSS + Playwright VRT stacks (and React/Next where applicable).

## When to use

- The user explicitly asks for a frontend code review, or the host selects this skill for a review task.
- The project root has `package.json` with `vue`, `react`, `astro`, or `@playwright/test`.
- The change touches component files (`.vue`, `.tsx`, `.jsx`, `.astro`), styles, or visual tests.
- These checklists provide stack-specific findings beyond a generic cleanup pass.

## Phase 0: Detect stack

Inspect these in parallel when supported and build a "stack manifest" string for the specialist reviews:

- Terminal: `cat package.json | head -60` — direct deps (framework: vue/react/astro/svelte/solid)
- Terminal: `ls -d tests/visual __screenshots__ 2>/dev/null` — VRT presence
- Terminal: `cat playwright.config.* 2>/dev/null | head -40` — VRT config

Manifest example:
```
Stack: Astro 6 / Vue 3.5 / UnoCSS 66 / Tailwind v4 / Playwright VRT (chromium)
Notable: vue-i18n, client:only="vue" islands, hydration-slot pattern, BASE_URL=https://prod-domain
```

If a field is unknown, note `unknown`; agents adapt.

## Phase 1: Identify changes

`git diff --cached`. If empty, `git diff HEAD`. If empty, exit "No changes to review."

Capture the full diff — every agent gets it for cross-file context.

## Phase 2: Run the 4 specialist reviews

When the host supports subagents or delegated tasks, launch the four specialists concurrently. Give each specialist the full diff, the stack manifest, its complete domain checklist, and the output format below. If the host has no subagent capability, perform the same four reviews sequentially yourself. Do not omit a domain just because parallel delegation is unavailable.

Each agent gets: the full diff, the stack manifest, its domain checklist (read it from `ref/`, table below), and this output format:

```
[Severity: Critical/High/Medium/Low] <one-line finding>
  Path:  src/components/Foo.vue:42
  Why:   <one or two lines>
  Fix:   <diff or specific instruction>
```

End with a tally: `Critical: N | High: N | Medium: N | Low: N`.

### Agent checklists (reference files)

Each specialist's domain checklist lives in a reference file next to this skill. Read the complete file and include it in that specialist's instructions; delegated agents may not inherit the parent skill's loaded context:

| # | Agent | Domain | Checklist |
|---|-------|--------|-----------|
| 1 | a11y | ARIA, focus, keyboard, screen reader | `ref/a11y.md` |
| 2 | frontend-quality | Vue/React patterns, types, DRY, i18n, Astro SSG traps | `ref/frontend-quality.md` |
| 3 | layout-perf | CSS, CLS, hydration, responsive breakpoints | `ref/layout-perf.md` |
| 4 | test-coverage | Playwright VRT, interaction tests, CI workflow filters | `ref/test-coverage.md` |

## Phase 3: Aggregate and act

1. Wait for all 4 agents.
2. Dedupe findings (same path:line across agents).
3. **Critical**: fix directly. Re-run agents if any disagree.
4. **High**: fix directly.
5. **Medium**: print as a diff/proposal and ask the user (one prompt with multiple options, not back-and-forth).
6. **Low**: list at the bottom, don't fix.
7. Summarize what was fixed and what's deferred.

## Cross-cutting traps (apply to all 4 agents)

- **CI infrastructure findings hiding in plain sight**: `pnpm.onlyBuiltDependencies` + lockfile mismatch can `ERR_PNPM_IGNORED_BUILDS` even when allowlist looks correct (the lockfile's `settings` block must agree). Pin pnpm version if `pnpm@latest` regresses.
- **PR scope leakage**: "desktop unchanged" / "no behavior change" claims in the PR description must match the diff. If they don't, fix the diff or the description.
- **Imports + first usage in one Edit**: when adding a new symbol, the import and the first reference must be in the same file-edit operation. ESLint/Pint/Ruff/goimports-style auto-strippers run on save and delete imports without references. (This is a global rule that applies to ALL edits, not just reviews.)

## What this skill is NOT for

- Generic cleanup (extracting helpers, removing dead code, and similar stack-agnostic work) is outside this skill's scope.
- Backend/API review (route handlers, ORM, migrations) — use the `laravel-review` skill or a backend-specific review workflow.
- Design/UX critique — this is code review, not visual design feedback.

## Provenance

Patterns harvested from:
- polo-blue catalog `feat/tire-calculator-mobile-redesign` PR (#522) — ~15 rounds, ~30 distinct findings (a11y/VRT/Vue heavy).
- polo-blue sale `fix/navbar-size-mismatch-catalog` PR (#91) — 4 rounds, ~25 findings around Astro drawer + i18n race + global rule duplication + dead-CSS porting from sibling project.
- polo-blue sale `feat/drawer-recent-items` PR (#94) — 2 rounds, hot-path bloat + safe locale narrowing + redundant top-level await + URL helper consistency.

Cross-checked against recurring patterns in earlier VRT/Vue PRs. Update this file when a new pattern emerges from a real review that wasn't in here.
