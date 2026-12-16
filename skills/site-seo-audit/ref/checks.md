# The crawler's rules

Read the entries of the rules that fired. "Harmless when" is where a finding
leaves the report or moves to "fine as it is". Links go to Google's
documentation.

The crawler raises `sitemap-noindex`, `sitemap-robots-blocked`,
`sitemap-http-error`, `sitemap-canonicalised`, `canonical-target` and
`canonical-home` to a blocker when they cover the home page or a whole template
of ten pages or more.

A **template** is a guess from the address: `/pl/blog/*`. "12 of 12" points to
the template or a setting, "2 of 300" to single entries.

## Reaching the site

| Rule | Cause and fix | Harmless when |
|---|---|---|
| `robots-error` | robots.txt answers 429 or 5xx. [Google pauses crawling](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec) of the host. Serve a static file | It was one slow answer: ask again a few times |
| `robots-html` | The server sends its web page for `/robots.txt`. Add the file, or let it answer 404 | |
| `home-not-indexable` | noindex, robots.txt, or a canonical to another address. Often a staging setting that went live | |
| `second-host` | `http://`, `www` or a platform address answers 200. Redirect it with a 301 at the server or CDN. A canonical is only a hint. "Another title" means a stale copy or a different site | It really is a different site |
| `host-redirect-temporary` | A 302 or 307 between hosts. Make it 301 or 308 | |
| `soft-404` | A missing page answers 200 or redirects to the home page. [Let it answer 404](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes) | |
| `address-variant` | `/Page`, `/page/` or `/page?utm_source=x` shows the page without naming the real address as canonical. Redirect, or set the canonical to the clean address | |
| `temporary-error` | Timeouts, 429 or 5xx also on retry. Says nothing about the page. If it repeats at a slower pace, Googlebot may meet the same limit | Your crawl caused it: try `--concurrency 1 --delay 1000` |

## Sitemap

| Rule | Cause and fix | Harmless when |
|---|---|---|
| `sitemap-missing` | None in robots.txt or at the usual addresses. Generate one | A small site where every page is linked |
| `sitemap-tiny` | Five URLs or fewer. A build that lost its data source looks exactly like this and still ends "successfully" | The site is that small |
| `sitemap-shrunk` | A fifth of the URLs are gone since the previous audit. Check the last build before anything else | Pages were removed on purpose |
| `sitemap-file` | A child sitemap cannot be read, is too large, lists relative addresses, or an index lists another index ([not supported](https://developers.google.com/search/docs/crawling-indexing/sitemaps/large-sitemaps)) | |
| `sitemap-foreign` | Other host or `http://`. The site address in the build configuration is wrong | The other host is verified in the same Search Console account |
| `sitemap-http-error`, `sitemap-redirect` | Removed or moved pages are still listed. List only final addresses | |
| `sitemap-noindex` | "Index this" and "do not" at once. Remove from the sitemap, or remove the noindex. Ask which was meant | |
| `sitemap-robots-blocked` | Google cannot read the page, [nor a noindex on it](https://developers.google.com/search/docs/crawling-indexing/block-indexing) | |
| `sitemap-canonicalised` | The page names another address. List that one, or correct the canonical | |
| `sitemap-slash` | `/a` in the sitemap, `/a/` as canonical. The generator and the server disagree: pick one form everywhere | Google usually copes, but every link costs a redirect |
| `not-in-sitemap` | Linked and indexable but not listed. Either add it, or ask whether it should be indexed at all: filters, tags, old language versions | Pagination (`/blog/2/`) |
| `lastmod-cluster` | Many pages changed in the same second: the build writes its own time. [Google uses lastmod only if it is consistently accurate](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap). Use the date of the last real change, or leave it out. In a git-based build a shallow clone also gives one date to every file | A bulk edit really changed them |
| `lastmod-wrong` | Not a valid date, or in the future | |

## Canonical and language versions

| Rule | Cause and fix | Harmless when |
|---|---|---|
| `canonical-target` | The canonical leads to a redirect, an error, a noindex page or one blocked in robots.txt. Point it at the final address | |
| `canonical-conflict` | Two different canonicals, often a plugin and a theme, or HTML and the `Link` header. [Use one method](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) | |
| `canonical-home` | Every page claims to be the home page: a fixed canonical in the layout | A page that really repeats the home page |
| `canonical-missing` | Add a canonical to the page itself | Few pages and no address variants |
| `canonical-noindex` | noindex and "that page instead of me" contradict each other. Keep the canonical for duplicates, noindex for pages that should vanish | |
| `canonical-changed` | Differs from the previous audit. Intended? | A planned move |
| `hreflang-return` | A names B, B does not name A. [The pair is ignored](https://developers.google.com/search/docs/specialty/international/localized-versions). Typical when only one language was published | |
| `hreflang-self` | The set leaves out its own page | |
| `hreflang-target` | The language version fails, redirects or is canonicalised away. Usually the address was built by adding `/en/` although the slug is translated | |
| `hreflang-code` | `en-UK` must be `en-GB`, `cz` must be `cs`. Two-letter language, then optionally a script (`zh-Hant`) or a country | |
| `lang-mismatch` | `<html lang>` and hreflang disagree. Google ignores `lang`, but screen readers do not | |

hreflang may stand in the HTML, the `Link` header or the sitemap; the crawler
reads all three. A missing `x-default` is no fault.

## Pages

| Rule | Cause and fix | Harmless when |
|---|---|---|
| `title-missing` | Write one | |
| `title-duplicate` | Several indexable pages share a title within one language. First ask whether all of them should exist | Pages of one paginated list |
| `h1-missing` | No heading that names the page. Several h1 are no fault | |
| `description-missing`, `description-duplicate` | Google writes its own snippet. Worth the work for pages with impressions and few clicks | Old or unimportant pages |
| `empty-html` | Fewer than 40 words in the HTML and scripts on the page. Compare with the rendered page, see `outside-the-html.md` | A gallery, a tool, a contact page |
| `first-image-lazy` | `loading="lazy"` on an image near the top delays the largest element. Load it eagerly with `fetchpriority="high"`. Check in a browser whether it is visible without scrolling | It is small or below the fold |
| `share-image` | The `og:image` address fails. Typical after a build renamed hashed files: use stable addresses for shared images | |
| `jsonld-invalid` | The block does not parse, so all of it is ignored. Usually an unescaped quote from a title | |
| `jsonld-fields` | A field Google requires for the rich result is missing. Add it only if the page shows it; never invent a rating or price | The rich result is not wanted |
| `jsonld-dangling` | `"@id": "#org"` with nothing of that name on the page. Define the entity on every page that refers to it | |

The crawler does not compare JSON-LD with the visible text. Do that by hand for
one page of each template: same name, price, date and language, no placeholder.

## Links

| Rule | Cause and fix | Harmless when |
|---|---|---|
| `link-broken` | One finding per target; the detail names a page that carries the link. "In menus only" means one template to fix | `/cdn-cgi/l/email-protection` is Cloudflare's email obfuscation: one setting, not hundreds of broken pages |
| `link-redirect` | Link to the final address. Several hops or `http://` first | |
| `orphan` | In the sitemap, but no crawled page links to it. Link it from related content. Only reported when every known page was read | Landing pages for campaigns |
| `menu-only` | Reached from the menu or footer, never from a text. Add links where a reader would want them | Contact, privacy, terms |

The header line "clicks from the home page" counts the shortest path. Pages five
or more clicks deep are usually reachable only through pagination: add category
pages or related links. "Not reached" in a partial crawl means little.

## Against other data

| Rule | Cause and fix | Harmless when |
|---|---|---|
| `search-page-lost` | Google still shows the page, and it fails, is noindex or names a different page as canonical. Restore it or redirect it to the closest page. A blocker when it had clicks | Removed on purpose without a successor |
| `listed-url-lost` | The same for the addresses from `--urls` | |
| `became-noindex`, `became-broken` | Changed since the previous audit. Find the release that did it | Intended |

## Not reported on purpose

Length of titles and descriptions ([Google sets no limit](https://developers.google.com/search/docs/appearance/title-link)),
word counts, text-to-HTML ratio, several h1, `priority` and `changefreq`,
missing `x-default`, missing llms.txt, meta keywords, security headers. If the
owner keeps their own limits, for example 60 characters for a title, count them
from `pages.jsonl` and report them as the owner's rule.
