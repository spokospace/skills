# <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=sparkles&color=0d87cd" align="absmiddle" /> spokospace/skills

Portable Agent Skills for the spokospace stack. One canonical set of instructions for Claude Code, Codex, ChatGPT plugins, and other compatible agents.

## Install

Choose the installation method for your agent. The skill instructions live only in `skills/`; each platform integration points to that same directory.

### Install into all supported agents (recommended)

The [Vercel Skills CLI](https://github.com/vercel-labs/skills) detects supported agents and installs the skills in their native locations:

```bash
npx skills add spokospace/skills --global --all
```

This installs all seven skills for all agents supported by the CLI that are available in your environment. To install only selected skills or agents, see the [CLI options](https://github.com/vercel-labs/skills/blob/main/docs/commands.md).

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

Agent Skills standardizes the skill format, not every agent's available tools. Skills use capability-based instructions: terminal, file access, browser, tests, and optional subagent delegation. When an agent does not support parallel subagents, the relevant review runs the same checklists sequentially. Some skills also require local runtimes or browsers; those requirements are documented in the skill itself.

## <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=download&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Install

As a Claude Code plugin (recommended). The repository is a plugin marketplace with one plugin, `spoko`,
that carries every skill below; they are invoked as `/spoko:<skill>`, e.g. `/spoko:qa-screenshots`.

```
/plugin install spoko --marketplace spokospace/skills
```

On Claude Code older than 2.1.275, add the marketplace first:

```
/plugin marketplace add spokospace/skills
/plugin install spoko@spokospace-skills
```

Update with `/plugin marketplace update spokospace-skills`.

### Copy into `~/.claude/skills` (older way)

The install scripts copy the skills into your personal skills folder, where they are invoked without the
`spoko:` prefix (`/qa-screenshots`). They do not update themselves: run the script again after a change.
Use either the plugin or the scripts, not both, or every skill shows up twice.

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/spokospace/skills/main/install.ps1 | iex
```

**macOS / Linux:**
```bash
curl -fsSL https://raw.githubusercontent.com/spokospace/skills/main/install.sh | bash
```

Or clone and run manually:
```bash
git clone https://github.com/spokospace/skills.git
cd skills
./install.sh        # macOS/Linux
./install.ps1       # Windows
```

## <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=list&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Skills

| Skill&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | Description |
|-------|-------------|
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=Laravel&color=FF2D20" align="absmiddle" /> [filament-v5](skills/filament-v5/SKILL.md) | Filament v5 namespaces, form fields, schema layouts, actions, table, infolist, blade components. Auto-triggers when editing `app/Filament/` or importing `Filament\` namespace. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=PHP&color=777BB4" align="absmiddle" /> [laravel-review](skills/laravel-review/SKILL.md) | Multi-agent code review for Laravel + Filament v5 + Livewire 4 stacks. Six parallel specialist agents (migrations, eloquent, filament, security, php-modern, frontend-livewire) with checklists harvested from real Copilot/CodeRabbit findings on production codebases. Run before commit/PR. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=Vue&color=42B883" align="absmiddle" /> [frontend-review](skills/frontend-review/SKILL.md) | Multi-agent code review for Vue/React/Astro frontend stacks. Four parallel specialist agents (a11y, frontend-quality, layout-perf, test-coverage) covering Astro SSG traps, drawer/modal patterns, breakpoint gaps, and Playwright VRT hygiene. Run before commit/PR. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=Playwright&color=2EAD33" align="absmiddle" /> [qa-screenshots](skills/qa-screenshots/SKILL.md) | Before/after visual regression check for a web change: full-page and focus screenshots at 375, 768 and 1440 px, axe (WCAG 2.0/2.1 A+AA), a pixel diff that separates the changed element (FOCUS) from the rest of the page, and evidence pushed to a `qa-evidence/<issue>` tag with a ready "Screenshots" section for the PR. Bundled scripts with pinned Playwright, axe and pixelmatch; works with a container Chromium (`CHROME_PATH`) or a local Chrome. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=file&color=0d87cd" align="absmiddle" /> [plan-spec](skills/plan-spec/SKILL.md) | Plans a feature before any code is written: research of the current code with `file:line` in its own document, then a spec the owner can read and approve (problem and solution from the user's side, decisions with a status, acceptance criteria, phases that each fit one pull request, how the change ships). Conversation mode asks the open questions and waits; `--auto` takes the safest defaults for unattended agents and lists them for confirmation. A bundled script checks that every code reference resolves and every criterion is covered by a phase. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=eye&color=0d87cd" align="absmiddle" /> [plan-prototype](skills/plan-prototype/SKILL.md) | Answers an interface question with two or three clickable mockups instead of a description: one self-contained HTML file per variant (made-up data, opens from disk with the network off), every state of the screen behind a link, a context file with what is compared and the recommendation, screenshots at 375, 768 and 1440 px through `qa-screenshots`. A correction is a new revision next to the old one. Bundled check script with tests. |
| <img alt="" height="24" style="height:24px" src="https://github.spoko.space/icon?name=search&color=0d87cd" align="absmiddle" /> [seo-deploy-check](skills/seo-deploy-check/SKILL.md) | Technical SEO deployment verification: what to check so a deploy does not break indexing. A 32-point no-fluff checklist (indexing contract, redirects, content in the HTML, internal linking, structured data, Core Web Vitals, CI automation and monitoring) plus the workflow around it — test the built HTML with a parser, explicit exceptions with review dates, seeded-failure acceptance when briefing an agent. Run before a release or migration, and when adding SEO tests to CI. |

### Why filament-v5 exists

AI coding agents can generate incorrect Filament code without version-specific guidance. Three structural reasons:

**1. Training data is overwhelmingly Filament v2/v3.**
Filament v5 was in alpha/beta for most of the period when training data was collected. Stack Overflow, blog posts, YouTube tutorials, and GitHub repos are full of v3 examples. Claude generates code that *looks* correct because it matches v3 patterns — but PHP throws `Class not found` because those classes don't exist at those namespaces in v5.

**2. Some API exists in v5 but with different constraints.**
This is worse than a wrong namespace — the method *is* there, but requires a different base class or contract. Example: `->tenantProfile(AnyPage::class)` worked in v3; in v5 it silently accepts any class but throws `BadMethodCallException: getLabel does not exist` at runtime because the page must extend `EditTenantProfile`. Training data often presents the v3 pattern as valid, so agents can reproduce it confidently.

**3. Agents do not always verify vendor files before writing code.**
Without the skill, an agent can reach for memorized patterns instead of reading `vendor/filament/` to check actual method signatures and base class requirements. The skill enforces a "grep the codebase first" rule and documents the v5-specific gotchas that are invisible in training data.

### Why the review skills exist

Generic code-review prompts produce generic findings. `laravel-review` and `frontend-review` invert that: every checklist entry is a pattern a real automated reviewer (Copilot/CodeRabbit) caught on a production codebase — and a human initially missed. When a reviewer catches something the skills don't cover, the miss becomes a new checklist entry.

Both share the same pipeline: detect the stack (version manifest from `composer.json` / `package.json`) → capture the diff → fan out parallel specialist agents, each getting the full diff plus exactly one domain checklist from `ref/` → apply fixes by severity (Critical/High automatically, Medium as proposed diffs, Low listed). Agent rosters and the per-domain checklists live in each skill's `SKILL.md` and `ref/` directory; `laravel-review` delegates Filament namespace authority to the `filament-v5` skill.

## <img alt="" height="30" style="height:30px" src="https://github.spoko.space/icon?name=plus&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Adding a skill

1. Create `skills/<skill-name>/SKILL.md` with standard frontmatter `name` and `description` (the name must match the directory).
2. Add supporting files under `references/`, `scripts/`, or `assets/` inside the skill directory. Existing `ref/` directories are supported and may be migrated gradually.
3. Keep scripts self-contained and document required runtimes and external tools.
4. Register the skill in `.claude-plugin/marketplace.json` for Claude Code. The portable plugin and Vercel CLI discover it from `skills/`. The portable OpenAI plugin discovers skills from `skills/` automatically; no second copy or separate registry is needed.
5. Update the table above and run `python3 scripts/validate_skills.py`.
6. Open a PR. Keep host-specific tool names out of the canonical skill instructions; see [docs/PORTABILITY.md](docs/PORTABILITY.md).

## Credits

`plan-spec` and `plan-prototype` are written for this stack, with ideas adapted from two MIT-licensed
collections: [open-mercato/skills](https://github.com/open-mercato/skills) (open questions settled before the
design, recorded defaults for unattended runs, specs in `.ai/specs/` with the date in the file name, a plan of
phases; mockups as self-contained local HTML with a context record, in revisions that are never overwritten) and
[mattpocock/skills](https://github.com/mattpocock/skills) (a spec written from the user's side without file paths,
testing decisions, vertical slices; a few throwaway variants as the answer to an interface question).

## License

[MIT](LICENSE)
