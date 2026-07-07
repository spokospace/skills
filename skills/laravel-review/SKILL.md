---
name: laravel-review
description: Specialized multi-agent code review for Laravel + Filament v5 + Livewire 4 + Blade/Alpine + Tailwind v4 stacks (incl. Spatie MediaLibrary observer + queue-job lifecycle). Six parallel specialist agents (migrations, eloquent, filament, security, php-modern, frontend-livewire) with concrete checklists harvested from real Copilot/CodeRabbit reviews on production polo-blue codebases (~182 findings across 100+ PRs). Auto-applies Critical/High fixes, proposes Medium with diffs, lists Low. Use when reviewing Laravel/Filament code before commit/PR, instead of the generic /simplify for richer stack-aware findings.
---

# Laravel/Filament Code Review

Multi-agent code review tailored to the Laravel + Filament + Livewire stack.

## When to use

- User invokes `/laravel-review`
- Project root has `composer.json` with `laravel/framework`
- More thorough than `/simplify` for this stack — checklists are concrete patterns, not generic principles

If the project is NOT Laravel (no `composer.json` with `laravel/framework`), suggest `/simplify` instead and exit.

## Phase 0: Detect stack

Read in parallel and build a "stack manifest" string that you pass into every agent prompt below:

- `Bash`: `cat composer.json | head -30` — get `require.php` and direct deps
- `Bash`: `cat composer.lock 2>/dev/null | grep -E '"name"|"version"' | head -200 | grep -B1 -E 'laravel/framework|filament/filament|livewire/livewire|spatie/laravel-permission|spatie/laravel-activitylog|laravel/horizon|laravel/sanctum|laravel/passport|nesbot/carbon'` — versions of key packages
- `Bash`: `cat package.json 2>/dev/null | head -40` — Tailwind / Alpine / Vite versions
- `Bash`: `cat artisan 2>/dev/null | head -5` — confirms it's a Laravel root

Build manifest like:
```
Stack: PHP 8.3 / Laravel 11.x / Filament v5.0 / Livewire 4.3 / Tailwind v4.1 / Alpine 3.x
Notable: Spatie permissions ^6, Activity Log ^4, Horizon ^5
```

If a manifest field is unknown, note it as `unknown` — agents will adapt their suggestions.

## Phase 1: Identify changes

Run `git diff --cached` first. If empty, run `git diff HEAD`. If still empty, exit with "No changes to review."

Capture the FULL diff — every agent gets the complete diff so they have cross-file context.

## Phase 2: Launch 6 specialist agents in parallel

Send a SINGLE message with 6 `Agent` tool calls so they run concurrently.

Each agent gets:
1. The full diff
2. The stack manifest from Phase 0
3. Their domain-specific checklist (Read it from `ref/`, table below)
4. Output format instructions

### Agent prompt template

For all 6 agents, prepend this preamble:

> You are a specialist Laravel/Filament code reviewer. Stack: `<MANIFEST>`. Below is the diff to review:
>
> ```
> <FULL DIFF>
> ```
>
> Look for the patterns in your checklist (do NOT propose generic improvements outside your domain — other agents handle those). For each finding return:
>
> - **File:line**
> - **Severity**: Critical / High / Medium / Low (use the hint in your checklist)
> - **Pattern matched** (one short label)
> - **Why it matters** (1-2 sentences)
> - **Suggested fix** (concrete code or instruction; avoid hand-waving)
>
> If you find nothing in your domain, say "No findings". Don't pad. Stay under 600 words.

### Agent checklists (reference files)

Each agent's domain checklist lives in a reference file next to this skill. For every agent, `Read` its file and paste the FULL contents into that agent's prompt — subagents do not inherit this skill's context:

| # | Agent | Domain | Checklist |
|---|-------|--------|-----------|
| 1 | migrations-data | migrations, soft-delete + external resource cleanup (produces most Critical findings) | `ref/migrations.md` |
| 2 | laravel-eloquent | Eloquent queries, observers, dates, queues, mailables | `ref/eloquent.md` |
| 3 | filament-v5 | Filament v5 forms, widgets, actions, schema (adjust if manifest says v3/v4) | `ref/filament.md` |
| 4 | security | XSS, CSRF, mass assignment, path traversal, env leaks, routes↔controller drift | `ref/security.md` |
| 5 | php-modern-resilience | type safety, exception handling, HTTP retry budget, modern PHP idioms | `ref/php-modern.md` |
| 6 | frontend-livewire | Blade, Livewire 4, Alpine, Tailwind, a11y, JS globals | `ref/frontend-livewire.md` |

## Phase 3: Aggregate and fix

After all 6 agents return, collect findings.

**Step 1 — De-duplicate**: if two agents flag the same `file:line` (e.g. eloquent + security both flag a query), keep the more severe finding.

**Step 2 — Group by severity**:

```
Critical: <count>
High:     <count>
Medium:   <count>
Low:      <count>
```

**Step 3 — Fix policy**:

- **Critical / High** → fix automatically. Apply each as an `Edit`, then show the user the resulting diff at the end with: "Applied N fixes for Critical/High findings."
- **Medium** → for each, present:
  ```
  [Medium] file.blade.php:42 — pattern label
  Why: ...
  Proposed: <diff>
  Apply? [y/N]
  ```
  Use `AskUserQuestion` with one batched question listing all Medium findings as multi-select if there are >3.
- **Low** → list with file:line + pattern label only, no diff. End with: "Run /laravel-review --fix-low to address these."

**Step 4 — Final report**:

```
## /laravel-review summary

Stack: <manifest>
Diff: N files changed, +X / -Y lines

Critical/High applied (M):
  - <list>

Medium pending review (P):
  - <list with apply prompts>

Low (skipped, run again with --fix-low):
  - <list>
```

## Notes

- Argument `--fix-low`: when invoked as `/laravel-review --fix-low`, run the same phases but auto-apply Low findings too (same policy as Critical/High).
- Run BEFORE `/simplify` for a Laravel project — `/laravel-review` covers stack-specific patterns; `/simplify` adds generic reuse/quality/efficiency. They compose.
- This skill is informed by ~182 real Copilot/CodeRabbit findings across `polo-blue/panel.polo.blue` (60+ closed PRs reviewed) and `polo-blue/garazyn.polo.blue` (PRs #75, #82, #84, #85, #86, #94 across 10 review rounds + multiple inline-comment regressions). Patterns are concrete, not principles. The skill itself is iterated when Copilot catches something we missed — every miss → new checklist entry with a pinpoint "Real example" reference.
- If a project-local skill exists (e.g. `.claude/skills/<repo>-review/SKILL.md`), invoke it AFTER this skill for project-specific quirks.
