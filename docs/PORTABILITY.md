# Portability contract

This repository is a vendor-neutral collection of Agent Skills. Each skill has one
canonical `SKILL.md`; host-specific manifests and installation paths are adapters,
not separate copies of the skill instructions.

## Canonical format

- Follow the [Agent Skills specification](https://agentskills.io/specification).
- Keep each skill in `skills/<skill-name>/SKILL.md`.
- The frontmatter `name` must match the directory name.
- Keep `description` between 1 and 1,024 characters and explain both capability
  and activation context.
- Use `references/`, `scripts/`, and `assets/` for supporting files.
- Keep local links relative to the skill directory.
- Do not require a provider-specific frontmatter field for a skill to work.

## Host-neutral instructions

A skill may describe capabilities, but must not assume a provider's tool names.

Use capability language such as:

- terminal or shell access;
- reading and editing files;
- running tests and scripts;
- browser access;
- delegation to subagents;
- asking the user for a decision.

When a host exposes different tool names, map the capability to the host's
equivalent. Never invent a tool that the host does not provide.

If parallel subagents are unavailable, perform the same specialist checks
sequentially. If a browser, terminal, or runtime is unavailable, state what
could not be verified and provide the strongest useful result possible.

## Platform adapters

- `plugin.json`: portable Agent Plugins manifest for Codex and ChatGPT.
- `.agents/plugins/marketplace.json`: repo marketplace for Codex and supported
  ChatGPT desktop/workspace distribution flows.
- `.claude-plugin/marketplace.json`: Claude Code marketplace.
- Vercel Skills CLI: direct installation of individual Agent Skills into
  supported agent skill directories.

These adapters must all point to the canonical `skills/` directory. Do not copy
or fork skill instructions for a specific host unless a documented capability
difference makes a small, isolated adapter necessary.

## Validation

Run:

```bash
python3 scripts/validate_skills.py
```

The validator checks frontmatter, directory/name consistency, local resource
links, and the portable plugin/marketplace manifests.
