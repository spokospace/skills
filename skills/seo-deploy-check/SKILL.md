---
name: seo-deploy-check
description: Technical SEO deployment verification and SEO tests in CI - what to check so a deploy does not break indexing. Use when releasing or migrating a site, changing URLs/redirects/canonicals/robots/sitemap, adding build-time SEO checks to CI, reviewing a PR that touches routing, metadata, structured data or internal linking, or briefing an agent to implement or audit any of that. Covers the indexing contract (noindex, canonical, host, sitemap, robots), redirects and status codes, content in the served HTML, internal linking, structured data, Core Web Vitals, explicit exceptions with review dates, and post-deploy smoke tests with Search Console monitoring; for a migration, a second checklist adds the old-URL inventory, before/after measurement, analytics continuity, off-site references and the 30 days after launch. Technical checks only; an audit of a live site without a release belongs to site-seo-audit, content quality and query fit to page-quality-review; link building and local SEO are out of scope.
license: MIT
---

# SEO deploy check: what to verify so a deploy does not break indexing

One procedure for three roles: the **author** proves a release keeps its
indexing, the **reviewer** checks that proof, and the **agent brief** turns
the checklist into acceptance criteria. The full checklist lives in
[`ref/checklist.md`](ref/checklist.md) — 32 points in 7 sections. Read it
before judging anything; this file is the workflow around it. A migration
(new platform, domain or URL structure) adds
[`ref/migration.md`](ref/migration.md) — 29 points in 5 sections.

## Ground rules

- **Test the artefact that ships.** Checks read the built HTML (`dist/`,
  `out/`, the staging copy for SSR/CMS), parsed with a real HTML parser
  (`parse5`, `cheerio`, `DOMParser`), never regex over markup and never
  source files alone. One fast source-level check may stay (frontmatter
  schema, duplicate slugs, mutual translation pairs).
- **Empty inventory is a failure.** A check that examined zero pages is
  broken, not green. Every check prints its inventory (pages, links,
  schema nodes) so a silent coverage drop shows in the log.
- **Failure output is pasteable.** File, rule and offending value in every
  message — it goes into an issue or an agent prompt as-is.
- **Exceptions state expectations, they do not skip pages.** An exception
  is at least `{ path, reason, reviewBy }`, plus the expectations it
  carries (`expectNoindex`, `allowMissingCanonical`,
  `allowCrossOriginCanonical`). A stale exception (file gone) and an
  expired `reviewBy` fail the build.
- **Severity follows determinism.** Block on discovery/indexing contracts;
  editorial budgets, external-link status and other noisy checks start as
  warnings. A warning nobody reads gets promoted, narrowed or deleted.
- **Name the scope boundary.** What the check cannot see (`X-Robots-Tag`
  and other headers, status codes, external links, wildcard redirects) is
  written down and covered elsewhere — post-deploy smoke test or a
  scheduled checker — never silently skipped.

## Workflow

### 1. Before the release (author)

1. Identify the artefact: build output directory, or a crawlable staging
   copy for SSR/CMS. Note the production origin; every canonical and
   sitemap assertion compares against it by parsed `URL.origin`, not
   string prefixes.
2. Run the checklist sections in order — indexing first, it is the
   blocker. For each point: pass, fail, or named exception. No "probably".
3. URL changes ship with a reviewed redirect map: every renamed or moved
   URL 301s to its closest live equivalent, content removed on purpose
   returns 410, no chains, no rule shadowing an emitted page, internal links
   updated to final URLs.
4. Where a point can be automated, automate it in the same PR: checks in
   `postbuild`/CI that fail the build, with the exception list and scope
   boundary documented next to the code. `scripts/check-seo.mjs` covers the
   indexing contract on the built HTML; start there before writing your own.

### 2. Gates

Name the layers and do not confuse them: source check in `prebuild` →
post-build checks inside the build → fast `pre-push` hook (early feedback,
skippable with `--no-verify`, so never the only gate) → full gate before
merge → hosted build (Cloudflare Pages, Netlify, …) as the deployment
gate, re-running the checks. CI: required status check on the PR, pinned
action majors, and never cache the build output between runs.

### 3. After the deploy

1. Smoke test: key URLs return 200, canonical/`noindex` headers as
   expected, one host only (http/https, www/apex, platform hostname all
   301), sitemap fetchable by Googlebot (bot protection can challenge it).
   `scripts/redirect-check.mjs` runs the URL part: key URLs as 200 rows,
   host variants as 301 rows to the canonical host.
2. Search Console: sitemap status "Success", indexing report reviewed
   weekly, coverage drops investigated, not shrugged at.
3. Monthly: exceptions and translation debt audited, external links
   checked, ignored warnings promoted, narrowed or deleted.

### 4. Briefing an agent

The brief names: the artefact under test, the parser to use, the three
indexing sets (emitted routes, sitemap URLs, intended-indexable pages),
which checks already exist, and the production origin. Acceptance is
seeded failures, not a green run alone: a staging canonical, a stray
`noindex`, a shadowed redirect and a stale exception each fail the build;
the clean build passes. The agent reports inventory counts and the exact
commands run — "tests pass" without scope is not accepted. Merge and
deploy still need the owner's explicit approval; this skill authorises
verification, not release.

### 5. Migrations

A new platform, domain or URL structure runs
[`ref/migration.md`](ref/migration.md) on top of the main checklist, in its
order:

1. Before launch: the old-URL inventory comes from at least three sources
   (crawl, sitemap, Search Console pages with impressions in the last 16
   months) and the "before" measurement is saved (clicks per URL, conversions
   per channel, CrUX history). If the `page-quality-review` skill is installed,
   save the old pages too (`page-facts.mjs snapshot` on the same list). None of
   it can be done after the switch.
2. The redirect test runs the whole inventory on staging, then the same list
   on production right after the switch. The launch condition is 100%
   matching. `node "<this skill>/scripts/redirect-check.mjs" map.csv --base
   <staging origin>` does the staging run; the same map without `--base` the production one. A
   redirect that works does not show what the page lost: `page-facts.mjs compare`
   does, or a sample of each page type compared by hand.
3. Measurement and off-site references (GA4/GTM, Meta Pixel, Search Console
   verification, Google Ads final URLs, Merchant Center, Meta domain) are
   checked on launch day. The agent lists what each needs for the owner; it
   does not change ad, analytics or merchant accounts itself.
4. For 30 days: the indexing report every few days, 404s with impressions
   redirected the same day, a URL-by-URL comparison with "before". Redirects
   stay for at least a year.

## Scripts

Node 18+ scripts in [`scripts/`](scripts/), each with tests
(`node --test '<this skill>/scripts/*.test.mjs'`). Exit 0 = clean,
1 = findings (one pasteable line each: URL or file, rule, value), 2 = wrong
call or nothing checked.

- [`redirect-check.mjs`](scripts/redirect-check.mjs)
  `<map.csv> [--base <origin>]`: every row of an `old,status,target` map
  against what it says: the exact status (200, 301, 302, 307, 308, 404, 410),
  a Location that resolves to the target, a target that answers 200 (no
  chains), no `noindex` in `X-Robots-Tag` on 200 rows. No dependencies; run
  it from the project root. `--base` swaps every origin, so one map runs
  on staging and on production.
- [`check-seo.mjs`](scripts/check-seo.mjs)
  `--origin <url> [--dist dist] [--exceptions seo-exceptions.json]`: the
  indexing contract on the built HTML, read with `parse5` (installed in the
  project; the script finds it from the project root): stray `noindex`, one
  absolute canonical on the production origin, JSON-LD that parses. Exceptions
  carry a reason and `reviewBy`; a key with `*` is one written rule for a group
  (`tag/**`); stale and expired exceptions fail; redirect stubs are skipped.
  Wire it into `postbuild`.

Neither script replaces the checklist: headers other than `X-Robots-Tag`,
`robots.txt`, structured-data meaning and Search Console stay manual or
belong to the project's own checks.

## Reference

- [`ref/checklist.md`](ref/checklist.md) — the 32-point checklist
  (EN + PL), generated from the same data as the printable PDFs
  ([EN](https://spoko.space/downloads/seo-tests-checklist-en.pdf),
  [PL](https://spoko.space/downloads/seo-tests-checklist-pl.pdf)) that
  accompany <https://spoko.space/blog/seo-tests-in-ci/>.
- [`ref/migration.md`](ref/migration.md) — the 29-point migration checklist
  (EN + PL), generated from the PDFs
  ([EN](https://spoko.space/downloads/website-migration-checklist-en.pdf),
  [PL](https://spoko.space/downloads/website-migration-checklist-pl.pdf)) that
  accompany <https://spoko.space/blog/website-migration-without-losing-traffic/>.
