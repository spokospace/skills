# Mockups: {{screen name}}: {{the question in a few words}}

Spec: {{path of the spec, or "none"}}
Decision: {{D3, or the question in words when there is no spec}}
Date: {{YYYY-MM-DD}}
Previous: {{path of the revision this one replaces; leave the line out in revision-001}}
States: typical, empty
Verification: {{passed | incomplete | not-run}}
Chosen: {{variant-b (who, date); leave the line out until the owner picks}}

## The question

{{What has to be decided and why words could not settle it. One short paragraph.}}

## Variants: the first screen of each

| A: {{what it is}} | B: {{what it is}} | C: {{what it is}} |
|---|---|---|
| [![A](shots/variant-a-typical-1440-fold.png)](variant-a.html) | [![B](shots/variant-b-typical-1440-fold.png)](variant-b.html) | [![C](shots/variant-c-typical-1440-fold.png)](variant-c.html) |

| Variant | What the person sees first | Better at | Worse at |
|---|---|---|---|
| [A](variant-a.html) | {{…}} | {{…}} | {{…}} |
| [B](variant-b.html) | {{…}} | {{…}} | {{…}} |
| [C](variant-c.html) | {{…}} | {{…}} | {{…}} |

**Recommendation:** {{variant and the reason in one or two sentences, or "none: they are close, see the table"}}

## The same in every variant

{{Content, texts, data, states and the visual style that do not differ, so the owner compares only what the
question is about.}}

## Made up or left out

- {{Data that is invented: names, numbers that are not the owner's real ones.}}
- {{Texts the spec does not give and the mockup proposes: labels, hints, empty states.}}
- {{What a click does not do here: saving, the screens behind a link.}}
- {{What the mockup does not show at all and where that is decided instead.}}

## Screenshots

Full pages: every state at 1440 px, the first state also at 375 and 768 px, in [shots/](shots/). Page heights and
axe findings: [shots/report.json](shots/report.json).

## Checks

{{What was walked in a browser and at which widths, what the walk found and what was fixed; what was not checked
and why. Keyboard: which controls were reached and operated without a mouse.}}

## How to look at it

Open `index.html` from this folder in a browser. Nothing is installed and nothing loads from the network.
