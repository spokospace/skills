# <img height="30" style="height:30px" src="https://github.spoko.space/icon?name=sparkles&color=0d87cd" align="absmiddle" /> spokospace/skills

Claude Code skills for the spokospace stack.

## <img height="30" style="height:30px" src="https://github.spoko.space/icon?name=download&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Install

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

## <img height="30" style="height:30px" src="https://github.spoko.space/icon?name=list&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Skills

| Skill&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | Description |
|-------|-------------|
| <img height="24" style="height:24px" src="https://github.spoko.space/icon?name=Laravel&color=FF2D20" align="absmiddle" /> [filament-v5](skills/filament-v5/SKILL.md) | Filament v5 namespaces, form fields, schema layouts, actions, table, infolist, blade components. Auto-triggers when editing `app/Filament/` or importing `Filament\` namespace. |
| <img height="24" style="height:24px" src="https://github.spoko.space/icon?name=PHP&color=777BB4" align="absmiddle" /> [laravel-review](skills/laravel-review/SKILL.md) | Multi-agent code review for Laravel + Filament v5 + Livewire 4 stacks. Six parallel specialist agents (migrations, eloquent, filament, security, php-modern, frontend-livewire) with checklists harvested from real Copilot/CodeRabbit findings on production codebases. Run before commit/PR. |
| <img height="24" style="height:24px" src="https://github.spoko.space/icon?name=Vue&color=42B883" align="absmiddle" /> [frontend-review](skills/frontend-review/SKILL.md) | Multi-agent code review for Vue/React/Astro frontend stacks. Four parallel specialist agents (a11y, frontend-quality, layout-perf, test-coverage) covering Astro SSG traps, drawer/modal patterns, breakpoint gaps, and Playwright VRT hygiene. Run before commit/PR. |

### Why filament-v5 exists

Claude writes broken Filament code out of the box. Three structural reasons:

**1. Training data is overwhelmingly Filament v2/v3.**
Filament v5 was in alpha/beta for most of the period when training data was collected. Stack Overflow, blog posts, YouTube tutorials, and GitHub repos are full of v3 examples. Claude generates code that *looks* correct because it matches v3 patterns — but PHP throws `Class not found` because those classes don't exist at those namespaces in v5.

**2. Some API exists in v5 but with different constraints.**
This is worse than a wrong namespace — the method *is* there, but requires a different base class or contract. Example: `->tenantProfile(AnyPage::class)` worked in v3; in v5 it silently accepts any class but throws `BadMethodCallException: getLabel does not exist` at runtime because the page must extend `EditTenantProfile`. Training data shows the v3 pattern as valid, so Claude reproduces it confidently.

**3. Claude doesn't verify vendor files before writing code.**
Without the skill, Claude reaches for memorized patterns instead of reading `vendor/filament/` to check actual method signatures and base class requirements. The skill enforces a "grep the codebase first" rule and documents the v5-specific gotchas that are invisible in training data.

### Why the review skills exist

Generic code-review prompts produce generic findings. `laravel-review` and `frontend-review` invert that: every checklist entry is a pattern a real automated reviewer (Copilot/CodeRabbit) caught on a production codebase — and a human initially missed. When a reviewer catches something the skills don't cover, the miss becomes a new checklist entry.

Both share the same pipeline: detect the stack (version manifest from `composer.json` / `package.json`) → capture the diff → fan out parallel specialist agents, each getting the full diff plus exactly one domain checklist from `ref/` → apply fixes by severity (Critical/High automatically, Medium as proposed diffs, Low listed). Agent rosters and the per-domain checklists live in each skill's `SKILL.md` and `ref/` directory; `laravel-review` delegates Filament namespace authority to the `filament-v5` skill.

## <img height="30" style="height:30px" src="https://github.spoko.space/icon?name=plus&color=0d87cd&circle=1&opacity=0.1" align="absmiddle" /> Adding a skill

1. Create `skills/<skill-name>/SKILL.md` with frontmatter `name` and `description`.
2. Add reference files under `skills/<skill-name>/ref/` if needed.
3. Update the table above.
4. Open a PR.
