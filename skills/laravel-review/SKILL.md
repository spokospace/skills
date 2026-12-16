---
name: laravel-review
description: Reviews Laravel, Filament v5 and Livewire changes using seven concrete specialist checklists (migrations, Eloquent, Filament, security, modern PHP, frontend/Livewire, and testing). Use before committing or opening a PR in a Laravel project. Delegates checks in parallel when subagents are available; otherwise runs them sequentially. Applies Critical/High fixes, proposes Medium fixes, and reports Low findings.
---

# Laravel/Filament Code Review

Multi-agent code review tailored to the Laravel + Filament + Livewire stack.

## When to use

- The user explicitly asks for a Laravel code review, or the host selects this skill for a review task.
- The project root has `composer.json` with `laravel/framework`.
- The change is ready for review before commit or PR; these checklists provide stack-specific findings beyond a generic cleanup pass.

If the project is not Laravel (no `composer.json` with `laravel/framework`), explain that this skill does not apply and stop; use a general-purpose review workflow instead.

## Phase 0: Detect stack

Inspect these files in parallel when supported and build a "stack manifest" string that you pass into every agent prompt below:

- Terminal: `cat composer.json | head -30` — get `require.php` and direct deps
- Terminal: `cat composer.lock 2>/dev/null | grep -E '"name"|"version"' | head -200 | grep -B1 -E 'laravel/framework|filament/filament|livewire/livewire|spatie/laravel-permission|spatie/laravel-activitylog|laravel/horizon|laravel/sanctum|laravel/passport|nesbot/carbon'` — versions of key packages
- Terminal: `cat package.json 2>/dev/null | head -40` — Tailwind / Alpine / Vite versions
- Terminal: `grep -hE '"(phpunit/phpunit|pestphp/pest|pestphp/pest-plugin-browser|laravel/dusk|@playwright/test)"' composer.json package.json 2>/dev/null` — test tools in use
- Terminal: `cat artisan 2>/dev/null | head -5` — confirms it's a Laravel root

Build manifest like:
```
Stack: PHP 8.3 / Laravel 11.x / Filament v5.0 / Livewire 4.3 / Tailwind v4.1 / Alpine 3.x
Notable: Spatie permissions ^6, Activity Log ^4, Horizon ^5
Tests: Pest ^4, @playwright/test ^1.63
```

If a manifest field is unknown, note it as `unknown` — agents will adapt their suggestions.

## Phase 1: Identify changes

Run `git diff --cached` first. If empty, run `git diff HEAD`. If still empty, exit with "No changes to review."

Capture the FULL diff — every agent gets the complete diff so they have cross-file context.

## Phase 2: Run the 7 specialist reviews

When the host supports subagents or delegated tasks, launch the seven specialists concurrently. Give each specialist the full diff, the stack manifest, its complete domain checklist, and the output format below. If the host has no subagent capability, perform the same seven reviews sequentially yourself. Do not omit a domain just because parallel delegation is unavailable.

Each agent gets:
1. The full diff
2. The stack manifest from Phase 0
3. Their domain-specific checklist (Read it from `ref/`, table below)
4. Output format instructions

### Agent prompt template

For each specialist review, use this preamble:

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

Each specialist's domain checklist lives in a reference file next to this skill. Read the complete file and include it in that specialist's instructions; delegated agents may not inherit the parent skill's loaded context:

| # | Agent | Domain | Checklist |
|---|-------|--------|-----------|
| 1 | migrations-data | migrations, soft-delete + external resource cleanup (produces most Critical findings) | `ref/migrations.md` |
| 2 | laravel-eloquent | Eloquent queries, observers, dates, queues, mailables | `ref/eloquent.md` |
| 3 | filament-v5 | Filament v5 forms, widgets, actions, schema (adjust if manifest says v3/v4) | `ref/filament.md` |
| 4 | security | XSS, CSRF, mass assignment, path traversal, env leaks, routes↔controller drift | `ref/security.md` |
| 5 | php-modern-resilience | type safety, exception handling, HTTP retry budget, modern PHP idioms | `ref/php-modern.md` |
| 6 | frontend-livewire | Blade, Livewire 4, Alpine, Tailwind, a11y, JS globals | `ref/frontend-livewire.md` |
| 7 | testing | missing coverage, feature tests, browser tests (Playwright, Pest, Dusk), parallel runs | `ref/testing.md` |

## Phase 3: Aggregate and fix

After all seven specialist reviews finish, collect and consolidate findings.

**Step 1 — De-duplicate**: if two agents flag the same `file:line` (e.g. eloquent + security both flag a query), keep the more severe finding.

**Step 2 — Group by severity**:

```
Critical: <count>
High:     <count>
Medium:   <count>
Low:      <count>
```

**Step 3 — Fix policy**:

- **Critical / High** → fix automatically. Apply each as an file-edit operation, then show the user the resulting diff at the end with: "Applied N fixes for Critical/High findings."
- **Medium** → for each, present:
  ```
  [Medium] file.blade.php:42 — pattern label
  Why: ...
  Proposed: <diff>
  Apply? [y/N]
  ```
  Ask the user to decide on Medium findings in one batched interaction when there are more than three; use the host's supported user-interaction mechanism. Do not apply Medium fixes without approval.
- **Low** → list with file:line + pattern label only, no diff. End with: "Run this skill again with `--fix-low` to address these."

**Step 4 — Final report**:

```
## laravel-review summary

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

- Argument `--fix-low`: when invoked with `--fix-low`, run the same phases but auto-apply Low findings too (same policy as Critical/High).
- Run this before a general-purpose cleanup pass: this skill covers Laravel-specific correctness and security patterns, while generic cleanup focuses on reuse, quality, and efficiency. They complement one another.
- This skill is informed by ~182 real Copilot/CodeRabbit findings across `polo-blue/panel.polo.blue` (60+ closed PRs reviewed) and `polo-blue/garazyn.polo.blue` (PRs #75, #82, #84, #85, #86, #94 across 10 review rounds + multiple inline-comment regressions). Patterns are concrete, not principles. The skill itself is iterated when Copilot catches something we missed — every miss → new checklist entry with a pinpoint "Real example" reference. Entries in `ref/testing.md` marked "Measured" come from repeated runs of the same browser tests in two of these apps instead.
- If the repository defines an additional project-local skill, invoke it after this review for repository-specific conventions.
