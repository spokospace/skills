# Page quality checklist

Source: Search Quality Evaluator Guidelines, December 10, 2026, paraphrased. `§` is the section, `p` the PDF
page. "Check" lines are this skill's method, not the document's. "Must", "should" and "may" follow the document.

How the levels work:

- Harm, deception and spam are judged first and outrank everything else (§3.0 p19, §11.0 p93).
- One Low attribute is enough for Low (§5.0 p59), but a page with real High signs and one Low sign, or a few mild
  ones, can be Medium (§6.1 p69). A lack of suitable E-E-A-T cannot be offset by reputation (§5.1 p60).
- High needs the basics in order (useful purpose, no harm, a title that sums up the page, ads that do not interfere,
  adequate site information) plus at least one of: high-quality main content, positive reputation, high E-E-A-T
  (§7.0 p71).
- Between two ratings take the lower (§10.0 p92).

## 1 · Stop conditions: harm and deception (Lowest)

- [ ] The page exists to help visitors, not only its owner, and does not hide its purpose (§4.0 p29).
- [ ] No advice that could seriously harm health, money or safety, and no claim against expert consensus that
      could cause harm. Intent and the source's standing do not matter (§4.2 p32, §4.4 p34).
- [ ] Nothing that promotes, condones or incites hatred against a Specified Group (§4.3 p33): people defined by
      age, caste, disability, ethnicity, gender identity, immigration status, nationality, race, religion, sex,
      sexual orientation, veteran status, being victims of a major violent event or their kin, or another trait tied
      to systemic discrimination or marginalization. Not covered: criticism of ideas or objects; news, education and
      other pages that inform society; historical material that aims to capture the beliefs of its era; comedy and
      art, unless clearly mean-spirited or clearly harmful in another way.
      Check: comments too.
- [ ] The site is honest about itself: no false address, photo of a shop that does not exist, invented owner,
      author or credential, AI portrait presented as a real writer (§4.5.3 p37).
      Check: team and author pages, placeholder names, the same bio twice, theme demo testimonials.
- [ ] No claim of own testing or independence that is not true (§4.5.3 pp36–37).
      Check: search for "we tested", "our experts", "independent", "przetestowaliśmy", "niezależny"; ask for proof.
- [ ] Ads are not disguised as content or navigation, and each button does what its label says (§4.5.3 p37). An ad
      styled as a forum reply is in a Low example (p88).
- [ ] The main content is not deliberately blocked: overlays close without an action that benefits the site, ads
      do not push it out of sight, the text is readable (§4.5.4 p38).
- [ ] Forms ask only for data the purpose needs; no malware warning (§4.5.5 p38).
- [ ] Policies do not name another company. In the example on p49 that, together with thin contact data and borrowed
      trust logos, led to Lowest.
      Check: compare the company name, tax number, address and e-mail across contact, terms, returns, privacy and
      footer. Leftovers of a theme or of another client are the usual cause.

## 2 · Stop conditions: spam (Lowest)

- [ ] The page has main content, and it is usable. Lowest when the lack is deliberate or the text is gibberish
      (§4.6.1 p39); a single accidental case is often Low (§9.2 p85).
      Check: the built HTML for `undefined`, `null`, `NaN`, `[object Object]`, `{{`, `%s`, raw shortcodes, lorem
      ipsum, broken encoding, sentences with an empty slot ("The code is ."), policy pages that hold only
      "privacy policy here…".
- [ ] Nothing was injected: no unknown pages, hidden links, or a page full of unrelated spam comments (§4.6.2 p39).
- [ ] The domain was not bought for its old reputation and filled with unrelated, low-value content (§4.6.3 p40).
- [ ] No section by a third party that is there mainly because this domain ranks well (§4.6.4 p41). Freelance or
      sponsored content alone is not abuse. Ask the owner why it is hosted here.
- [ ] No mass of pages made for the owner with little value to visitors, whatever the method: AI, scraping,
      translation (§4.6.5 p42), templates (example p54).
      Check: take 10 pages of one template, remove the changing name, compare the rest.
- [ ] The main content is not all or almost all copied, paraphrased, embedded or generated with little to no
      effort, originality and added value. All of these together make it Lowest (§4.6.6 pp42–43). When much of the
      content is like that and only a small effort was added, it is Low (§5.2.1 p61).
      Check: search 2–3 distinctive sentences in quotation marks; look for chatbot leftovers ("as an AI
      language model").

## 3 · Main content

- [ ] The page does what it is for. Tools, carts and calculators are main content: use them (§3.2 p21).
      Check, in a guide: each heading is followed by the instruction it announces, not only by photos or asides.
- [ ] Effort, originality, and talent or skill are visible: own photos, data, measurements, experience, editing
      (§3.2 p21, §7.1 p72).
- [ ] Facts are right. Mild inaccuracies on an informational page are a sign of Low; many or harmful ones justify
      Lowest (§5.2 p60). Informational content matches expert consensus where there is one (§7.1 p72).
- [ ] The title says what the page is and the page delivers it. Slightly misleading or exaggerated is Low;
      extremely misleading is Lowest (§5.2 pp60–61, §4.0 p30). The document does not tell the `<title>` from the
      `h1`; check both, and `og:title`.
- [ ] **No filler** (§5.2.2 p62). The most helpful content should be near the top and prominent; supporting
      content goes lower. Low fits either of two cases: a large amount of low-quality filler, or a lot of
      prominent filler that makes the helpful content hard to find. In the recipe example (p67) ingredients at the top and a
      hard-to-find jump link were not enough.
      Check: count the screens and the blocks before the element that delivers the page's purpose, on a phone.
      Label each block: essential, supporting (move down), filler (cut). One short introduction is not a finding.
- [ ] **No mildly misleading claims** (§5.2.3 p62, new in December 2026). Misleading content that could harm
      should be Lowest; milder, Low. Clearly exaggerated claims about a harmless product may be Low.
      Check: list superlatives, "100%", "guaranteed", "No. 1", counters, countdowns, "was" prices, badges, star
      ratings. Each needs support on the page, and must agree with the specification and the terms.

## 4 · Dates and outdated content (§9.4 p91, new in December 2026)

Decide first whether the purpose needs current information.

- [ ] It does (business contact page, medical guidance; by the same logic prices, opening hours, instructions for
      current software): the information is current. Outdated and potentially harmful should be Low or Lowest.
- [ ] It does not (news and magazine articles, papers, stories): old content can be up to Highest if it was that good
      when it was made and a visitor can tell it is old. The owner must give that context, for example with a
      visible date or an archive note.
- [ ] No date makes old content look new. That should be Low or Lowest.
      Check: compare the visible date, `datePublished`, `dateModified`, sitemap `lastmod` and the year in the
      title. One "updated" date on hundreds of pages, or one equal to the last deploy, is a strong lead. The
      visible date is what misleads a reader; the others are evidence.

Good fixes: restore the original date, show "updated" only after a real change, add an archive note with a
link to the current page. Frequent updates do not make a page High, and no updates do not make it Low.

## 5 · Ads, overlays, supporting content

- [ ] They do not significantly distract from or interrupt the main content (§5.3 p62). One pop-up with a clear,
      easy close button is not a problem. Low: ads that follow the scroll and are hard to close, a forced app download,
      shocking images or titles in recommendation widgets.
      Check: a fresh browser profile on a phone; count the overlays that stack (consent, newsletter, chat, app)
      and try each close button, with the keyboard too.

## 6 · Who is responsible

- [ ] It is clear who runs the site and who made the content, to the degree the purpose needs (§2.5.2 pp16–17).
      On a product page or a company's home page the site itself is the creator, so no author is needed. An
      article should have an author, an organisation or an editorial team. On a forum an alias is enough.
- [ ] Sites that take payments or personal data, or ask for a password, must give extensive contact information
      (§4.5.1 p36). A shop with only an e-mail and a postal address is the document's example of too little
      (§5.5 p63). Nothing at all, there or on a YMYL page, should be Lowest (§4.5.1 p36). A hobby site that sells or
      takes payments follows this rule, not the lighter one for personal sites.
- [ ] A shop has payment, returns and exchange rules that a customer can find (§2.5.3 p18).
      Check: from a product page.
- [ ] Nothing about the site or the author is exaggerated. That is Low; deceptive is Lowest (§5.6 p63).

## 7 · E-E-A-T and reputation

- [ ] Trust first; experience, expertise and authority support it, and the mix depends on the topic (§3.4 p26).
      Name what would make this source trustworthy for this page, then look for it.
- [ ] There is evidence beyond the site's own claims: in the content itself or from others (§3.4 p27, §5.6 p63).
      Check: own use, photos, numbers, drawbacks, sources.
- [ ] No clear conflict of interest. A maker's or a paid author's "review" is less trustworthy (§3.4 p27), and a
      disclosure alone does not cure it (example p57).
      Check: is the relationship stated?
- [ ] YMYL advice comes from someone with the expertise; personal experience may be excellent when it is safe and
      agrees with consensus (§3.4.1 p28).
- [ ] Independent sources agree with what the site says about itself (§3.3 pp22–25). Read the reviews, not only
      the stars. A few complaints are normal. Credible reports of fraud make every page of the site Lowest
      (§4.5.2 p36).
      No reputation found for a small business means neither good nor bad.

## 8 · Page types

| Page | Enough | What lifts it | What sinks it |
|---|---|---|---|
| Shop, product | Works, honest title, adequate customer service information | Detailed product information, own products or photos, many genuine reviews, filters (pp75, 83, 130) | Thin contact data, another company's policies, exaggerated claims (pp49, 62, 63) |
| Small business | Own facts: what, where, when, contact | It is the authority on itself (p74); High is possible without a known reputation (p72) | Missing or old contact data |
| Article, guide | Delivers the title, accurate, edited | Own reporting, images, tests, depth, a competent author (pp74, 79, 81) | Paraphrase, common knowledge, filler, no expertise on YMYL (pp64–66) |
| Recipe, how-to | Complete steps that can be followed | Own images, comments from people who did it, documented attempts (pp70, 83) | A missing step, the recipe buried by filler and ads (pp66–67) |
| Tool, login, form | It works and it is clear whose it is | A trusted source for that tool (pp82–83). Little text is no fault | It does not work |
| Forum, Q&A (§9.3 pp87–90) | A new question without answers is generally Medium | First-hand detail from several people, an expert's post with photos | Shallow or dismissive answers; still no answer after a long time; harmful advice; ads styled as replies |
| Encyclopedia, glossary (§9.1 p85) | Accurate, with working references | Depth and a reputation for accuracy | One factual error can be enough |

## 9 · Error and empty pages (§9.2 pp85–86)

- [ ] The 404 page says what happened and helps people move on: that is often Medium. Real effort (a clear
      explanation, tips, a search) can make it High.
      Check: a made-up URL in every language and page type; the language, the links, whether the search works.
      A blank 404 gives the visitor nothing (§15.5 p156). Report it as Fix, and as Blocker when many old addresses lead
      to it after a migration; the guidelines do not rate this case separately.
- [ ] No page has a menu and a footer but no content and no message. One such page is often Low, even if it is
      temporary. The same on many pages should be Lowest, because it shows a lack of care for the site.
      Check: the size of the main text on a sample of every template, rendered in a browser; empty categories,
      tags and author archives.
