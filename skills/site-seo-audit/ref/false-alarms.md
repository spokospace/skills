# False alarms and measuring mistakes

Collected from audits of real sites. Read it before writing the report, above
all when another tool's findings are in play.

## Usually not a finding

| What a tool says | Why it is nothing |
|---|---|
| "98% of pages are orphans" | The crawl was capped at 20 or 50 pages |
| "Hundreds of redirects, inconsistent canonicals" | The tool cuts trailing slashes and asks for addresses the site never uses |
| The same URL twice in the sitemaps | A fresh article belongs in the main and in the news sitemap |
| No about, contact or privacy page, no author, no skip link | The tool looks for English words. Look at the page |
| Low text-to-HTML ratio, unused JavaScript | Not a ranking factor; often the advertising script |
| Missing `integrity` on a third-party script | A script its provider updates in place would break |
| Missing share buttons, social profiles, editorial policy | A product decision |
| Missing `twitter:image` | `og:image` is used instead |
| Icon link without text | It has an `aria-label` |
| Horizontal scroll on mobile, read from `width="1280"` | CSS decides. Look at 375 px |
| "Alternative page with proper canonical" in Search Console | Parameters and variants are folded as intended |
| 404 for `/page/null` or `/page/undefined` in the log | Some crawlers build such addresses themselves. Check that no page links there |
| A feed, a PDF or an image without a title or h1 | It is not a web page |
| An old address in a backlink tool | Its data may be months old. Request the address |

## The owner has already decided

Look for a record (docs, closed issues, earlier audits) and ask if there is
none. Typical decisions that look like mistakes:

- old or short pages that stay indexed,
- no street address, opening hours or ratings in structured data,
- AI crawlers blocked, or admitted,
- landing pages without links in the menu,
- limits for titles and descriptions the owner set for themselves.

Never propose `noindex`, deletion or merging for a large group as a routine fix.
Show the numbers (pages, clicks, impressions, links) and let the owner choose.
Estimates made from a rule are often off: count the pages it really matches.

## Measuring mistakes

- **Googlebot's name in curl** proves nothing about Google's access.
- **`grep -c "<loc>"`** counts lines. A sitemap on one line gives 1, full or
  empty. Count matches: `grep -o "<loc>" | wc -l`.
- **Counting links with the menu** gives every page in the menu the same number.
  Count links in the content (`bodyLinks` in `pages.jsonl`).
- **A pattern that expects `name` before `content`** misses tags: minifiers
  reorder attributes. Use a parser.
- **Averages over all countries** hide the market that matters.
- **Truncated output** is not a complete list. Count before saying "there is no".
- **The state before the deploy.** A cached page or a check that also passed on
  the old version shows nothing. Name the value that must change, and look for
  it in the live answer.
- **Scores of two versions of a tool** cannot be compared.
- **Laboratory timings** from one computer, perhaps behind a proxy, are upper
  bounds.
- **Backlinks from one source.** Search Console and commercial tools know
  largely different links.

## Fixes that cause the next problem

- **A 301 for a page that may come back.** Browsers keep it for a long time. Use
  302 until the decision is final.
- **Redirects for pages of a list that became shorter.** When the list grows
  again, the redirect hides a real page.
- **noindex on pagination** cuts off entries linked only from there.
- **Blocking in robots.txt to remove from the index.** Google can no longer read
  the noindex. Let it crawl until the pages are gone.
- **New structured data** that says more than the page shows.

## A second opinion

Another crawler is useful for finding what this one has no rule for, for example
[`@seomator/seo-audit`](https://github.com/seo-skills/seo-audit-skill) (MIT,
needs an installation). Treat its output as hints: group by cause, drop what
this page lists, and check every remaining finding by hand.
