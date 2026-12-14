# Website migration without losing traffic

No fluff: 29 points in 5 sections, for a new platform, a new domain or a new URL structure. Run it together with [`checklist.md`](checklist.md): the new site still has to pass every indexing check.
Generated from the same data as the printable PDF companions of <https://spoko.space/blog/website-migration-without-losing-traffic/>
([EN](https://spoko.space/downloads/website-migration-checklist-en.pdf), [PL](https://spoko.space/downloads/website-migration-checklist-pl.pdf));
the source of truth is `scripts/generate-migration-checklist-pdf.mjs` in spokospace/spoko.space.

## English

### 1 · Before launch

- [ ] Old URLs collected from at least three sources: a crawl, the sitemap and the Search Console pages with impressions in the last 16 months (plus the CMS API, if there is one).
- [ ] “Before” measurement saved: clicks and impressions per URL, conversions per channel, Core Web Vitals per key template and the CrUX history.
- [ ] 1:1 redirect map: every old URL to one new URL with the same content, starting with URLs that carry traffic and links. Removed content returns 410; nothing is sent to the home page.
- [ ] Titles, descriptions, headings and structured data keep their content; only the URLs in canonicals, `hreflang` and schema change, to the new ones. Rewrites wait until the move is done.
- [ ] Internal links, canonicals, `hreflang`, URLs in structured data and the new sitemap use the final URLs, not old ones that redirect.
- [ ] Redirect test written and passing on staging: every URL on the list returns what the map says, 200, a 301 to its mapped target or 410. The launch condition is 100%.
- [ ] Date chosen away from the busiest season and Friday afternoons. The old site keeps running until the production test passes, and the condition for switching back is written down.
- [ ] Changes split where possible: domain, platform and layout one at a time.

### 2 · Launch day

- [ ] Rules that run in front of yours checked (CDN redirect rules, Page Rules, the hosting panel); no old rule takes over the new paths.
- [ ] The number of rules fits the limit of the redirect file or panel.
- [ ] `noindex`, `Disallow: /` and the other staging blocks removed from production.
- [ ] The same redirect test run on production right after the switch, on the same URL list.
- [ ] New sitemap submitted, old one kept for the duration of the move; the change of address reported when the domain changes.
- [ ] One host only: `www`, the bare domain and the hosting address all 301 to the canonical host.

### 3 · Measurement: analytics and Core Web Vitals

- [ ] Same GA4 property and measurement ID, same event and key event names, consent banner firing in the same order; checked on staging in Tag Assistant or DebugView.
- [ ] Meta Pixel and the other tags send their events on the new site; a new payment gateway added to the GA4 unwanted referrals.
- [ ] Search Console: the new property verified before launch, the old one still verified after it.
- [ ] On production: page views in GA4 Realtime, a test conversion in DebugView, events in Meta Events Manager, an annotation with the switch date.

### 4 · Outside the site

- [ ] Google Ads final URLs point at the new addresses. A final URL that redirects to another domain gets the ad disapproved unless Google approved it in advance.
- [ ] Merchant Center: the new domain verified and claimed on launch day, the feed refetched with the new product links.
- [ ] The new domain verified in Meta Business Manager.
- [ ] The website link updated in the Google Business Profile, social profiles, email signatures and newsletter templates; the owners of the most valuable links asked to update theirs.

### 5 · 30 days after launch

- [ ] Search Console page indexing checked every few days: “Page with redirect” grows, old URLs leave the index, 404s do not grow.
- [ ] Every 404 that gets impressions gets a redirect the same day.
- [ ] Clicks and impressions compared with the “before” measurement URL by URL, not only in total.
- [ ] Conversions per channel back where they were. A jump in direct traffic or in referrals from your own domain means a tag is missing.
- [ ] Core Web Vitals compared with “before”: CrUX shows a full 28-day window about four weeks after the switch, your own RUM from the first day.
- [ ] Redirect chains removed, so every rule leads straight to the target.
- [ ] Redirects kept for at least a year.

## Polski

### 1 · Przed startem

- [ ] Stare adresy zebrane z co najmniej trzech źródeł: crawl, mapa witryny i strony z wyświetleniami w Search Console z ostatnich 16 miesięcy (plus API CMS-a, jeśli je ma).
- [ ] Pomiar „przed” zapisany: kliknięcia i wyświetlenia dla każdego adresu, konwersje według kanałów, Core Web Vitals dla najważniejszych szablonów i historia CrUX.
- [ ] Mapa przekierowań 1:1: każdy stary adres prowadzi do jednego nowego z tą samą treścią, zaczynając od adresów z ruchem i linkami. Treść usunięta celowo zwraca 410, nic nie trafia na stronę główną.
- [ ] Tytuły, opisy, nagłówki i dane strukturalne zachowują treść, a w adresach kanonicznych, `hreflang` i schema zmieniają się tylko adresy na nowe. Przepisywanie czeka na koniec przenosin.
- [ ] Linki wewnętrzne, adresy kanoniczne, `hreflang`, adresy w danych strukturalnych i nowa mapa witryny używają docelowych adresów, a nie starych z przekierowaniem.
- [ ] Test przekierowań napisany i zielony na stagingu: każdy adres z listy zwraca to, co mówi mapa, czyli 200, 301 na przypisany cel albo 410. Warunek startu to 100%.
- [ ] Termin z dala od sezonu i piątkowych popołudni. Stara strona działa, dopóki nowa nie przejdzie testu na produkcji, a warunek powrotu jest spisany.
- [ ] Zmiany rozłożone, jeśli się da: domena, platforma i wygląd po kolei.

### 2 · Dzień startu

- [ ] Sprawdzone reguły, które działają przed Twoimi (przekierowania w CDN, Page Rules, panel hostingu). Żadna stara reguła nie przejmuje nowych ścieżek.
- [ ] Liczba reguł mieści się w limicie pliku albo panelu przekierowań.
- [ ] `noindex`, `Disallow: /` i inne blokady ze stagingu usunięte z produkcji.
- [ ] Ten sam test przekierowań uruchomiony na produkcji zaraz po przełączeniu, na tej samej liście adresów.
- [ ] Nowa mapa witryny zgłoszona, stara zostaje na czas przenosin. Przy zmianie domeny zgłoszona zmiana adresu.
- [ ] Jeden host: wersja z `www`, bez `www` i adres hostingu przekierowują 301 na host kanoniczny.

### 3 · Pomiar: analityka i Core Web Vitals

- [ ] Ta sama usługa GA4 i identyfikator pomiaru, te same nazwy zdarzeń i zdarzeń kluczowych, baner zgód w tej samej kolejności. Sprawdzone na stagingu w Tag Assistant albo DebugView.
- [ ] Piksel Meta i pozostałe tagi wysyłają zdarzenia na nowej stronie. Nowa bramka płatności dopisana do niechcianych odesłań w GA4.
- [ ] Search Console: nowa usługa zweryfikowana przed startem, stara pozostaje zweryfikowana po nim.
- [ ] Na produkcji: odsłony w raporcie Czas rzeczywisty, testowa konwersja w DebugView, zdarzenia w Menedżerze zdarzeń Meta i adnotacja z datą przełączenia.

### 4 · Poza stroną

- [ ] Końcowe adresy URL w Google Ads prowadzą na nowe adresy. Reklama, której końcowy URL przekierowuje na inną domenę, zostanie odrzucona, chyba że Google wcześniej to zatwierdził.
- [ ] Merchant Center: nowa domena zweryfikowana i z prawami zgłoszonymi w dniu startu, plik produktowy pobrany od nowa z nowymi linkami.
- [ ] Nowa domena zweryfikowana w Meta Business Manager.
- [ ] Link do strony zmieniony w Profilu Firmy w Google, profilach społecznościowych, stopkach maili i szablonach newslettera. Właściciele najcenniejszych linków poproszeni o zmianę.

### 5 · 30 dni po starcie

- [ ] Raport stron w Search Console sprawdzany co kilka dni: rośnie „Strona zawiera przekierowanie”, stare adresy wypadają z indeksu, liczba błędów 404 nie rośnie.
- [ ] Każdy błąd 404 z wyświetleniami dostaje przekierowanie tego samego dnia.
- [ ] Kliknięcia i wyświetlenia porównane z pomiarem „przed” adres po adresie, nie tylko w sumie.
- [ ] Konwersje według kanałów wróciły na swój poziom. Skok ruchu bezpośredniego albo odesłań z własnej domeny oznacza, że brakuje tagu.
- [ ] Core Web Vitals porównane z pomiarem „przed”: CrUX pokaże pełne 28 dni po mniej więcej czterech tygodniach, własny RUM od pierwszego dnia.
- [ ] Łańcuchy przekierowań usunięte, każda reguła prowadzi prosto do celu.
- [ ] Przekierowania zostają na co najmniej rok.
