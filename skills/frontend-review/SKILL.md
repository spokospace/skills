---
name: frontend-review
description: Specialized multi-agent code review for Vue/React/Astro frontend stacks. Four parallel specialist agents (a11y, frontend-quality, layout-perf, test-coverage) with concrete checklists harvested from real Copilot/CodeRabbit reviews on the polo-blue catalog + sale (~60 findings across the tire-calculator mobile redesign and sale-navbar/drawer PRs). Covers Astro SSG-specific traps (i18n race, hot-path bloat, raw script paths), drawer/modal patterns (pointer-events leak, focus-visible vs global reset, lazy-load on hidden), and breakpoint half-pixel gaps. Auto-applies high-confidence fixes, proposes medium with diffs, lists low. Use before commit/PR on Vue/React components, Astro pages, Tailwind/UnoCSS styles, or Playwright VRT specs — richer stack-aware findings than the generic /simplify.
---

# Frontend Code Review

Multi-agent code review tailored to Vue 3 + Astro + Tailwind/UnoCSS + Playwright VRT stacks (and React/Next where applicable).

## When to use

- User invokes `/frontend-review`
- Project root has `package.json` with `vue`, `react`, `astro`, or `@playwright/test`
- Reviewing component files (`.vue`, `.tsx`, `.jsx`, `.astro`), styles, or visual tests
- More thorough than `/simplify` for this stack — checklists are concrete patterns, not generic principles

## Phase 0: Detect stack

Run these in parallel and build a "stack manifest" string passed to every agent:

- `Bash`: `cat package.json | head -60` — direct deps (framework: vue/react/astro/svelte/solid)
- `Bash`: `ls -d tests/visual __screenshots__ 2>/dev/null` — VRT presence
- `Bash`: `cat playwright.config.* 2>/dev/null | head -40` — VRT config

Manifest example:
```
Stack: Astro 6 / Vue 3.5 / UnoCSS 66 / Tailwind v4 / Playwright VRT (chromium)
Notable: vue-i18n, client:only="vue" islands, hydration-slot pattern, BASE_URL=https://prod-domain
```

If a field is unknown, note `unknown`; agents adapt.

## Phase 1: Identify changes

`git diff --cached`. If empty, `git diff HEAD`. If empty, exit "No changes to review."

Capture the full diff — every agent gets it for cross-file context.

## Phase 2: Launch 4 specialist agents in parallel

Send a SINGLE message with 4 `Agent` tool calls so they run concurrently.

Each agent gets: the full diff, the stack manifest, its domain checklist (Read it from `ref/`, table below), and this output format:

```
[Severity: Critical/High/Medium/Low] <one-line finding>
  Path:  src/components/Foo.vue:42
  Why:   <one or two lines>
  Fix:   <diff or specific instruction>
```

End with a tally: `Critical: N | High: N | Medium: N | Low: N`.

### Agent checklists (reference files)

Each agent's domain checklist lives in a reference file next to this skill. For every agent, `Read` its file and paste the FULL contents into that agent's prompt — subagents do not inherit this skill's context:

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
- **Imports + first usage in one Edit**: when adding a new symbol, the import and the first reference must be in the same Edit call. ESLint/Pint/Ruff/goimports-style auto-strippers run on save and delete imports without references. (This is a global rule that applies to ALL edits, not just reviews.)

## What this skill is NOT for

- Generic principles already covered by `/simplify` (extract helper, remove dead code, etc.) — those are stack-agnostic.
- Backend/API review (route handlers, ORM, migrations) — use `/laravel-review` or a backend-specific tool.
- Design/UX critique — this is code review, not visual design feedback.

## Provenance

Patterns harvested from:
- polo-blue catalog `feat/tire-calculator-mobile-redesign` PR (#522) — ~15 rounds, ~30 distinct findings (a11y/VRT/Vue heavy).
- polo-blue sale `fix/navbar-size-mismatch-catalog` PR (#91) — 4 rounds, ~25 findings around Astro drawer + i18n race + global rule duplication + dead-CSS porting from sibling project.
- polo-blue sale `feat/drawer-recent-items` PR (#94) — 2 rounds, hot-path bloat + safe locale narrowing + redundant top-level await + URL helper consistency.

Cross-checked against recurring patterns in earlier VRT/Vue PRs. Update this file when a new pattern emerges from a real review that wasn't in here.
