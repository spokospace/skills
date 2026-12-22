# <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=sparkles&color=0d87cd" align="absmiddle" /> spokospace/skills

Portable Agent Skills for the spokospace stack. One canonical set of instructions for Claude Code, Codex, ChatGPT plugins, and other compatible agents.

[![Version](https://img.shields.io/github/v/tag/spokospace/skills?sort=semver&label=version&color=0d87cd)](https://github.com/spokospace/skills/tags) [![License: MIT](https://img.shields.io/badge/license-MIT-0d87cd)](LICENSE)

## <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=download&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Install

Choose the installation method for your agent. The skill instructions live only in `skills/`; each platform integration points to that same directory.

> [!IMPORTANT]
> In Claude Code, use either the Claude Code plugin or the Skills CLI (the install scripts below run it too), not both. Otherwise Claude Code loads every skill twice, e.g. as `/qa-screenshots` and as `/spoko:qa-screenshots`. To switch methods, remove the other installation first.

### Install into all supported agents (recommended)

The [Vercel Skills CLI](https://github.com/vercel-labs/skills) detects supported agents and installs the skills in their native locations:

```bash
npx skills add spokospace/skills --global --all
```

This installs all eleven skills for all agents supported by the CLI that are available in your environment. To install only selected skills or agents, see the [CLI options](https://github.com/vercel-labs/skills/blob/main/docs/commands.md).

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
npx skills add spokospace/skills#v1.6.0 --global --all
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

## <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=list&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Skills

| Skill&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | Description |
|-------|-------------|
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=Laravel&color=FF2D20" align="absmiddle" /> [filament-v5](skills/filament-v5/SKILL.md) | Filament v5 namespaces, form fields, schema layouts, actions, table, infolist, blade components. Auto-triggers when editing `app/Filament/` or importing `Filament\` namespace. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=PHP&color=777BB4" align="absmiddle" /> [laravel-review](skills/laravel-review/SKILL.md) | Specialist code review for Laravel + Filament v5 + Livewire 4 stacks. Seven domain checklists (migrations, Eloquent, Filament, security, modern PHP, frontend/Livewire, testing), worked through in one pass; subagents only for large diffs. Run before commit/PR. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=Vue&color=42B883" align="absmiddle" /> [frontend-review](skills/frontend-review/SKILL.md) | Specialist code review for Vue/React/Astro frontend stacks. Four domain checklists (accessibility, frontend quality, layout/performance, test coverage), worked through in one pass; subagents only for large diffs. Covers Astro SSG traps, drawer/modal patterns, breakpoint gaps, and Playwright VRT hygiene. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=Playwright&color=2EAD33" align="absmiddle" /> [qa-screenshots](skills/qa-screenshots/SKILL.md) | Before/after visual regression check for a web change: full-page and focus screenshots at 320, 375, 768 and 1440 px, axe (WCAG 2.2 A+AA) at every width, layout and readability checks (sideways scroll, cut, covered, invisible or tiny text, tables unreadable on phones, text contrast axe leaves undecided, measured from pixels), a pixel diff that separates the changed element (FOCUS) from the rest of the page, and evidence pushed to a `qa-evidence/<issue>` tag with a ready "Screenshots" section for the PR. Bundled scripts with pinned Playwright, axe and pixelmatch; works with a container Chromium (`CHROME_PATH`) or a local Chrome. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=file&color=0d87cd" align="absmiddle" /> [plan-spec](skills/plan-spec/SKILL.md) | Plans a feature before any code is written: research of the current code with `file:line` in its own document, then a spec the owner can read and approve (problem and solution from the user's side, decisions with a status, acceptance criteria, phases that each fit one pull request, how the change ships). Conversation mode asks the open questions and waits; `--auto` takes the safest defaults for unattended agents and lists them for confirmation. A bundled script checks that every code reference resolves and every criterion is covered by a phase. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=eye&color=0d87cd" align="absmiddle" /> [plan-prototype](skills/plan-prototype/SKILL.md) | Answers an interface question with two or three clickable mockups instead of a description: one self-contained HTML file per variant (made-up data, opens from disk with the network off), every state of the screen behind a link, a context file with what is compared and the recommendation, screenshots at 375, 768 and 1440 px through `qa-screenshots`. A correction is a new revision next to the old one. Bundled check script with tests. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=list&color=0d87cd" align="absmiddle" /> [plan-issues](skills/plan-issues/SKILL.md) | Creates GitHub issues that a person or an agent can pick up cold: in English, with the problem, a specification and acceptance criteria. The agent proposes the type, priority and risk labels and the order of work; nothing is written until a person approves that exact plan. A large change (one goal, four or more issues) gets an epic with sub-issues. Every blocker is a real "blocked by" link on GitHub, a `blocked` label and a line at the top of the text with the reason, also across repositories. Bundled script with tests: checks and creates the plan, sets up missing labels, and later finds issues without labels and lifts blocks whose blocker is closed. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=lock&color=0d87cd" align="absmiddle" /> [claim-issue](skills/claim-issue/SKILL.md) | Reserves a GitHub issue or pull request before an agent works on it, for projects where many sessions run at once on one account. An `in-progress` label for people, a claim comment with a run id for agents. Refuses what another run, person or open pull request already covers and what waits for a blocker; settles two claims made in the same second; finds abandoned claims after 24 hours. When only a person can decide, it posts the question, sets `needs-human` and stops every agent until the answer. Works next to the claims of the `om-*` skills. Bundled script with tests. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=file&color=0d87cd" align="absmiddle" /> [humanize](skills/humanize/SKILL.md) | Edits texts so that they stop reading like AI output, and corrects grammar, punctuation and calques. Detailed rules for Polish and English (with the typical mistakes of Polish authors writing English), a method for every other language. Never adds a fact: what is missing goes on a list for the author. Voice, dashes, protected terms and bans are set per project. Bundled script with tests: finds certain errors in changed lines before a push, and a Claude Code hook that asks once, at the end of the work, for texts nobody edited. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=rocket&color=0d87cd" align="absmiddle" /> [seo-deploy-check](skills/seo-deploy-check/SKILL.md) | Technical SEO deployment verification: what to check so a deploy does not break indexing. A 32-point no-fluff checklist (indexing contract, redirects, content in the HTML, internal linking, structured data, Core Web Vitals, CI automation and monitoring) plus the workflow around it — test the built HTML with a parser, explicit exceptions with review dates, seeded-failure acceptance when briefing an agent. A second, 29-point checklist covers migrations (before launch, launch day, measurement, outside the site, 30 days after). Bundled scripts with tests: a redirect-map check for staging and production, and a parse5 check of the built HTML. Run before a release or migration, and when adding SEO tests to CI. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=globe&color=0d87cd" align="absmiddle" /> [site-seo-audit](skills/site-seo-audit/SKILL.md) | SEO audit of a whole live site. A bundled crawler (Node only, nothing to install) reads the sitemaps and internal links politely and reports what stops pages from being found: noindex, canonicals, hreflang, duplicates, broken links, orphans, copies on other hosts, soft 404s, sitemap and JSON-LD faults, grouped by template and ranked by Search Console clicks. It resumes an interrupted crawl and never takes a blocked crawl for a clean site. The instructions cover what a crawl cannot see, known false alarms and the report: a Markdown file in the project that the next audit is compared with. Optional Python script for read-only Search Console data. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=star&color=0d87cd" align="absmiddle" /> [page-quality-review](skills/page-quality-review/SKILL.md) | Reviews a page, a template change or a whole site for content quality, trust and fit to the search query, based on Google's Search Quality Evaluator Guidelines (December 10, 2026 edition) with section and page references. Covers filler, misleading claims, outdated content and false dates, authors and contact information, page types from shops to 404 pages, and multi-part queries; a separate list names what the guidelines accept or never mention, to keep false alarms out of the report. Bundled script with tests: collects page facts, saves them before a migration and reports what each page lost after it. Pairs with `seo-deploy-check`, which covers the technical side. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=chart-bar&color=0d87cd" align="absmiddle" /> [gsc-regex](skills/gsc-regex/SKILL.md) | Regex filters for Google Search Console that were run on real data: questions, comparisons, buying intent, local, problems, long-tail, AI Mode follow-ups, part numbers and URL filters, in English and Polish (questions also in German and Norwegian). Covers the RE2 traps that return wrong rows without an error (ASCII-only `\w` and `\b`, partial matching, lost backslashes, no lookahead). Bundled script with tests: lints a pattern, tests it on an exported query list and builds a link to the filtered report. |

### Which SEO skill to use

The four SEO skills split the work by occasion: a change (`seo-deploy-check`), a live site (`site-seo-audit`), the content of a page (`page-quality-review`), the queries (`gsc-regex`). Each also works on its own.

| Skill&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | The question it answers | What you can ask |
|-------|-------------|-------------|
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=rocket&color=0d87cd" align="absmiddle" /> [seo-deploy-check](skills/seo-deploy-check/SKILL.md) | Can search engines reach and index the pages after this deploy? | "Check this release before it goes live", "Add SEO tests to CI" |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=globe&color=0d87cd" align="absmiddle" /> [site-seo-audit](skills/site-seo-audit/SKILL.md) | What stops this live site from being found? | "Audit the SEO of example.com", "Why are these pages not indexed?" |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=star&color=0d87cd" align="absmiddle" /> [page-quality-review](skills/page-quality-review/SKILL.md) | Is the page good, trustworthy and what the searcher came for? | "Review the quality of this page", "What did our pages lose in the redesign?" |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=chart-bar&color=0d87cd" align="absmiddle" /> [gsc-regex](skills/gsc-regex/SKILL.md) | What do people type to find the site? | "Give me a Search Console filter for questions in Polish" |

An agent picks a skill by its description. When another installed skill covers the same topic (many SEO packs have a `seo-audit`), call the one you want by name: `/site-seo-audit https://example.com` in Claude Code (`/spoko:site-seo-audit` when installed as the plugin), or "use the site-seo-audit skill" in any agent.

For a full audit start with `site-seo-audit` and add `page-quality-review` for a few pages of each template. For a migration, in this order:

1. **Before the switch:** save the old pages with `page-facts.mjs snapshot` (`page-quality-review`). Once the old site is gone, there is nothing left to compare with.
2. **On staging, then on production:** test every redirect with `redirect-check.mjs` (`seo-deploy-check`), then run `page-facts.mjs compare` to see what the new pages lost: text, authors, dates, contact links, images. Both read the same `old,status,target` map.
3. **After the launch:** follow the 30-day part of the migration checklist in `seo-deploy-check`, and crawl the new site with `site-audit.mjs --urls <old addresses>` (`site-seo-audit`).

Install only these four with:

```bash
npx skills add spokospace/skills --global --skill seo-deploy-check --skill site-seo-audit --skill page-quality-review --skill gsc-regex
```

The scripts need Node 20 or newer. `site-audit.mjs` needs nothing else; `page-facts.mjs` and `check-seo.mjs` also need `parse5` in the project you run them from (`npm i -D parse5`).

### Why filament-v5 exists

AI coding agents can generate incorrect Filament code without version-specific guidance. Three structural reasons:

**1. Training data is overwhelmingly Filament v2/v3.**
Filament v5 was in alpha/beta for most of the period when training data was collected. Stack Overflow, blog posts, YouTube tutorials, and GitHub repos are full of v3 examples. Agents can generate code that *looks* correct because it matches v3 patterns — but PHP throws `Class not found` because those classes don't exist at those namespaces in v5.

**2. Some API exists in v5 but with different constraints.**
This is worse than a wrong namespace — the method *is* there, but requires a different base class or contract. Example: `->tenantProfile(AnyPage::class)` worked in v3; in v5 it silently accepts any class but throws `BadMethodCallException: getLabel does not exist` at runtime because the page must extend `EditTenantProfile`. Training data often presents the v3 pattern as valid, so agents can reproduce it confidently.

**3. Agents do not always verify vendor files before writing code.**
Without the skill, an agent can reach for memorized patterns instead of reading `vendor/filament/` to check actual method signatures and base class requirements. The skill enforces a "grep the codebase first" rule and documents the v5-specific gotchas that are invisible in training data.

### Why the review skills exist

Generic code-review prompts produce generic findings. `laravel-review` and `frontend-review` invert that: every checklist entry is a pattern a real automated reviewer (Copilot/CodeRabbit) caught on a production codebase — and a human initially missed. When a reviewer catches something the skills don't cover, the miss becomes a new checklist entry. The one exception is a group of browser-test rules in `laravel-review`, which come from repeated test runs in two apps.

Both share the same pipeline: detect the stack (version manifest from `composer.json` / `package.json`) → capture the diff → run a specialist review for each domain (itself, or with a few subagents when the diff is large), each with the full diff plus its domain checklist from `ref/` → apply fixes by severity (Critical/High automatically, Medium as proposed diffs, Low listed). Agent rosters and the per-domain checklists live in each skill's `SKILL.md` and `ref/` directory; `laravel-review` delegates Filament namespace authority to the `filament-v5` skill.

## <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=plus&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Adding a skill

1. Create `skills/<skill-name>/SKILL.md` with standard frontmatter `name` and `description` (the name must match the directory).
2. Add supporting files under `references/`, `scripts/`, or `assets/` inside the skill directory. Existing `ref/` directories are supported and may be migrated gradually.
3. Keep scripts self-contained and document required runtimes and external tools.
4. Register the skill in `.claude-plugin/marketplace.json` for Claude Code. The portable plugin and Vercel CLI discover it from `skills/`; do not maintain a second copy.
5. Update the table above (the icon names are in the gallery at [github.spoko.space](https://github.spoko.space/); an unknown name shows no icon) and run `python3 scripts/validate_skills.py`.
6. Open a PR. Keep host-specific tool names out of the canonical skill instructions; see [docs/PORTABILITY.md](docs/PORTABILITY.md).

### Releasing a version

1. Raise `version` in `plugin.json` and `.claude-plugin/marketplace.json` in a PR of its own (`chore(release): 1.8.0`). A new skill raises the minor version, a fix the patch version.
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
