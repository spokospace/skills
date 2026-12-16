---
name: gsc-regex
description: "Ready and tested regex filters for the Google Search Console performance report and the Search Analytics API: questions, comparisons, buying intent, local, problems, long-tail queries, AI Mode follow-ups, part numbers, URL filters, in English and Polish (questions also in German and Norwegian). Use when asked to write, fix, translate or explain a Search Console regex, to segment queries by intent, to find long-tail, question or AI-style queries, or when a pattern from a guide returns nothing, an error or wrong rows. Also: 'regex do GSC', 'filtr regex w Search Console', 'frazy z pytaniami', 'długi ogon'. Includes a script that lints a pattern against RE2 limits, builds a report link and tests it on an exported query list."
license: MIT
---

# Search Console regex

Pick, adapt and check regex filters for Google Search Console (GSC). The patterns were run on real
properties in several languages; the traps below are the ones that returned wrong rows without any error.

Ready patterns: [references/patterns.md](references/patterns.md).

## Rules that decide the result

1. **The engine is RE2.** No lookahead, lookbehind or backreferences. `(?!...)` gives a generic error 500 in the
   API and an error page in the report. To exclude, use "Doesn't match regex" (API: `excludingRegex`).
2. **Matching is partial.** `is` also matches `disc`, `can` matches `canyon`. Anchor with `^` and `$`, or use word
   boundaries.
3. **Case is ignored** by default. Start with `(?-i)` when it matters, for example in URLs.
4. **`\w` and `\b` know ASCII only.** `\w` skips accented letters, hyphens, apostrophes and question marks.
   `\b` treats `ł`, `ü` or `ø` as a gap between words, so it drops good queries and matches the middle of others.
   For any language with accented letters use `(^|\s)` before a word and `(\s|$)` after it. For words, count
   `\S+` instead of `\w+`.
5. **Cover both spellings.** People type without accents: `kt[óo]r[yae]`, `m[üu]nchen`.
6. **Every character counts.** Spaces around `|` are part of the pattern, an unescaped dot matches any character
   (`1.4` also finds `104`), and the page filter sees the full address, so `^/blog/` finds nothing.
7. **The limit is 4,096 characters** per pattern. Split a longer list of cities or part numbers.

## Workflow

1. **Ask or infer:** type of site, languages of the queries, what decision the list is for.
2. **Choose patterns** by type of site:

   | Site | Start with | Often empty |
   |---|---|---|
   | Shop | buying, local (with a physical store) | comparisons, problems |
   | Guides, blog | questions, AI follow-ups, long-tail | buying |
   | Catalog | own pattern for part numbers or model symbols, then buying | problems |
   | Local services | names of the towns served, prices | comparisons |
   | B2B | questions, buying, comparisons | AI follow-ups |

3. **Remove the noise first:** brand name, product codes, SKUs, with "Doesn't match regex". Ask what customers copy from
   a label or an invoice; a pattern for that format is often the most useful one on the site.
4. **Check the pattern** with the script (below), then on a query known to be in the report. An empty list can mean a
   broken pattern.
5. **Read the first 20 rows** before counting anything. If several do not fit, fix the pattern.
6. **Report** the pattern in a code block, the number of queries, clicks, impressions and position, and a few example
   queries. Candidates for work are queries with many impressions and a position of 5 to 20, or a good position and no
   clicks.

## Translating a pattern

Do not translate word by word. Take the question words or buying words people really type in that language, add local
marketplaces and price-comparison sites, spell out the inflected endings, and replace `\b` with `(^|\s)` and `(\s|$)`.
Avoid an open `\S*` after a short stem: it starts matching words of other languages.

## Script

`scripts/gsc-regex.mjs` needs Node 20 or newer and has no dependencies. It sends nothing over the network.
Run it from your own folder, so that file paths are yours; `<this skill>` is the folder this skill is installed in.

```bash
# list the ready patterns, or print one
node "<this skill>/scripts/gsc-regex.mjs" list
node "<this skill>/scripts/gsc-regex.mjs" show questions-en

# lint: RE2 limits, ASCII-only classes, lost or doubled backslashes, placeholders, loose short words,
# spaces around |, unescaped dots in numbers, a bare path after ^
node "<this skill>/scripts/gsc-regex.mjs" check '^(\w+\s){4,}\w+$'

# test on an export (Queries.csv from the report, or a text file with one query per line)
node "<this skill>/scripts/gsc-regex.mjs" test '^\S+(\s\S+){4,}$' --queries Queries.csv --compare '^(\w+\s){4,}\w+$'

# link that opens the report with the filter already on
node "<this skill>/scripts/gsc-regex.mjs" url '^\S+(\s\S+){4,}$' --property sc-domain:example.com
```

Every command takes `--preset <name>` instead of a pattern, or `--file <path>` when shell quoting gets in the way.
Git Bash on Windows rewrites an argument like `/blog/` into a disk path before the script sees it: use `--file`, or put
`MSYS_NO_PATHCONV=1` in front of the command.
`test` uses the JavaScript engine, which is close to RE2 for patterns that pass `check`; the report has the final word.

## Using the filter

- **Report:** Add filter → Query or Page → Custom (regex). The filter stays in the address, so a bookmark is a saved
  report. The table stops at 1,000 rows; narrower patterns each get their own 1,000.
- **API:** `searchAnalytics/query` with up to 25,000 rows per request:

  ```json
  {
    "startDate": "2026-09-01", "endDate": "2026-11-30", "dimensions": ["query"], "rowLimit": 25000,
    "dimensionFilterGroups": [{ "filters": [
      { "dimension": "query", "operator": "includingRegex", "expression": "^\\S+(\\s\\S+){4,}$" }
    ] }]
  }
  ```

  In JSON every backslash is doubled; in the report field it is not. Pasting the JSON form into the report is a common
  reason for an empty list. Use whatever read access the user has already set up. Never create keys or accounts, and
  never print credentials.

## What to say about the numbers

- Google hides rare queries, and with a query filter on they vanish from the chart total too. The result is a sample:
  do not calculate "what share of traffic comes from questions".
- `long-tail` counts runs of characters between spaces. Say "at least five words" only as a shorthand.
- Segments overlap. Do not add them up.
- AI Mode impressions and clicks are part of the general report with no label. The follow-up patterns are a clue: never
  say that a given query came from AI Mode. Query length alone is not proof of AI: pasted error messages and product specs are long too.
- For brand and non-brand, prefer the built-in branded queries filter when the property has it.
- Queries can identify a client. Do not copy them into public text, tickets or commits without permission.
