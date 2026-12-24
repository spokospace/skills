<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/covers/hub-dark.webp">
  <img alt="Spoko Skills: skill sets for SEO, Laravel and project work with a coding agent" src="docs/covers/hub-light.webp">
</picture>

# Spoko Skills

Skills for coding agents, written for real projects and used in them every day. One set of instructions works in Claude Code, Codex, ChatGPT plugins and other agents that support [Agent Skills](https://agentskills.io/).

[![Version](https://img.shields.io/github/v/tag/spokospace/skills?sort=semver&label=version&color=0d87cd)](https://github.com/spokospace/skills/tags) [![License: MIT](https://img.shields.io/badge/license-MIT-0d87cd)](LICENSE)

Take a whole set or a single skill:

| Set | For whom | Skills |
|---|---|---|
| [SEO](#seo) | People who audit, launch or maintain websites | 4 |
| [Laravel and Filament](#laravel-and-filament) | Developers of Laravel apps with Livewire and Filament | 2 |
| [Project work](#project-work) | Anyone who plans, reviews and ships with one or more agents | 7 |

## SEO

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/covers/seo-dark.webp">
  <img alt="Spoko SEO Skills: audit a live site, check a deploy, review content and filter Search Console" src="docs/covers/seo-light.webp">
</picture>

| Skill&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | What it does |
|---|---|
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=globe&color=0d87cd" align="absmiddle" /> [site-seo-audit](skills/site-seo-audit/SKILL.md) | Audits a whole live site with a bundled crawler and reports what stops it from being found. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=rocket&color=0d87cd" align="absmiddle" /> [seo-deploy-check](skills/seo-deploy-check/SKILL.md) | Checks that a deploy or a migration does not break indexing, canonicals, redirects or structured data. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=star&color=0d87cd" align="absmiddle" /> [page-quality-review](skills/page-quality-review/SKILL.md) | Reviews the content of a page or a template, and shows what pages lost in a redesign. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=chart-bar&color=0d87cd" align="absmiddle" /> [gsc-regex](skills/gsc-regex/SKILL.md) | Regex filters for Google Search Console that were run on real data. |

```bash
npx skills add spokospace/skills --global --skill site-seo-audit --skill seo-deploy-check --skill page-quality-review --skill gsc-regex
```

An agent picks a skill by its description. When another installed skill covers the same topic (many SEO packs have a `seo-audit`), call the one you want by name: `/site-seo-audit https://example.com` in Claude Code (`/spoko:site-seo-audit` when installed as the plugin), or "use the site-seo-audit skill" in any agent.

For a full audit start with `site-seo-audit` and add `page-quality-review` for a few pages of each template. For a migration, in this order:

1. **Before the switch:** save the old pages with `page-facts.mjs snapshot` (`page-quality-review`). Once the old site is gone, there is nothing left to compare with.
2. **On staging, then on production:** test every redirect with `redirect-check.mjs` (`seo-deploy-check`), then run `page-facts.mjs compare` to see what the new pages lost: text, authors, dates, contact links, images. Both read the same `old,status,target` map.
3. **After the launch:** follow the 30-day part of the migration checklist in `seo-deploy-check`, and crawl the new site with `site-audit.mjs --urls <old addresses>` (`site-seo-audit`).

The scripts need Node 20 or newer. `site-audit.mjs` needs nothing else; `page-facts.mjs` and `check-seo.mjs` also need `parse5` in the project you run them from (`npm i -D parse5`).

## Laravel and Filament

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/covers/laravel-dark.webp">
  <img alt="Laravel Skills: code review and correct Filament v5 APIs" src="docs/covers/laravel-light.webp">
</picture>

| Skill&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | What it does |
|---|---|
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=PHP&color=777BB4" align="absmiddle" /> [laravel-review](skills/laravel-review/SKILL.md) | Code review of Laravel, Livewire 4 and Filament v5 changes with seven checklists, from migrations to tests. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=Laravel&color=FF2D20" align="absmiddle" /> [filament-v5](skills/filament-v5/SKILL.md) | The correct Filament v5 namespaces, components and patterns, so that the agent does not write v3 code. |

```bash
npx skills add spokospace/skills --global --skill laravel-review --skill filament-v5
```

### Why filament-v5 exists

AI coding agents can generate incorrect Filament code without version-specific guidance. Three structural reasons:

**1. Training data is overwhelmingly Filament v2/v3.**
Filament v5 was in alpha/beta for most of the period when training data was collected. Stack Overflow, blog posts, YouTube tutorials, and GitHub repos are full of v3 examples. Agents can generate code that *looks* correct because it matches v3 patterns — but PHP throws `Class not found` because those classes don't exist at those namespaces in v5.

**2. Some API exists in v5 but with different constraints.**
This is worse than a wrong namespace — the method *is* there, but requires a different base class or contract. Example: `->tenantProfile(AnyPage::class)` worked in v3; in v5 it silently accepts any class but throws `BadMethodCallException: getLabel does not exist` at runtime because the page must extend `EditTenantProfile`. Training data often presents the v3 pattern as valid, so agents can reproduce it confidently.

**3. Agents do not always verify vendor files before writing code.**
Without the skill, an agent can reach for memorized patterns instead of reading `vendor/filament/` to check actual method signatures and base class requirements. The skill enforces a "grep the codebase first" rule and documents the v5-specific gotchas that are invisible in training data.

## Project work

| Skill&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | What it does |
|---|---|
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=file&color=0d87cd" align="absmiddle" /> [plan-spec](skills/plan-spec/SKILL.md) | Plans a feature before any code: research of the current code, then a spec the owner can approve. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=eye&color=0d87cd" align="absmiddle" /> [plan-prototype](skills/plan-prototype/SKILL.md) | Answers an interface question with two or three clickable mockups in plain HTML. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=list&color=0d87cd" align="absmiddle" /> [plan-issues](skills/plan-issues/SKILL.md) | Creates GitHub issues with a specification, labels and real blockers, and an epic for a large change. Nothing is written before a person approves the plan. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=lock&color=0d87cd" align="absmiddle" /> [claim-issue](skills/claim-issue/SKILL.md) | Reserves an issue or pull request, so that parallel agents do not start the same work, and hands questions to a person with `needs-human`. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=Vue&color=42B883" align="absmiddle" /> [frontend-review](skills/frontend-review/SKILL.md) | Code review of Vue, React and Astro changes: accessibility, quality, layout and performance, tests. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=Playwright&color=2EAD33" align="absmiddle" /> [qa-screenshots](skills/qa-screenshots/SKILL.md) | Before and after screenshots at four widths, with axe, layout checks and a pixel diff, ready for the pull request. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=file&color=0d87cd" align="absmiddle" /> [humanize](skills/humanize/SKILL.md) | Last edit of a text, in Polish, English or another language: removes AI tells, corrects the language, adds no facts. |

```bash
npx skills add spokospace/skills --global --skill plan-spec --skill plan-prototype --skill plan-issues --skill claim-issue --skill frontend-review --skill qa-screenshots --skill humanize
```

### Why the review skills exist

Generic code-review prompts produce generic findings. `laravel-review` and `frontend-review` invert that: every checklist entry is a pattern a real automated reviewer (Copilot/CodeRabbit) caught on a production codebase — and a human initially missed. When a reviewer catches something the skills don't cover, the miss becomes a new checklist entry. The one exception is a group of browser-test rules in `laravel-review`, which come from repeated test runs in two apps.

Both share the same pipeline: detect the stack (version manifest from `composer.json` / `package.json`) → capture the diff → run a specialist review for each domain (itself, or with a few subagents when the diff is large), each with the full diff plus its domain checklist from `ref/` → apply fixes by severity (Critical/High automatically, Medium as proposed diffs, Low listed). Agent rosters and the per-domain checklists live in each skill's `SKILL.md` and `ref/` directory; `laravel-review` delegates Filament namespace authority to the `filament-v5` skill.

## <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=download&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Install everything

Choose the installation method for your agent. The skill instructions live only in `skills/`; each platform integration points to that same directory.

> [!IMPORTANT]
> In Claude Code, use either the Claude Code plugin or the Skills CLI (the install scripts below run it too), not both. Otherwise Claude Code loads every skill twice, e.g. as `/qa-screenshots` and as `/spoko:qa-screenshots`. To switch methods, remove the other installation first.

### Install into all supported agents (recommended)

The [Vercel Skills CLI](https://github.com/vercel-labs/skills) detects supported agents and installs the skills in their native locations:

```bash
npx skills add spokospace/skills --global --all
```

This installs all thirteen skills for all agents supported by the CLI that are available in your environment. To install only selected skills or agents, see the [CLI options](https://github.com/vercel-labs/skills/blob/main/docs/commands.md).

Examples:

```bash
# One skill in Codex
npx skills add spokospace/skills --global --agent codex --skill laravel-review

# All skills in Claude Code and Codex
npx skills add spokospace/skills --global --agent claude-code --agent codex --skill '*'
```

Update installed skills with:

```bash
npx skills update
```

Every version has a [tag](https://github.com/spokospace/skills/tags) that says what changed. To install a fixed version instead of the latest `main`, add the tag:

```bash
npx skills add spokospace/skills#v1.8.4 --global --all
```

### Codex and ChatGPT desktop plugin

This repository also contains a portable Agent Plugin manifest and a repo marketplace.

1. Add the marketplace:

   ```bash
   codex plugin marketplace add spokospace/skills
   ```

2. Open the Plugins Directory in Codex or ChatGPT desktop, select the `spokospace` marketplace, and install `spokospace-skills`.
3. After repository changes, refresh the marketplace:

   ```bash
   codex plugin marketplace upgrade spokospace
   ```

The portable package is described by the root `plugin.json`; the marketplace is `.agents/plugins/marketplace.json`.

### ChatGPT workspace import

A ChatGPT workspace administrator can import the repository from **Admin → Plugins → Add → Import marketplace**. Enter:

- Repository: `https://github.com/spokospace/skills`
- Path: leave empty (the marketplace is in the repository root)
- Branch: `main` (or a release branch/tag)

Review the imported plugin and choose its installation policy in the workspace. Importing the repository does not automatically publish it to the public Plugins Directory.

### Claude Code plugin

The existing Claude Code marketplace remains supported:

```text
/plugin install spoko --marketplace spokospace/skills
```

On older Claude Code versions, add the marketplace first:

```text
/plugin marketplace add spokospace/skills
/plugin install spoko@spokospace-skills
```

Update it with:

```text
/plugin marketplace update spokospace-skills
```

### Windows

The PowerShell installer uses the same cross-agent Skills CLI:

```powershell
irm https://raw.githubusercontent.com/spokospace/skills/main/install.ps1 | iex
```

### macOS / Linux

```bash
curl -fsSL https://raw.githubusercontent.com/spokospace/skills/main/install.sh | bash
```

### Compatibility note

Agent Skills standardizes the skill format, not every agent's available tools. Skills use capability-based instructions: terminal, file access, browser, tests, and optional subagent delegation. The reviews work through their checklists themselves and use subagents only for large diffs, where the agent supports them. Some skills also require local runtimes or browsers; those requirements are documented in the skill itself.

## <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=plus&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Adding a skill

1. Create `skills/<skill-name>/SKILL.md` with standard frontmatter `name` and `description` (the name must match the directory).
2. Add supporting files under `references/`, `scripts/`, or `assets/` inside the skill directory. Existing `ref/` directories are supported and may be migrated gradually.
3. Keep scripts self-contained and document required runtimes and external tools.
4. Register the skill in `.claude-plugin/marketplace.json` for Claude Code. The portable plugin and Vercel CLI discover it from `skills/`; do not maintain a second copy.
5. Add it to the table of its set above and correct the number of skills (the icon names are in the gallery at [github.spoko.space](https://github.spoko.space/); an unknown name shows no icon) and run `python3 scripts/validate_skills.py`.
6. Open a PR. Keep host-specific tool names out of the canonical skill instructions; see [docs/PORTABILITY.md](docs/PORTABILITY.md).

### Releasing a version

1. Raise `version` in `plugin.json` and `.claude-plugin/marketplace.json`, and the tag in the install example above, in a PR of its own (`chore(release): 1.8.0`). A new skill raises the minor version, a fix the patch version.
2. After the merge, put an annotated tag on that commit and push it: `git tag -a v1.8.0 <commit> -m "v1.8.0: what is new (#PR)"`, then `git push origin v1.8.0`.

## <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=heart&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Credits

`plan-spec`, `plan-prototype` and `plan-issues` are written for this stack, with ideas adapted from two MIT-licensed
collections: [open-mercato/skills](https://github.com/open-mercato/skills) (open questions settled before the
design, recorded defaults for unattended runs, specs in `.ai/specs/` with the date in the file name, a plan of
phases; mockups as self-contained local HTML with a context record, in revisions that are never overwritten; the
label names and the meaning of each priority and risk) and
[mattpocock/skills](https://github.com/mattpocock/skills) (a spec written from the user's side without file paths,
testing decisions, vertical slices; a few throwaway variants as the answer to an interface question).

`humanize` has its own rules and wording. Many of the patterns were first collected by
[blader/humanizer](https://github.com/blader/humanizer), based on Wikipedia's "Signs of AI writing", and for Polish by
[pielas-activy/humanizer-pl](https://github.com/pielas-activy/humanizer-pl), both MIT-licensed.

## <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=file&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> License

[MIT](LICENSE)
