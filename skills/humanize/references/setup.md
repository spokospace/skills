# Setup in a repository

Needs Node 20 or newer. Commit the skill to the repository, so that cloud sessions, containers and hooks have it:

```bash
npx skills add spokospace/skills --skill humanize --agent claude-code --agent codex --copy
```

Look where it was put; the paths below assume `.claude/skills/humanize`.

## 1. `.humanize.json` in the repository root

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
    { "pattern": "nasz zespół", "language": "pl", "instead": "\"ja\", one person writes" }
  ]
}
```

- `texts`: which files are prose. The first matching entry counts. `voice` is for the reader of the file: the agent.
- `dashes`: `any` (default), `ranges` (only between numbers) or `none`.
- `terms`: phrases that are never reported.
- `banned`: the project's own errors, as regular expressions for whole words, without regard to case; `\\p{L}*`
  stands for any ending. `language` is optional.

A new project starts with `texts` only. Add a ban when the same mistake comes back.

## 2. pre-push

In the `pre-push` hook the repository already has (`.githooks/`, Husky, Lefthook), or in a new executable file
`.githooks/pre-push` with `git config core.hooksPath .githooks`, which every clone has to set:

```sh
#!/bin/sh
while read -r _ commit _ _; do
  case "$commit" in *[!0]*) node .claude/skills/humanize/scripts/text-check.mjs check --at "$commit" </dev/null || exit 1 ;; esac
done
```

It checks the commits that are pushed, in the lines changed since the branch left `origin/main` (another base:
`--base <ref>`). Old texts block nobody. Errors stop the push, warnings are only printed. A hook whose later commands
also read the list of commits has to save it first: the loop uses it up.

While writing, `check` without `--at` reads the working tree, with files that are not committed.

## 3. Stop hook for Claude Code

In `.claude/settings.json`:

```json
{
  "hooks": {
    "Stop": [{ "hooks": [{ "type": "command",
      "command": "node \"$CLAUDE_PROJECT_DIR/.claude/skills/humanize/scripts/text-check.mjs\" hook" }] }]
  }
}
```

When a changed text has no `done` for its current version, the session gets the list and goes on to edit it. It asks
once per turn, so a session that cannot do it still ends. The records are in the git directory and are not committed.

Without `origin/main` in the clone the hook asks for nothing. Add `--base <ref>` when the default branch has another
name, and fetch it in containers that clone a single branch.

## 4. The rule for all other agents

In `CLAUDE.md` or `AGENTS.md`:

```markdown
**Edit every text.** Each new, changed or translated text ends with the `humanize` skill, after the facts are
final and before the build.
```

Remove older rules and copies of similar skills in the same change: two sets of rules contradict each other.
