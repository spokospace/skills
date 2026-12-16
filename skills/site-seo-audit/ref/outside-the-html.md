# What the crawl cannot see

Each check says what proves it. Without that proof the item goes to "to confirm"
or "not checked".

## Is Google turned away?

A bot protection (Cloudflare Bot Fight Mode, a WAF rule, a hoster's shield) can
block Google, Bing or AI crawlers while your own request gets 200. robots.txt
says nothing about it.

- **Not a proof:** `curl` with Googlebot's user agent. It comes from your
  address, not from Google's, so a 200 proves nothing, and a 403 may only mean
  that a fake Googlebot was caught.
- **Signs:** "Couldn't fetch" for a sitemap that opens in a browser (it may also
  appear for a day after submitting), URL Inspection with a failed fetch, a
  drop in the crawl statistics, pages missing from the index without a reason.
- **Proof:** the security events of the CDN filtered by the crawler's name, the
  server log, or "Test live URL" in Search Console. Ask the owner for them.

AI crawlers are the owner's choice. The script prints those blocked in
robots.txt; the CDN may block others without a trace there. Training crawlers
(GPTBot, Google-Extended) and search crawlers (OAI-SearchBot, PerplexityBot) are
separate decisions, and neither controls Google's AI Overviews.

## The audit itself is blocked

The script stops after five answers in a row from a bot protection and exits 2.
Do not work around the protection. Ask the owner to allow the audit's user agent
or your address, or slow down (`--concurrency 1 --delay 2000`) if the answers
were 429. Without either, report what could be read and stop there.

## Does the content need JavaScript?

The crawler reads the HTML the server sends. Open one page of each template in a
browser and compare: main text, title, canonical, robots, links, JSON-LD.

- Content, links or canonical only in the rendered page: Google usually gets
  them, later and less reliably; other crawlers mostly do not.
- Navigation built from buttons without `href`: no crawler follows it.
- A canonical or noindex that JavaScript changes: the server's version may win.

Without a browser, say that rendering was not checked.

## Language switcher

It is often built separately from hreflang, so one can be right and the other
broken. On one page of each template, follow every language link. It must lead
to the same page in the other language, or to a sensible parent, never to a 404
or always to the home page.

## Other copies of the site

The script tests `http://`, `www` and the hosts you name with `--host`. Ask for
the rest: staging, preview addresses, an old domain, the address of the
platform. Every copy should redirect, ask for a password, or answer with
`noindex`. Set noindex for one host only where the server can tell hosts apart:
a header for all of them takes the real site out of the index.

## Is it indexed?

- `site:` is an estimate. Use `gsc-report.py inspect` or the page indexing
  report.
- Compare Google's canonical with the declared one. If they differ for many
  pages, Google considers them duplicates: look at the content, not at the tag.
- "Alternative page with proper canonical tag" is the system working.
- "Crawled - currently not indexed": check depth, links from content, and
  whether the page adds anything. Then `page-quality-review`.

## Why did traffic fall?

Before looking for a fault, split the numbers: the country that matters, page
groups, queries with the brand and without, desktop and mobile.

- Impressions stable, clicks down: the snippet or the results page changed.
- Position down for a whole group: content, links or a Google update.
- Impressions gone for a whole template: technical. Look at the crawl.
- Two pages alternate for one query: they compete; choose one.

Check the dates of releases and of Google's
[updates](https://status.search.google.com/products/rGHU1u87FJnkP6W2GwMi/history),
and do not claim a cause from timing alone.

## Settings only the owner sees

Ask for these, if they matter: manual actions and security issues in Search
Console, removal requests, the control for appearing in Google's generative AI
features, a second property that holds older data.

## Speed

Not measured here. Use field data (Search Console's Core Web Vitals report or
PageSpeed Insights). A laboratory run from one machine is a hint for finding the
cause, not a verdict.
