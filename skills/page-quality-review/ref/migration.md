# Migration and redesign: what did the pages lose

The guidelines do not discuss migrations. This file is this skill's reading of which of their criteria a move
tends to break. Addresses, redirects, canonicals and tracking belong to `seo-deploy-check` (its migration checklist);
run both. A redirect test passes when the URL lands somewhere. This one asks whether the person still gets what they
came for.

Run the commands below from the root of the project that has `parse5`; `<this skill>` is the folder this skill is
installed in.

## 1 · Before the switch

- [ ] Snapshot: `node "<this skill>/scripts/page-facts.mjs" snapshot map.csv --out before.json`, on the same URL list
      as the redirect map. Afterwards the old pages are gone, and only an archive or a backup can replace it.
- [ ] Screenshots of every page type, phone and desktop.
- [ ] Search Console query and page pairs for the URLs with the most impressions.
- [ ] A list of what works on the old site: forms, search, filters, calculators, cart, downloads, login.
- [ ] Old content cleaned **before** the import: spam comments, injected pages and links.
- [ ] The history of a newly bought domain checked in a web archive.

## 2 · On staging, again on production

`node "<this skill>/scripts/page-facts.mjs" compare before.json --map map.csv --base <staging origin>`, later without
`--base`. What each rule means:

| Rule | Look for | Criterion |
|---|---|---|
| `unreadable` | The new page did not load, or is not HTML | §15.5 p156 |
| `redirected` | The address leads on to another page than planned | §17.0 p160 |
| `main-text` | Truncated or unmapped fields, tabs and accordions not imported, text loaded only by script | §3.2 p21, §9.2 p85 |
| `title`, `h1` | Titles shifted between records, a generic pattern, an added promise | §2.4.1 p13, §5.2 p60 |
| `sections` | Lost specification, FAQ, warnings, sources | §3.2 p21 |
| `author` | Everyone became "admin"; the name is only in the markup, not on the page | §2.5.2 p16 |
| `date-published`, `date-modified`, `date-visible` | The import or build date shown as the article's date | §9.4 p91 |
| `trust-links` | About, contact, terms, returns or delivery missing from the new footer | §4.5.1 p36, §5.5 p63 |
| `media` | Lost galleries, tables, videos. Own photos replaced with stock do not show here: look | §7.1 p72 |
| `json-ld` | Technical, not from the guidelines: pass it to the technical audit | – |

A finding can be intended. Ask, then write the decision down. A clean comparison does not prove the page works:
do section 3 too.

## 3 · By hand, for each page type

- [ ] Functions return real results, not only a 200: search, filters, variants, cart, calculator, forms (to the right
      mailbox), downloads.
- [ ] Customer reviews, comments, ratings and the answers in forum threads came over, with their original dates and
      authors.
- [ ] "Sponsored" labels, affiliate disclosures, safety warnings, "archive" and "old version" notes still show.
- [ ] No theme demo content: team, testimonials, counters, addresses, policies.
- [ ] Policies and contact data name the current company, in every language.
- [ ] On a phone, the element that delivers the page's purpose is not lower than before: new hero, slider,
      newsletter box, intro text above the product list.
- [ ] Overlays that were added separately do not stack, and each one closes.
- [ ] No new mass of empty or near-identical pages: tags, filters, authors, cities, languages. Compare the number of
      URLs per page type.
- [ ] Each language version has its main content in that language.
- [ ] The 404 page kept its message, links and search, in every language.
- [ ] Old text is still readable: inline colours on a new or dark background.

## 4 · Query by query

For the saved pairs, follow the redirect to the final page and give two verdicts, before and after
([`query-fit.md`](query-fit.md)). Typical drops:

- a product, city or model page redirected to its category: the critical word of the query is gone;
- several services merged into one general page;
- "brand + login", "brand + returns" or "brand + careers" landing on the home page;
- a language version redirected to English "for now";
- a fact that lived in a table or custom field and was not mapped;
- everything without a match sent to the home page: the visitor is not even told the page is gone. A clear 404 or 410
  is more honest.

Without a "before", write "before: unknown". Do not reconstruct it from memory.

## 5 · After the switch

- [ ] If the name or domain changed: the about page says so, reputation is searched under both names, and the old
      domain is kept and renewed.
- [ ] One page broken is an isolated fault; the same template broken is systemic (§9.2 p85) and goes first.
- [ ] Rewrites, merged pages and refreshed articles wait until the move has settled, so a change in traffic has one
      cause.
