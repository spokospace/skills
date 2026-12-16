# Query fit: does this page serve the query that brings people to it

Based on parts 2 and 3 of the Search Quality Evaluator Guidelines (December 10, 2026), paraphrased. Raters judge a
search result; applying it to one page and a list of queries is this skill's adaptation. Give one verdict per
**query and page**, for a named country and language. Never one score per page.

## 1 · Read the query

- **Locale first.** Would someone in another city or country need a different page? Only then does location matter
  (§12.3 p98). A place named in the query wins over where the person is (§12.4 p99).
- **Meaning and intent are two things** (§12.1 p95). Find the likely meaning, then what the person wants to do. If it
  stays unclear, write "intent unclear, not assessed".
- **Every important word counts**: a year, model, size, place, "not", "without" (§12.5.1 p100, §13.6 p140). But do not
  invent needs the words do not express.
- **Assume current** unless the query names an older year or model (§12.6 p103, §18.0 p164).
- **Ranking is not proof.** Do not read the meaning only from the results page (§12.2 p97), and do not argue that a
  page fits because it ranks.

## 2 · Intent

| Intent | The page must offer | It fails when |
|---|---|---|
| **Know**: learn, compare, get ideas (§12.7.1 p104) | Accurate, trustworthy coverage of the aspect asked about | Only a related topic is covered; the facts are wrong or badly outdated |
| **Know Simple**: one fact or a short list (§12.7.1 p104) | The exact answer, stated plainly | The answer is missing or wrong. Having to infer it is already a drawback (p139) |
| **Do**: buy, download, calculate, book (§12.7.2 p106) | A function that works easily and reliably | The function is broken. Not taking the stated parameter is a drawback |
| **Website**: reach a site or one page of it (§12.7.3 p107) | To be exactly that page | It is another page: "brand + login" lands on the home page (our example) |
| **Visit in person** (§12.7.4 p108) | Address, map or directions, hours, phone, for the right place | Wrong city. Too far for this kind of business is a drawback (p136) |

Many queries carry several intents (§12.7.5 p111). Serving one likely intent very well is enough (§13.3 p129).
Product queries are usually mixed: people research, compare and browse before they buy, and pages that let them do
that deserve high ratings (§21.0 p170). A bare buy button seldom does.

## 3 · Multi-part queries (§12.7.6 p112, new in December 2026)

One need described by several conditions: a quiet restaurant with comfort food that lets a dog in. All conditions
have to hold together.

1. Split the query into parts and mark which are critical.
2. For each part, quote the passage that satisfies it, or write "missing".
3. Check that the parts hold for the **same** product, place or service, not for different items on a list.

| Covered (§13.7 p148) | Verdict |
|---|---|
| All parts | HM, if something about the page also stands out |
| The most important parts | MM |
| Some or few parts, but still some value | SM |
| So little, or without the most important parts, that the page is useless | FailsM |

Example from p143: a general comparison of two ice cream shops fails a query about their non-dairy options.
Both names match; the question is untouched.

## 4 · The scale (§13.7 p148)

| Verdict | Deciding question |
|---|---|
| **FullyM**, Fully Meets | Does nearly everyone want exactly this page (a brand, a site, "brand + section")? Most queries have no such result |
| **HM**, Highly Meets | Very helpful, all key needs covered, accurate, and you can **name** what stands out: depth, own experience, expertise, functions, up to date, local (§13.3 p129) |
| **MM**, Moderately Meets | Helpful, nothing wrong, nothing that stands out. An opportunity, not a fault |
| **SM**, Slightly Meets | Some value with a clear drawback: partial, less expert, slightly outdated, too narrow, awkward function |
| **FailsM**, Fails to Meet | Useless for almost everyone: another topic, place, year or language; the answer missing or wrong; a broken function; only the keywords match (§13.6 pp140–147) |

HM+ exists for a special case, a query with exactly two strong intents (§13.2.3 p126). It does not mean "very good HM".

## 5 · Frequent mismatches on real sites

- **Wrong level** (§17.0 pp160–163). For a broad query a category or overview usually fits, and the main page of a
  well-known brand can be very helpful too; one hotel of a chain is too narrow for "hotels". Helpfulness decides,
  not the level itself.
- **Wrong language** (§23.0 pp174–178). Judge the page, not its title in the results (§15.4.1 p154). For a Polish
  query an English page is of little or no use when most people in the country cannot read it, also when the query
  is only a brand or model name. Exceptions: the English site of a global company is what they want, or the answer is
  a part number, command or specification.
- **Wrong market** (§22.1 p172, example p141). A correct page for another place is useless where the place matters.
  Say which country the prices, tax, rules and delivery are for.
- **Outdated** (§18.0 p164). Sort the queries into "changes" (prices, models, rules, events) and "timeless". Only the
  first group needs recent content.
- **A definition nobody asked for** (§24.0 p179). "What is a shoe?" at the top of a shoe category serves no buyer.
- **Two pages, one need** (§30.2 p186). The same main content at two URLs, and nobody would want both.

## 6 · Doing it

1. Take the query and page pairs with the most impressions from Search Console. Keep brand queries apart: success
   there says nothing about quality (§14.0 p149). The `gsc-regex` skill has filters for questions, buying intent and
   long queries.
2. Per pair: intent, critical words, verdict, the reason with a quote, the drawback in a few words.
3. For SM and FailsM choose the remedy: improve this page, point the query to a better existing page (internal
   links, titles), or create the missing page. A good page for the wrong query needs no rewriting.
