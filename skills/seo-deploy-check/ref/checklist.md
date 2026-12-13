# What to check so a deploy does not break indexing

The meat only: 32 technical points in 7 sections. Tick each one, or record a named exception with a review date.

## English

### 1 · Indexing: can Google see it at all

- [ ] No stray `noindex`: meta robots, `googlebot` meta and `X-Robots-Tag` header clean on every indexable page.
- [ ] Exactly one absolute self-canonical per page, on the production origin — never staging, never a prefix match.
- [ ] One host only: `http`/`https`, `www`/apex and the platform hostname all 301 to the canonical host.
- [ ] Sitemap lists only canonical 200 URLs, is linked from `robots.txt` (`Sitemap:`) and submitted in Search Console.
- [ ] `robots.txt` blocks nothing indexable — including CSS/JS Google needs to render.
- [ ] Staging/preview is `noindex` or auth-walled, and that protection cannot leak into the production build.

### 2 · URLs and redirects

- [ ] Every changed/removed URL has a 301 to its closest live equivalent; the map is reviewed, not generated blind.
- [ ] No redirect chains or loops (A→B→C), no rule shadowing a page the build emits.
- [ ] Unknown URLs return a real 404 (not soft-404, not a redirect home); server errors return 5xx, not 200.
- [ ] One URL form enforced: trailing slash, case and `index.html` variants redirect to the canonical form.
- [ ] Internal links point at final URLs directly — no link relies on a redirect.

### 3 · Content in the HTML

- [ ] Main content, headings and links are in the served HTML, not injected after a click or only client-side.
- [ ] Unique `title` and meta description per indexable page; one `h1`, logical `h2`/`h3` order.
- [ ] Open Graph/Twitter tags present with a real 1200×630 image that resolves.
- [ ] Images: descriptive `alt`, dimensions set, WebP/AVIF, lazy below the fold, hero image preloaded.
- [ ] Multilingual: `hreflang` pairs mutual with self-alternate; single-language pages are named exceptions.

### 4 · Internal linking and structure

- [ ] No orphan pages: every important page is reachable by internal links, ideally within 3 clicks of home.
- [ ] No broken internal `href`/`src`, fragments match an existing `id`.
- [ ] Anchors describe the target; breadcrumbs present with `BreadcrumbList` where the hierarchy exists.
- [ ] Thin/duplicate listings (tags, filters, empty categories) are `noindex` or canonicalised by one written rule.

### 5 · Structured data

- [ ] JSON-LD parses on every template; `Organization`/`LocalBusiness`, `Article`/`Product` where they belong.
- [ ] Entities carry `@id`, references resolve, `sameAs` URLs are valid HTTPS, dates parse and are ordered.
- [ ] Rich Results Test / schema validator clean on one page per template before release.

### 6 · Performance (Core Web Vitals)

- [ ] LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 on mobile — field data if available, lab data otherwise.
- [ ] HTTPS everywhere, no mixed content; compression (brotli/gzip) and cache headers on static assets.
- [ ] No render-blocking bloat: critical CSS inlined or small, JS deferred, third-party scripts audited.
- [ ] Mobile version has the same content and links as desktop (mobile-first indexing).

### 7 · Automate it, then monitor

- [ ] Sections 1–5 run as tests on the built HTML (`dist/`) in CI and fail the build — parser, not regex.
- [ ] Exceptions are explicit `{ path, reason, reviewBy }`; stale or expired ones fail.
- [ ] Post-deploy smoke test: key URLs 200, canonical/`noindex` as expected, sitemap fetchable by Googlebot.
- [ ] Search Console: sitemap status “Success”, indexing report reviewed weekly, coverage drops investigated.
- [ ] Handing to an agent: brief names the artefact, the contracts above and seeded-failure acceptance tests.

## Polski

### 1 · Indeksowanie: czy Google w ogóle to widzi

- [ ] Brak przypadkowego `noindex`: meta robots, meta `googlebot` i nagłówek `X-Robots-Tag` czyste na każdej stronie indeksowalnej.
- [ ] Dokładnie jeden bezwzględny canonical na siebie, na produkcyjnym originie — nigdy staging, nigdy dopasowanie po prefiksie.
- [ ] Jeden host: `http`/`https`, `www`/apex i hostname platformy przekierowują 301 na host kanoniczny.
- [ ] Sitemapa zawiera tylko kanoniczne adresy 200, jest podlinkowana w `robots.txt` (`Sitemap:`) i zgłoszona w Search Console.
- [ ] `robots.txt` nie blokuje niczego indeksowalnego — w tym CSS/JS potrzebnych Google do renderu.
- [ ] Staging/preview ma `noindex` albo autoryzację, a ta ochrona nie może wyciec do buildu produkcyjnego.

### 2 · Adresy i przekierowania

- [ ] Każdy zmieniony/usunięty adres ma 301 na najbliższy żywy odpowiednik; mapa jest przeglądana, nie generowana w ciemno.
- [ ] Brak łańcuchów i pętli przekierowań (A→B→C), żadna reguła nie zasłania wygenerowanej strony.
- [ ] Nieistniejące adresy zwracają prawdziwe 404 (nie soft-404, nie redirect na główną); błędy serwera zwracają 5xx, nie 200.
- [ ] Jedna forma adresu wymuszona: trailing slash, wielkość liter i warianty `index.html` przekierowują na formę kanoniczną.
- [ ] Linki wewnętrzne wskazują wprost finalne adresy — żaden link nie opiera się na przekierowaniu.

### 3 · Treść w HTML

- [ ] Główna treść, nagłówki i linki są w serwowanym HTML, nie wstrzykiwane po kliknięciu ani tylko po stronie klienta.
- [ ] Unikalny `title` i meta description na każdej stronie indeksowalnej; jeden `h1`, logiczna kolejność `h2`/`h3`.
- [ ] Tagi Open Graph/Twitter obecne, z prawdziwym obrazem 1200×630, który się wczytuje.
- [ ] Obrazy: opisowy `alt`, ustawione wymiary, WebP/AVIF, lazy poniżej pierwszego ekranu, obraz hero preloadowany.
- [ ] Wielojęzyczność: pary `hreflang` wzajemne z self-alternate; strony jednojęzyczne to nazwane wyjątki.

### 4 · Linkowanie wewnętrzne i struktura

- [ ] Brak stron osieroconych: każda ważna strona osiągalna linkami wewnętrznymi, najlepiej do 3 kliknięć od głównej.
- [ ] Brak martwych wewnętrznych `href`/`src`, kotwice wskazują istniejące `id`.
- [ ] Anchory opisują cel; okruszki obecne z `BreadcrumbList` tam, gdzie istnieje hierarchia.
- [ ] Cienkie/zduplikowane listingi (tagi, filtry, puste kategorie) mają `noindex` albo canonical wg jednej spisanej reguły.

### 5 · Dane strukturalne

- [ ] JSON-LD parsuje się na każdym szablonie; `Organization`/`LocalBusiness`, `Article`/`Product` tam, gdzie ich miejsce.
- [ ] Encje mają `@id`, odwołania działają, adresy `sameAs` to poprawny HTTPS, daty się parsują i mają kolejność.
- [ ] Test wyników z elementami rozszerzonymi / walidator schema czysty na jednej stronie z każdego szablonu przed wydaniem.

### 6 · Wydajność (Core Web Vitals)

- [ ] LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1 na mobile — dane polowe, jeśli są, inaczej laboratoryjne.
- [ ] HTTPS wszędzie, brak mixed content; kompresja (brotli/gzip) i nagłówki cache na assetach statycznych.
- [ ] Brak blokującego render balastu: krytyczny CSS inline albo mały, JS odroczony, skrypty firm trzecich przeaudytowane.
- [ ] Wersja mobilna ma tę samą treść i linki co desktop (indeksowanie mobile-first).

### 7 · Zautomatyzuj, potem monitoruj

- [ ] Sekcje 1–5 działają jako testy na zbudowanym HTML (`dist/`) w CI i zatrzymują build — parser, nie regex.
- [ ] Wyjątki są jawne `{ path, reason, reviewBy }`; nieaktualne i przeterminowane zatrzymują build.
- [ ] Smoke test po deployu: kluczowe adresy 200, canonical/`noindex` jak oczekiwano, sitemapa pobieralna przez Googlebota.
- [ ] Search Console: status sitemapy „Sukces”, raport indeksowania przeglądany co tydzień, spadki pokrycia wyjaśniane.
- [ ] Zlecając agentowi: brief nazywa artefakt, kontrakty powyżej i testy akceptacyjne z zasianymi błędami.
