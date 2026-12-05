# <The outcome, not the task>

Issue: #<nr> · Status: draft · Date: <YYYY-MM-DD>
Research: .ai/specs/research/<YYYY-MM-DD>-<slug>.md
Prototype: <path of the accepted mockup revision; leave the line out until one is accepted>
Extends: <earlier spec that stays valid; leave out when none>
Supersedes: <earlier spec this one replaces, with the sections when only part of it; leave out when none>

## Summary

<Three or four sentences: who has the problem, what happens today, what happens after the change, why now.>

## Problem

<As the user meets it. Evidence: the issue, screenshots, numbers.>

## Solution

<What the user sees and can do afterwards. Alternatives that were considered, one line each with why they lost.>

## Scope

**In:**

- <…>

**Out:**

- <…, with the reason or where it goes instead>

## Decisions

| ID | Decision | Status | Why |
|---|---|---|---|
| D1 | <…> | decided | <the code, the rule or the owner's answer that settled it> |
| D2 | <…> | assumed | <why this default; what changing it later would cost> |
| D3 | <…> | owner | <options A / B, the recommendation and its reason; blocks Phase 2> |

## Flow

<Only when the order of steps between participants changes; otherwise leave the section out.>

**Today**

```mermaid
sequenceDiagram
    participant U as User
    participant A as Application
    U->>A: <step>
```

<One sentence: what to notice.>

**After**

```mermaid
sequenceDiagram
    participant U as User
    participant A as Application
    U->>A: <step>
```

<One sentence: what changed.>

## Interface

<Only when a screen changes. See ref/sections.md.>

## <Sections for this kind of repository, from ref/sections.md>

## Testing

<Which behaviour gets a test and through which entry point; which existing tests are the model; what no automatic
test can show, who checks it by hand and where.>

## Acceptance criteria

- AC1: <something a test, a command or a look at a screen can confirm>
- AC2: <…>
- AC3: <…>

## Phases

### Phase 1: <what exists when it is merged>

- User-visible: yes | no
- Depends on: none
- Covers: AC1, AC2
- Done when: <what can be shown or run>

### Phase 2: <…>

- User-visible: yes | no
- Depends on: Phase 1
- Covers: AC3
- Done when: <…>

## Risks

| Risk | What the user would see | How we notice it or limit it |
|---|---|---|
| <…> | <…> | <…> |

## How this ships

<Who runs what and where after the merge, what has to be rebuilt or purged, and how to roll back.>

<!--
The headings above and the four phase fields are checked by scripts/check-spec.mjs: keep them word for word.
In a repository written in Polish use exactly these instead (`check-spec.mjs --vocabulary` prints both sets):
Podsumowanie, Problem, Rozwiązanie, Zakres, Decyzje, Testy, Kryteria akceptacji, Fazy (### Faza 1: …), Ryzyko,
Jak to trafia na serwer.
Phase fields: Widoczne dla użytkownika: tak | nie, Zależy od: brak | Faza 1, Pokrywa: AC1, Gotowe, gdy: …
Not checked, translate freely: Flow (Przepływ: Dziś / Po zmianie), Interface (Interfejs), the repository sections.
The header lines (Issue, Status, Research, Prototype, Extends, Supersedes), the ids (D1, AC1) and the statuses
(decided, assumed, owner) stay as they are in every language. No "|" inside a cell of the Decisions table.
Delete this comment in the spec.
-->
