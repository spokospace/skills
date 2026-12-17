---
name: page-quality-review
description: Review a page or a site's content for quality, trust and fit to search intent, based on Google's Search Quality Evaluator Guidelines (December 10, 2026 edition). Use for an on-page SEO review, a content or E-E-A-T audit, checking a landing page against its Search Console queries, reviewing a PR that changes a page template, title pattern, author box, dates, ads or pop-ups, and after a migration or redesign to find what pages lost (main content, authors, dates, contact and returns pages, reviews, tools). Covers page purpose, YMYL, filler, misleading claims, outdated content and false dates, who is responsible, reputation, error pages, forums, and query-page fit. Bundled script collects page facts and compares before and after. Not for canonicals, redirects, sitemaps, speed or other technical checks (use site-seo-audit for a live site, seo-deploy-check for a release), nor for link building or keyword research.
license: MIT
---

# Page quality review: does the page help the person who lands on it

Google publishes the handbook its search quality raters work from, the Search
Quality Evaluator Guidelines. This skill turns the edition of **December 10,
2026** into checks an agent can run on a page, a template, or a whole site.
Numbers such as `§5.2.2 p62` are the section and PDF page in the
[source](https://guidelines.raterhub.com/searchqualityevaluatorguidelines.pdf).

Technical SEO is the other half. The `seo-deploy-check` skill answers "can
Google index this" for a release, `site-seo-audit` for a whole live site; this
one answers "is it worth finding". A full audit starts with `site-seo-audit`,
adds this one, and keeps the findings apart.

## Ground rules

- **It is not a ranking score.** No single rating changes how a page ranks
  (§0.1 p6). Write "matches the Low criterion for filler (§5.2.2)", never
  "Google penalises this" or "fixing this will raise the position".
- **Two separate verdicts.** Page Quality ignores the query. Needs Met exists
  only for a query and a page together (§14.0 p149). A good page can be
  useless for the query that lands on it.
- **Evidence or nothing.** Each finding quotes the page or names the element,
  and cites the section. What was not checked (reputation without web search,
  ads without a browser) is reported as "not checked", never as good.
- **Say whose claim it is.** Everything about migrations, every threshold and
  every "Check" line here is this skill's, not Google's. The guidelines never
  mention migrations, canonicals, redirects, structured data, meta
  descriptions, alt text, speed or word counts. Before attributing a rule to
  them, check [`ref/misreadings.md`](ref/misreadings.md).
- **Accident is not deceit.** Several Lowest criteria need intent. Demo
  testimonials left by a theme or a close button broken by a script look the
  same to a visitor, so they are urgent, but report them as faults.
- **Never fix trust by inventing it.** No made-up authors, credentials,
  reviews, "tested by us", or fresher dates: invented creators are a Lowest
  criterion (§4.5.3 p37), false dates Low or Lowest (§9.4 p91). Where a fact
  is missing, ask the owner for it.

## Workflow

### 1. Scope

| Asked for | Look at |
|---|---|
| One page | That page, the 404 page, and the trust pages: about, contact, privacy, terms and (for a shop) returns and delivery. If nothing links to them, look in the sitemap; a page nobody can reach does not count as present |
| A pull request | Every page type the changed template renders: one typical, one with the least data, one in each language |
| A site audit | 3–5 pages of each page type, the most visited first, plus the 404 page and the trust pages. Note whether a fault is on one page or on the whole template: for broken pages that is the difference between Low and Lowest (§9.2 p85) |
| A migration or redesign | [`ref/migration.md`](ref/migration.md), before and after the switch |

Write one sentence per page type: what is it for, and which element delivers
that (price and buy button, steps, answer, calculator, opening hours)? If the
sentence cannot be written, that is the first finding.

Then the topic: clearly YMYL (health, money, safety, civic matters), possibly,
or not. Many or most topics are not (§2.3 pp11–13). Apart from the topic, note whether
the site takes payments, passwords or personal data: that alone raises what it
must say about itself (§4.5.1 p36).

### 2. Evidence

- Run `node "<this skill>/scripts/page-facts.mjs" show <url> [...]` from the
  project root (see [Script](#script)):
  title, headings, main text size, authors, dates, trust links, media, JSON-LD
  types.
- Open the page in a browser at a phone and a desktop width, without an ad
  blocker. Scroll, open the tabs, close every overlay, use the main function
  with test data. Do not place orders or send forms on a live site without the
  owner's consent. Without a browser, these stay "not checked": overlays, ads,
  what is on the first screen, scripts and functions, content added by
  JavaScript.
- Queries: Search Console query and page pairs, if there is access. Without
  them, ask for the 3–5 queries the page should serve, or infer them and say so.
- Reputation: search for the brand and the domain without the site's own pages
  (`"example.com" reviews -site:example.com`), under the old name too.

### 3. Judge, in this order

1. **Stop conditions**: harm, deception, spam, hacked content. Sections 1–2 of
   [`ref/page-quality.md`](ref/page-quality.md). A hit outranks the rest.
2. **Page quality**: the remaining sections of the same file, with the table
   for shops, small businesses, articles, tools, forums and error pages.
3. **Query fit**: [`ref/query-fit.md`](ref/query-fit.md), one verdict per query
   and page.
4. **Exceptions**: go through [`ref/misreadings.md`](ref/misreadings.md) and
   drop the findings it rules out. This step removes most false alarms.

With subagents available, a site audit splits well by page type: each gets the
page list, the facts and the checklists, and returns findings in the format
below. Without them, work through the page types one by one.

### 4. Report

In the reader's language. First the answer in two or three sentences, then the
findings, the worst first:

| Level | When |
|---|---|
| **Blocker** | Matches a Lowest criterion, or looks like one to a visitor |
| **Fix** | Matches a Low criterion, or the page fails or barely serves (FailsM, SM) a query it should serve |
| **Opportunity** | Nothing is wrong, but a named High signal is missing |
| **To confirm** | A strong lead that only the owner or more data can settle, e.g. 2018 articles all "updated" on one day. Say what would confirm it and which level it would then get |

Each finding has: the page or template (and how many pages it affects), what is
there (quote or element), the criterion with its section, the change to make,
and who can make it (developer, editor, or the owner because a fact is needed).

Then two short lists: **not checked**, and **fine as it is**, which names the
things people often ask to "fix" that the guidelines accept.

Medium is a normal result: usually the page does its job and nothing is wrong
(§6.1 p69). Do not pad the report to make it look thorough. If a rating is wanted,
give a range and the reason, and call it an estimate.

## Reviewing a pull request

Most quality faults come from templates, so a small diff can change thousands
of pages. Look for:

- a title or `h1` pattern that adds a promise (year, "best", "reviews") or
  falls back to one generic phrase;
- a new block above the element that delivers the page's purpose, above all on
  a phone;
- an "updated" date taken from build time, file time or any save;
- an author, date, source, "sponsored" label, safety warning or archive notice
  that the new component no longer renders;
- a fallback that prints an empty slot, `undefined` or the same sentence on
  every page;
- pages generated per city, tag, filter or language: does each have something
  of its own?
- a new login, checkout or form on a site whose contact page was made for a
  brochure site;
- an overlay added to the ones already there.

## Script

[`scripts/page-facts.mjs`](scripts/page-facts.mjs), Node 20+, with tests
(`node --test '<this skill>/scripts/*.test.mjs'`). It needs `parse5` in the
project it runs from (`npm i -D parse5`). Exit 0 = done, 1 = findings, 2 = wrong
call, nothing checked or an unreadable page.

- `show <url|file.html> [...]`: the facts as JSON.
- `snapshot <urls.txt|map.csv> --out before.json`: the HTML of every URL, taken
  before a migration.
- `compare before.json [--map map.csv] [--base <origin>]`: what each page lost,
  one line per finding. The map is the `old,status,target` file that
  `redirect-check.mjs` in `seo-deploy-check` uses.

It reads the HTML the server sends. A page built in the browser shows few
words: judge it in a browser, and report the empty HTML to the technical audit.
How to read the output:

- `trustLinks` come from patterns in link addresses and texts (English and
  Polish). Open the pages: a "missing" one may exist, and a "present" one may be
  something else or hold two words.
- `authorVisible: false` with a name in `authors` means the name is only in the
  markup. With `authors: []` the script found no marked author: look for a byline
  on the page before you call it missing. Both matter on an article, not on a
  home or product page.
- `words` near zero on a page with a full menu: an empty page, or one built by
  JavaScript.
- `compare` reports a text loss above a fifth. A lost warning or note is
  smaller: check those by hand.

## Keeping it current

The change log is on the last page of the guidelines. If it lists an edition
newer than December 2026, tell the user that this skill may be behind.
