---
name: claim-issue
description: Reserve a GitHub issue or pull request before working on it, so that agents in parallel sessions (Claude Code, Codex, Paperclip and others) never do the same work twice. Sets the "in-progress" label and a claim comment with a run id, refuses work that another run, person or open pull request already covers or that waits for a blocker, and releases it at the end. Use before starting, continuing or fixing anything that belongs to an issue or a pull request, before choosing the next issue from a list, when asked who is working on what, and when a claim looks abandoned. Not for creating or labeling issues (plan-issues).
license: MIT
---

# Claim an issue before working on it

All sessions usually share one GitHub account, so neither the assignee nor the label says *which* agent is at
work. The claim is therefore a comment with the id of the run; the `in-progress` label makes it visible in lists.

The script needs Node 20 or newer and `gh` with the right to comment and label (`gh api` is enough, GraphQL and
pushing are not needed). Below, `claim.mjs` stands for `<this skill's directory>/scripts/claim.mjs`.

## 1. Claim, then read, branch and code

```bash
node claim.mjs claim <number> --repo <owner/name> --agent "<tool and session>" --branch <branch>
```

- **Exit 0:** it is yours. Note the printed run id, also in your plan or summary: without it you cannot prove
  later that the claim is yours.
- **Exit 3:** do not start. The output says who works on it or what it waits for. Take another issue, or report it
  and stop. Do not "help", and do not prepare a second solution.
- **Exit 1:** the claim failed. Do not start without one. When the output names a comment that may be left behind,
  remove it first; then try again.

Claim one issue at a time, the one you start now. Claim a pull request the same way before you push to one that
your run did not open. An epic is not claimed: take one of its open sub-issues.

To pick work, `check <number>` tells whether an issue is free, without writing. Only `claim` reserves it.

## 2. While working

```bash
node claim.mjs beat <number> --repo <owner/name> --run <run id>
```

Run it before every push, before opening the pull request, and after each longer pause. It renews the claim and
confirms that it is still yours. **Exit 3 means that somebody took it over: stop, push nothing, and report what you
have.** A claim without a sign of life for 24 hours counts as abandoned.

## 3. Release, whatever the outcome

```bash
node claim.mjs release <number> --repo <owner/name> --run <run id> --outcome "PR #12 opened"
```

- After opening a pull request with `Fixes #<number>`: from then on the open pull request itself stops other runs.
- When you give up, get blocked or hand over: say in the outcome what is done, where (branch) and what is missing.
- When you only wait for an answer from a person, keep the claim if you will continue today; otherwise release it.

## Taking over

`list --repo <owner/name>` shows who works on what and which claims look abandoned.

- **Abandoned** (24 hours): `claim … --take-over <run id>`. First look at the branch named in the claim and
  continue from it instead of starting again.
- **Younger than that:** only when a person tells you to, after they stopped the other session. Add `--force`.
- **A label without a claim comment:** a person or an older tool. Ask; then `--take-over label`.
- `--force` also starts work despite an open blocker, a foreign assignee or an open pull request. Never decide on
  it yourself.

## With the om-* skills

The Open Mercato skills claim on their own, with the same label and comment fields and with a lock in
`refs/om-locks/`. Do not claim an issue before giving it to one of them: it would refuse it. This script stops at
their claims and locks, and they stop at its label and comment. It never removes their lock; a person retires a
stalled one with the `claim-reset` label. An `om-*` run and this script starting in the same second
can both miss each other, because they reserve in different ways; two runs of this script cannot.

## Making every session do it

An agent that does not know about the skill does not claim. Put the rule into the file every agent reads at the
start (`CLAUDE.md`, `AGENTS.md`), with the repository's approval process:

```markdown
**Claim before work.** Before starting on an issue, or pushing to a pull request you did not open, use the
`claim-issue` skill. If it refuses, do not start. Release the claim when the pull request is open or you stop.
```

Then commit the skill to the repository (`npx skills add spokospace/skills --skill claim-issue --copy`), so that
containers and cloud sessions have it too.
