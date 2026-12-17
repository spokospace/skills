---
name: site-seo-audit
description: "SEO audit of a whole live website: crawls the sitemap and internal links, then reports what search engines stumble over, with evidence and priorities. Use when asked to audit a site's SEO, run a full or technical SEO audit, find out why pages are not indexed or traffic dropped, check canonicals, hreflang, noindex, duplicates, orphan pages, broken internal links, sitemap or robots.txt across a site, or check which pages with Search Console clicks are now broken. Also: 'audyt SEO strony', 'sprawdź SEO całej witryny', 'dlaczego Google nie indeksuje'. Covers what a crawl cannot see too: bot protection that blocks Google, copies on other hosts, index status, JavaScript-only content. Bundled crawler needs only Node; optional Python script reads Search Console. Not for one release, build or migration (seo-deploy-check), judging the content of pages (page-quality-review), Core Web Vitals, accessibility, keyword research or link building."
license: MIT
---

# Site SEO audit: what stops this site from being found

An audit is a list of verified problems in the order they should be fixed, not
a list of everything a tool prints. The bundled crawler collects facts for the
whole site. You check what it cannot see, throw out what is not a problem here,
and write the report.

## Ground rules

- **No finding without a check by hand.** Open at least one URL of each finding
  and look at the HTML, the header or the redirect yourself before it goes into
  the report. [`ref/false-alarms.md`](ref/false-alarms.md) lists what usually
  turns out to be nothing.
- **A crawl that was blocked or cut short is not a clean site.** Exit code 2
  means the findings are no result. `PARTIAL` means "nothing found in the part
  that was read". Say so in the first lines of the report.
- **Not checked is a section of the report**, not a silence. No Search Console
  access, no rendered page, no CDN log: name it.
- **No score out of 100.** A number hides which finding matters, and changes
  with the version of the tool.
- **The owner decides, you propose.** `noindex` on many pages, deleting or
  merging content, blocking or admitting AI crawlers: describe the options and
  ask. A deliberate decision recorded in the repository or given by the owner
  is not a finding.
- **Read only.** An audit changes nothing on the site, in the CDN or in Search
  Console. Fixes are a separate task.
- **Crawl politely.** Keep the default pace on a site you do not own, do not use
  `--ignore-robots` there, and never pretend to be Googlebot.

## Workflow

### 1. Scope

Find out, from the repository or by asking: which address is the real one, which
languages and other hosts exist (`www`, staging, `*.pages.dev`), how many pages
there should be, whether Search Console can be read, which market matters, and
what the owner is worried about. Look for the report of an earlier audit (step 7)
and read it first: its owner decisions still hold.

### 2. Crawl

Node 20 or newer; nothing to install. Results go to a new folder under
`seo-audit/` in the current directory, so run it outside the repository or keep
that folder out of commits.

```bash
node "<this skill>/scripts/site-audit.mjs" https://example.com
```

| Situation | Add |
|---|---|
| First look, or a large site | nothing: 500 pages, sampled from every template |
| The real audit | `--limit all`. It prints an estimate; above a few minutes run it in the background |
| It was interrupted | `--resume <folder>` instead of the address |
| Search Console is available | `--search pages.json` (step 4) |
| Old addresses are known (an export, an old sitemap, a redirect map) | `--urls old.csv` |
| The site is built on a platform with its own address | `--host https://example.pages.dev` |

`--resume` fetches only what is missing, so `--search` and `--urls` can be added
later without a second crawl. Raise `--limit` to read more.

The screen shows three examples per finding; `audit.json` has every URL and
`pages.jsonl` the facts of each page. Query them with a short script that imports
`readPages(folder)` from `site-audit.mjs` instead of reading them whole. Read [`ref/checks.md`](ref/checks.md) for the rules that
fired: what causes each, how to fix it, and when it is harmless.

### 3. Outside the HTML

Go through [`ref/outside-the-html.md`](ref/outside-the-html.md). The costliest
problems leave no trace in a crawl: a bot protection that turns Google away
while your own request gets 200, content that exists only after JavaScript runs,
a language switcher that leads to missing pages.

### 4. What Google sees

With access to Search Console (a service account, see the head of the script):

```bash
python "<this skill>/scripts/gsc-report.py" pages sc-domain:example.com --country pol --out pages.json
python "<this skill>/scripts/gsc-report.py" inspect sc-domain:example.com urls.txt --out inspect.json
```

- Always name the country when the business serves one. An average over all
  countries describes none of them.
- `inspect` a sample: the home page, two or three pages of each template, every
  page named in a blocker. Compare Google's canonical with the declared one.
- "Crawled - currently not indexed" on good, linked pages is a question about
  content and links, not a technical fault.

Without access, ask the owner for an export, or list it under "not checked".

### 5. The other halves

When these skills are installed, use them for their part and keep the findings
apart; otherwise say that the part was not covered.

- `page-quality-review`: is the content good, trustworthy and what the searcher
  wants? Give it three to five pages of each template, the most visited first.
- `gsc-regex`: which questions and intents bring people.
- `seo-deploy-check`: once fixes are planned, its checklist and build tests keep
  the problem from coming back.

### 6. Verify and rank

For each finding: confirm it by hand, find the cause (one template, one setting,
one import), and merge findings with the same cause into one. Then rank:

| Level | Meaning |
|---|---|
| **Blocker** | Keeps the home page, a whole template or pages with clicks out of the index |
| **Fix** | A fault with a known effect on single pages or on signals |
| **Opportunity** | Works, but could work better |
| **To confirm** | Needs the owner, Search Console, a log or a rendered page |

The script's level is a starting point. Raise what costs visits today, lower
what touches three forgotten pages.

### 7. Report

Write it to a Markdown file in the project, so that the next session and the next
audit can read it: `context/seo-audit-<host>-<date>.md`, or the folder where the
project already keeps such notes. The crawl folder is raw data and stays out of
commits; so does the report when the repository is public. In the language of
the owner, in this order:

1. **Summary**: three to five sentences. How many pages were read out of how
   many, the state of the site, the one thing to do first.
2. **Findings** by level. Each: what is wrong, evidence (URL and the line,
   header or status you saw), how many pages out of how many, why it matters,
   the fix and where to make it, how to check that it worked.
3. **Fine as it is**: what was checked and is right, and tool warnings you
   rejected, with the reason. It keeps the next audit from "fixing" them.
4. **Not checked**, and what access would be needed.
5. **Numbers for the next audit**: date, pages read, URLs in the sitemap, pages
   per template, pages with noindex, count per finding, clicks if known.

When there is an earlier report, compare by reading both, not with a script: say
which old findings are fixed, which remain and which are new, and explain every
number that moved by more than the site itself did. A sitemap that lost a fifth
of its URLs or a template that became noindex comes first. Differences in what
was read (limit, date, rules) are not changes of the site.

After the fixes are live, audit again. A check that
would also have passed before the fix proves nothing: name the exact value that
has to change.

## Files

- [`ref/checks.md`](ref/checks.md): every rule of the crawler
- [`ref/outside-the-html.md`](ref/outside-the-html.md): checks by hand
- [`ref/false-alarms.md`](ref/false-alarms.md): what is not a finding, and
  measuring mistakes to avoid
- `scripts/site-audit.mjs`, `scripts/gsc-report.py`: both explain themselves in
  their first lines. `scripts/lib/spokoseo.mjs` is generated from the free
  [Uper SEO Auditor](https://uper.pl) browser extension, which checks single
  pages after JavaScript has run.
