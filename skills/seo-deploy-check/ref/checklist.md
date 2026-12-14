# What to check so a deploy does not break indexing

No fluff: 32 technical points in 7 sections. Tick each one, or record a named exception with a review date.
Generated from the same data as the printable PDF companions
([EN](https://spoko.space/downloads/seo-tests-checklist-en.pdf), [PL](https://spoko.space/downloads/seo-tests-checklist-pl.pdf));
the source of truth is `scripts/generate-seo-checklist-pdf.mjs` in spokospace/spoko.space.

## English

### 1 · Indexing: can Google see it at all

- [ ] No stray `noindex`: meta robots, `googlebot` meta and `X-Robots-Tag` header clean on every indexable page.
- [ ] Every indexable page has exactly one absolute self-canonical on the production origin, never staging; checks compare the parsed origin, not a string prefix.
- [ ] One host only: `http`/`https`, `www`/apex and the platform hostname all 301 to the canonical host.
- [ ] Sitemap lists only canonical 200 URLs, is linked from `robots.txt` (`Sitemap:`) and submitted in Search Console.
- [ ] `robots.txt` blocks nothing indexable — including CSS/JS Google needs to render.
- [ ] Staging/preview is `noindex` or auth-walled, and that protection cannot leak into the production build.

### 2 · URLs and redirects

- [ ] Every changed URL has a 301 to its closest live equivalent and content removed on purpose returns 410; the map is reviewed, not generated blind.
- [ ] No redirect chains (A to B to C) or loops, no rule shadowing a page the build emits.
- [ ] Unknown URLs return a real 404 (not soft-404, not a redirect home); server errors return 5xx, not 200.
- [ ] One URL form enforced: trailing slash, case and `index.html` variants redirect to the canonical form.
- [ ] Internal links point at final URLs directly — no link relies on a redirect.

### 3 · Content in the HTML

- [ ] Main content, headings and links are in the served HTML, not injected after a click or only client-side.
- [ ] Unique `title` and meta description per indexable page; one `h1`, logical `h2`/`h3` order.
- [ ] Open Graph/Twitter tags present with a real 1200×630 image that resolves.
- [ ] Images: descriptive `alt`, dimensions set, WebP/AVIF, lazy below the fold; the LCP image is never lazy and gets `fetchpriority="high"`.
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

- [ ] On mobile, at the 75th percentile: LCP within 2.5 s, INP within 200 ms, CLS at most 0.1, from CrUX or your own RUM. Field data if you have it, lab data otherwise (lab tests have no INP; TBT stands in).
- [ ] HTTPS everywhere, no mixed content; compression (brotli/gzip) and cache headers on static assets.
- [ ] No render-blocking bloat: critical CSS inlined or small, JS deferred, third-party scripts audited.
- [ ] Mobile version has the same content and links as desktop (mobile-first indexing).

### 7 · Automate it, then monitor

- [ ] Whatever in sections 1–5 the built HTML (`dist/`) can show runs as CI tests that fail the build, read with a parser, not regex. Headers, status codes and redirects go to the post-deploy smoke test.
- [ ] Exceptions are explicit `{ path, reason, reviewBy }`; stale or expired ones fail.
- [ ] Post-deploy smoke test: key URLs 200, canonical/`noindex` as expected, sitemap fetchable by Googlebot, analytics (GA4/GTM, Meta Pixel) still sending page views and conversions after consent.
- [ ] Search Console: sitemap status “Success”, indexing report reviewed weekly, coverage drops investigated. CrUX covers a rolling 28-day window, so a deploy shows there weeks later; RUM (e.g. SpeedCurve, DebugBear) shows it sooner.
- [ ] Handing it to an agent: the brief names what to test, the contracts above, and acceptance tests that seed known failures.

## Polski

### 1 · Indeksowanie: czy Google w ogóle to widzi

- [ ] Żadna strona indeksowalna nie ma przypadkowego `noindex` w meta robots, meta `googlebot` ani w nagłówku `X-Robots-Tag`.
- [ ] Każda strona indeksowalna ma dokładnie jeden bezwzględny canonical na siebie w domenie produkcyjnej, nigdy na stagingu. Test porównuje sparsowany origin, a nie początek adresu.
- [ ] Strona działa pod jednym hostem: `http`, wersja z `www` lub bez `www` i adres platformy hostingowej przekierowują 301 na host kanoniczny.
- [ ] Sitemapa zawiera tylko adresy kanoniczne, które zwracają 200, jest podlinkowana w `robots.txt` (`Sitemap:`) i zgłoszona w Search Console.
- [ ] `robots.txt` nie blokuje niczego, co ma być w indeksie, ani plików CSS i JS, których Google potrzebuje do renderowania.
- [ ] Staging i podglądy mają `noindex` albo są za logowaniem, a ta blokada nie trafia do buildu produkcyjnego.

### 2 · Adresy i przekierowania

- [ ] Każdy zmieniony adres ma 301 na najbliższą działającą stronę, a treść usunięta celowo zwraca 410. Mapę przekierowań ktoś przegląda, zamiast tylko generować ją skryptem.
- [ ] Przekierowanie prowadzi od razu do celu, bez łańcuchów (A do B do C) i pętli, a żadna reguła nie przykrywa strony, którą generuje build.
- [ ] Nieistniejący adres zwraca prawdziwe 404 (nie soft 404 i nie przekierowanie na główną), a błąd serwera 5xx, nie 200.
- [ ] Każdy adres ma jedną formę: warianty z ukośnikiem na końcu lub bez, z wielkimi literami i z `index.html` przekierowują na kanoniczny.
- [ ] Linki wewnętrzne prowadzą wprost do docelowych adresów i żaden nie przechodzi przez przekierowanie.

### 3 · Treść w HTML

- [ ] Główna treść, nagłówki i linki są w HTML-u z serwera, a nie pojawiają się dopiero po kliknięciu albo po wykonaniu JavaScriptu.
- [ ] Każda strona indeksowalna ma unikalny `title` i meta description, jeden `h1` i nagłówki `h2`/`h3` w logicznej kolejności.
- [ ] Strona ma tagi Open Graph i Twitter z obrazem 1200×630, który naprawdę się wczytuje.
- [ ] Obrazy mają opisowy `alt`, wymiary i format WebP/AVIF, a poniżej pierwszego ekranu ładują się leniwie. Obraz LCP nigdy nie jest leniwy i ma `fetchpriority="high"`.
- [ ] Wersje językowe wskazują się nawzajem w `hreflang` i każda wskazuje też siebie, a strona bez tłumaczenia jest wpisana na listę wyjątków.

### 4 · Linkowanie wewnętrzne i struktura

- [ ] Nie ma stron osieroconych: do każdej ważnej prowadzi link, najlepiej do 3 kliknięć od głównej.
- [ ] Żaden wewnętrzny `href` ani `src` nie prowadzi donikąd, a link do fragmentu strony trafia w istniejące `id`.
- [ ] Tekst linku mówi, dokąd prowadzi, a tam, gdzie jest hierarchia, strona ma okruszki z `BreadcrumbList`.
- [ ] Ubogie i powielone listy (tagi, filtry, puste kategorie) mają `noindex` albo canonical według jednej, spisanej reguły.

### 5 · Dane strukturalne

- [ ] JSON-LD parsuje się bez błędów w każdym szablonie, a `Organization`/`LocalBusiness` i `Article`/`Product` są tam, gdzie pasują.
- [ ] Encje mają `@id`, odwołania działają, `sameAs` to poprawne HTTPS, a daty się parsują i idą po kolei.
- [ ] Przed wydaniem po jednej stronie z każdego szablonu przechodzi bez błędów Test wyników z elementami rozszerzonymi albo walidator schema.org.

### 6 · Wydajność (Core Web Vitals)

- [ ] Na telefonach w co najmniej 75% wizyt LCP mieści się w 2,5 s, INP w 200 ms, a CLS w 0,1 według CrUX albo własnego RUM. Bez danych od użytkowników zostaje test laboratoryjny (INP zastępuje tam TBT).
- [ ] Strona działa po HTTPS bez mixed content, a pliki statyczne mają kompresję (brotli/gzip) i nagłówki cache.
- [ ] Nic zbędnego nie blokuje renderowania: krytyczny CSS jest wbudowany albo mały, JS odroczony, a skrypty zewnętrzne przejrzane.
- [ ] Wersja mobilna ma tę samą treść i linki co desktop (indeksowanie mobile-first).

### 7 · Zautomatyzuj, potem monitoruj

- [ ] Punkty z sekcji 1–5 widoczne w `dist/` sprawdzają testy w CI (parser, nie regex), które zatrzymują build. Nagłówki, kody i przekierowania sprawdza smoke test.
- [ ] Każdy wyjątek ma postać `{ path, reason, reviewBy }`. Wyjątek dla usuniętej strony albo po terminie przeglądu zatrzymuje build.
- [ ] Po deployu smoke test sprawdza, czy kluczowe adresy zwracają 200, canonical i `noindex` są takie, jak trzeba, Googlebot może pobrać sitemapę, a analityka (GA4/GTM, piksel Meta) po zgodzie nadal wysyła odsłony i konwersje.
- [ ] W Search Console sitemapa ma stan „Sukces”, a raport indeksowania przeglądasz co tydzień i wyjaśniasz każdy spadek. CrUX obejmuje ostatnie 28 dni, więc regresję po deployu szybciej pokaże RUM (np. SpeedCurve, DebugBear).
- [ ] Gdy zlecasz to agentowi, brief mówi, co testować, wymienia kontrakty z tej listy i testy akceptacyjne z celowo wprowadzonymi błędami.
