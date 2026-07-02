# spokospace/skills

Claude Code skills for the spokospace stack.

## Install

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

## Skills

| Skill | Description |
|-------|-------------|
| [filament-v5](skills/filament-v5/SKILL.md) | Filament v5 namespaces, form fields, schema layouts, actions, table, infolist, blade components. Auto-triggers when editing `app/Filament/` or importing `Filament\` namespace. |

## Adding a skill

1. Create `skills/<skill-name>/SKILL.md` with frontmatter `name` and `description`.
2. Add reference files under `skills/<skill-name>/ref/` if needed.
3. Update the table above.
4. Open a PR.
