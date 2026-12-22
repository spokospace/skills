# Setup in a repository

Needs Node 20 or newer. Commit the skill to the repository, so that cloud sessions, containers and hooks have it:

```bash
npx skills add spokospace/skills --skill edit-prose --agent claude-code --agent codex --copy
```

Look where it was put; the paths below assume `.claude/skills/edit-prose`.

## 1. `.edit-prose.json` in the repository root

```json
{
  "texts": [
    { "files": "src/content/blog-pl/**/*.{md,mdx}", "language": "pl", "dashes": "none",
      "voice": "First person singular, masculine forms. Never \"we\"." },
    { "files": "src/content/blog-en/**/*.{md,mdx}", "language": "en", "dashes": "ranges",
      "voice": "First person singular." }
  ],
  "terms": ["landing page", "serwer dedykowany"],
  "banned": [
    { "pattern": "\\bnasz zespół\\b", "language": "pl", "instead": "\"ja\", one person writes" }
  ]
}
```

- `texts`: which files are prose. The first matching entry counts. `voice` is for the reader of the file: the agent.
- `dashes`: `any` (default), `ranges` (only between numbers) or `none`.
- `terms`: phrases that are never reported.
- `banned`: the project's own errors, as regular expressions without regard to case. `language` is optional.

A new project starts with `texts` only. Add a ban when the same mistake comes back.

## 2. pre-push

```sh
node .claude/skills/edit-prose/scripts/prose-check.mjs check || exit 1
```

Without files it reads the lines changed since the branch left `origin/main` (another base: `--base <ref>`), also in
files that are not committed. Old texts block nobody. Errors stop the push, warnings are only printed.

## 3. Stop hook for Claude Code

In `.claude/settings.json`:

```json
{
  "hooks": {
    "Stop": [{ "hooks": [{ "type": "command",
      "command": "node \"$CLAUDE_PROJECT_DIR/.claude/skills/edit-prose/scripts/prose-check.mjs\" hook" }] }]
  }
}
```

When a changed text has no `done` for its current version, the session gets the list and goes on to edit it. It asks
once per turn, so a session that cannot do it still ends. The records are in the git directory and are not committed.

## 4. The rule for all other agents

In `CLAUDE.md` or `AGENTS.md`:

```markdown
**Edit every text.** Each new, changed or translated text ends with the `edit-prose` skill, after the facts are
final and before the build.
```

Remove older rules and copies of similar skills in the same change: two sets of rules contradict each other.
