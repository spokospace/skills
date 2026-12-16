// Turns the crawled pages into findings. No network here: the same pages always give the same findings.

import { bareHost, isWebAddress, strictKey, upperEscapes } from './fetch.mjs';
import { isLikelyIntentionalOrphan, isTemporaryFailure, isValidLastmod, normalizeCanonicalUrl, robotsAllows } from './spokoseo.mjs';

export const SEVERITIES = ['blocker', 'fix', 'opportunity', 'confirm'];

// id: [severity, what it says]. ref/checks.md explains each one: cause, fix, when it is a false alarm.
const RULES = {
  'robots-error': ['blocker', 'robots.txt fails, which pauses crawling of the site'],
  'home-not-indexable': ['blocker', 'The home page cannot be indexed'],
  'sitemap-shrunk': ['blocker', 'The sitemap lost more than a fifth of its URLs since the previous audit'],
  'became-noindex': ['blocker', 'Pages became noindex since the previous audit'],
  'search-page-lost': ['fix', 'Pages with impressions in Search Console that cannot be indexed now'],
  'second-host': ['fix', 'The site also answers under another address instead of redirecting'],
  'soft-404': ['fix', 'A missing page does not answer 404'],
  'address-variant': ['fix', 'A variant of an address answers 200 and does not name the real one as canonical'],
  'robots-html': ['fix', 'robots.txt answers with a web page'],
  'sitemap-file': ['fix', 'Sitemap files with a problem'],
  'sitemap-foreign': ['fix', 'Sitemap URLs on another host or protocol than the site'],
  'became-broken': ['fix', 'Pages that worked in the previous audit now fail'],
  'listed-url-lost': ['fix', 'Addresses from the --urls list that no longer lead to a working page'],
  'sitemap-http-error': ['fix', 'Sitemap URLs that answer with an error'],
  'sitemap-redirect': ['fix', 'Sitemap URLs that redirect'],
  'sitemap-noindex': ['fix', 'Sitemap URLs with noindex'],
  'sitemap-robots-blocked': ['fix', 'Sitemap URLs that robots.txt blocks for Googlebot'],
  'sitemap-canonicalised': ['fix', 'Sitemap URLs whose canonical is another address'],
  'sitemap-slash': ['fix', 'Sitemap and canonical differ in the trailing slash'],
  'canonical-home': ['fix', 'Pages that name the home page as their canonical'],
  'canonical-target': ['fix', 'The canonical leads to a page that cannot be indexed'],
  'canonical-conflict': ['fix', 'Two or more different canonicals on one page'],
  'title-missing': ['fix', 'Pages without a title'],
  'title-duplicate': ['fix', 'Indexable pages that share a title'],
  'hreflang-code': ['fix', 'Language codes hreflang does not accept'],
  'hreflang-self': ['fix', 'hreflang sets that leave out the page itself'],
  'hreflang-target': ['fix', 'hreflang leads to a page that cannot be indexed'],
  'hreflang-return': ['fix', 'hreflang without a link back: the pair is ignored'],
  'link-broken': ['fix', 'Internal links to an address that fails'],
  'orphan': ['fix', 'Sitemap pages no crawled page links to'],
  'jsonld-invalid': ['fix', 'JSON-LD that does not parse'],
  'host-redirect-temporary': ['opportunity', 'The other address redirects, but not permanently'],
  'sitemap-missing': ['opportunity', 'No sitemap was found'],
  'share-image': ['opportunity', 'The og:image does not load (one page per template checked)'],
  'canonical-missing': ['opportunity', 'Indexable pages without a canonical'],
  'h1-missing': ['opportunity', 'Pages without an h1'],
  'description-missing': ['opportunity', 'Pages without a meta description'],
  'description-duplicate': ['opportunity', 'Indexable pages that share a meta description'],
  'link-redirect': ['opportunity', 'Internal links to an address that redirects'],
  'menu-only': ['opportunity', 'Pages linked only from menus and footers, never from content'],
  'jsonld-fields': ['opportunity', 'JSON-LD without a field its rich result requires'],
  'lastmod-wrong': ['opportunity', 'lastmod that is not a valid date or lies in the future'],
  'sitemap-tiny': ['confirm', 'The sitemap is almost empty: a failed build can look like this'],
  'lastmod-cluster': ['confirm', 'Many URLs share one lastmod: it may be the build time'],
  'canonical-changed': ['confirm', 'The canonical changed since the previous audit'],
  'canonical-noindex': ['confirm', 'noindex together with a canonical to another page'],
  'lang-mismatch': ['confirm', '<html lang> differs from the hreflang code of the page'],
  'not-in-sitemap': ['confirm', 'Indexable pages that are linked but missing from the sitemap'],
  'empty-html': ['confirm', 'Almost no text in the HTML: the content may need JavaScript'],
  'jsonld-dangling': ['confirm', 'JSON-LD points at an @id that the page does not define'],
  'first-image-lazy': ['confirm', 'The first image of the content loads lazily: slow if it is the largest element'],
  'temporary-error': ['confirm', 'Pages that timed out or were refused as overload, also on retry'],
};

// The fields Google documents as required for the rich result, for the types met most often.
const REQUIRED = {
  Product: ['name', ['offers', 'review', 'aggregateRating']],
  Recipe: ['name', 'image'],
  VideoObject: ['name', 'thumbnailUrl', 'uploadDate'],
  Event: ['name', 'startDate', 'location'],
  JobPosting: ['title', 'description', 'datePosted', 'hiringOrganization', ['jobLocation', 'applicantLocationRequirements']],
  BreadcrumbList: ['itemListElement'],
};
// A whole template with one of these problems is out of the index, so the finding becomes a blocker.
const STOPS_INDEXING = new Set(['sitemap-noindex', 'sitemap-robots-blocked', 'sitemap-http-error', 'sitemap-canonicalised', 'canonical-target', 'canonical-home']);
const LOCALE = /^[a-z]{2}(-[a-z]{2})?$/i;

/** The template a URL probably comes from: /pl/blog/some-post -> /pl/blog/* */
export function templateOf(url) {
  const { host, pathname, search } = new URL(url);
  const segments = pathname.split('/').filter(Boolean);
  const query = search ? `?${[...new Set(new URLSearchParams(search).keys())].sort().slice(0, 3).join('&')}` : '';
  const hasLocale = LOCALE.test(segments[0] ?? '');
  if (segments.length === (hasLocale ? 1 : 0)) return `${host}${pathname}${query}`;
  const kept = segments.slice(0, Math.min(hasLocale ? 3 : 2, segments.length - 1));
  return `${host}/${[...kept.map((segment) => (/^\d+$/.test(segment) ? '#' : segment)), '*'].join('/')}${query}`;
}

/** Percent-encodes the rule paths, so `Disallow: /zażółć` matches the encoded address. */
export function normalizeRobots(robots) {
  const encode = (rules) => rules.map((rule) => ({
    ...rule,
    path: upperEscapes(rule.path.replace(/[^\x21-\x7e]+/g, (part) => encodeURIComponent(part))),
  }));
  return { ...robots, disallowRules: encode(robots.disallowRules), allowRules: encode(robots.allowRules) };
}

export function isAllowed(robots, agent, url) {
  if (!robots) return true;
  const { pathname, search } = new URL(strictKey(url));
  return robotsAllows(robots, agent, pathname + search).allowed;
}

export const isLoaded = (page) => page?.status >= 200 && page.status < 300 && !page.blocked;
/** The server was slow, overloaded or away: this says nothing about the page. A host that does not exist is an answer. */
export const isTemporary = (page) => (page.status === 0 && page.error !== 'ENOTFOUND') || isTemporaryFailure(page);
/** Never read, or read without an answer about the page itself: no rule may conclude anything from it. */
export const isUnknown = (page) => !page || Boolean(page.blocked) || isTemporary(page);
const statusOf = (page) => (page.status ? `HTTP ${page.status}${page.status < 400 ? ' without a usable target' : ''}` : 'the host does not exist');
const isSlashVariant = (a, b) => a !== b && normalizeCanonicalUrl(a) === normalizeCanonicalUrl(b);
export const push = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));

/** Google documents ISO 639-1 for the language and ISO 3166-1 alpha-2 for the country: en-UK and cz are neither. */
const languages = new Intl.DisplayNames('en', { type: 'language', fallback: 'none' });
const regions = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
const NOT_A_COUNTRY = new Set(['UK', 'EU', 'EZ', 'UN', 'ZZ', 'SU']);
export function isHreflangCode(code) {
  if (code.toLowerCase() === 'x-default') return true;
  const [, language, region] = /^([a-z]{2})(?:-[a-z]{4})?(?:-([a-z]{2}))?$/i.exec(code) ?? [];
  return Boolean(language && languages.of(language) && (!region || (regions.of(region.toUpperCase()) && !NOT_A_COUNTRY.has(region.toUpperCase()))));
}

export function countTemplates(urls) {
  const counts = new Map();
  for (const url of urls) {
    const template = templateOf(url);
    counts.set(template, (counts.get(template) ?? 0) + 1);
  }
  return counts;
}

/**
 * @param {object} audit
 * @param {Map<string, object>} audit.pages by strict address
 * @param {Map<string, {lastmod: string, alternates: object[]}>} audit.sitemap
 * @param {object|null} audit.robots parsed robots.txt, normalised
 * @param {string} audit.home
 * @param {boolean} audit.complete every known address was read, so "nothing links here" can be said
 * @param {object} [audit.previous] { pages, sitemapSize }
 * @param {Map<string, {clicks: number, impressions: number}>} [audit.search]
 * @param {string[]} [audit.listed] old addresses that have to lead somewhere
 * @param {Map<string, object[]>} [audit.found] findings of the checks outside the crawl, by rule
 * @param {Date} [audit.now]
 */
export function findIssues({ pages, sitemap, robots, home, complete, previous, search = new Map(), listed = [], found = new Map(), now = new Date() }) {
  const add = (rule, url, detail) => push(found, rule, { url, detail });
  const all = [...pages.values()].filter((page) => !page.blocked);
  // Pages of another domain are read only as targets of hreflang, canonicals and redirects.
  const own = all.filter((page) => bareHost(page.url) === bareHost(home));
  const { host } = new URL(home);
  const forbidden = new Map(); // many pages name the same address, and matching robots.txt is the dearest step
  const isForbidden = (url) => {
    if (!robots) return false;
    if (!forbidden.has(url)) forbidden.set(url, new URL(url).host === host && !isAllowed(robots, 'googlebot', url));
    return forbidden.get(url);
  };
  const isSelfCanonical = (page) => (page.canonicals ?? []).every((canonical) => canonical === page.url);

  /** Where an address ends after its redirects: { page, hops, loop }; page is undefined when the end was not read. */
  const endOf = (url) => {
    const seen = new Set();
    for (let hops = 0; ; hops++) {
      const page = pages.get(url);
      if (isUnknown(page)) return { hops };
      if (!page.location) return { page, hops };
      if (seen.has(url)) return { page, hops, loop: true };
      seen.add(url);
      url = page.location;
    }
  };
  /** Why an address cannot be indexed under its own name; null = it can, undefined = not known. Every rule asks here. */
  const whyNot = (url) => {
    if (!isWebAddress(url)) return 'not a web address';
    if (isForbidden(url)) return 'blocked by robots.txt';
    const page = pages.get(url);
    if (isUnknown(page)) return undefined;
    if (page.location) {
      const { page: end, loop } = endOf(url);
      if (loop) return 'redirect loop';
      return `redirects (${page.status}) to ${end?.url ?? page.location}${end && !isLoaded(end) ? `: ${statusOf(end)}` : ''}`;
    }
    if (!isLoaded(page)) return statusOf(page);
    if (page.noindex) return 'noindex';
    return isSelfCanonical(page) ? null : `its canonical is ${page.canonicals.join(' and ')}`;
  };
  const isIndexable = (page) => isLoaded(page) && page.html && whyNot(page.url) === null;

  const homeProblem = whyNot(home);
  if (homeProblem) add('home-not-indexable', home, homeProblem);

  // --- What the sitemap promises
  const stamps = new Map();
  let dated = 0;
  for (const [url, { lastmod }] of sitemap) {
    if (isForbidden(url)) add('sitemap-robots-blocked', url);
    if (lastmod) {
      dated++;
      stamps.set(lastmod, (stamps.get(lastmod) ?? 0) + 1);
      const time = Date.parse(lastmod);
      if (!isValidLastmod(lastmod) || Number.isNaN(time)) add('lastmod-wrong', url, lastmod);
      else if (time > now.getTime() + 24 * 3600 * 1000) add('lastmod-wrong', url, `${lastmod} is in the future`);
    }
    const page = pages.get(url);
    if (isUnknown(page)) continue;
    if (page.location) add('sitemap-redirect', url, `${page.status} to ${page.location}`);
    else if (!isLoaded(page)) add('sitemap-http-error', url, statusOf(page));
    else if (page.noindex) add('sitemap-noindex', url, page.robots.map(({ from, value }) => `${from}: ${value}`).join('; '));
    else if (page.canonicals.length === 1 && !isSelfCanonical(page)) {
      add(isSlashVariant(url, page.canonicals[0]) ? 'sitemap-slash' : 'sitemap-canonicalised', url, page.canonicals[0]);
    }
  }
  for (const [stamp, count] of stamps) {
    // Two edits never end in the same second; a shared day (or midnight) is only suspicious when nearly all share it.
    if (count >= 10 && count / dated > (/T(?!00:00(:00)?)/.test(stamp) ? 0.2 : 0.9)) add('lastmod-cluster', home, `${count} of ${dated} URLs say ${stamp}`);
  }

  // --- Each page by itself
  for (const page of own) {
    if (isTemporary(page)) add('temporary-error', page.url, page.error ?? `HTTP ${page.status}`);
    if (!isLoaded(page)) continue;
    const { url, canonicals } = page;
    if (canonicals.length > 1) add('canonical-conflict', url, canonicals.join(' and '));
    for (const canonical of canonicals) {
      if (canonical === url) continue;
      const reason = whyNot(canonical);
      if (reason) add('canonical-target', url, `${canonical}: ${reason}`);
      if (canonical === home && page.html && new URL(url).pathname !== new URL(home).pathname) add('canonical-home', url);
      if (page.noindex) add('canonical-noindex', url, canonical);
    }
    if (!page.html) continue;
    if (page.jsonLdErrors) add('jsonld-invalid', url, `${page.jsonLdErrors} block(s)`);
    if (page.noindex) continue;
    if (page.jsonLdDangling.length) add('jsonld-dangling', url, page.jsonLdDangling.slice(0, 3).join(', '));
    for (const { type, fields } of page.jsonLd) {
      for (const name of type) {
        const missing = (REQUIRED[name] ?? []).map((field) => [field].flat()).filter((options) => !options.some((option) => fields.includes(option)));
        if (missing.length) add('jsonld-fields', url, `${name}: ${missing.map((options) => options.join(' or ')).join(', ')}`);
      }
    }
    if (!page.title) add('title-missing', url);
    if (!isIndexable(page)) continue;
    if (!canonicals.length) add('canonical-missing', url);
    if (!page.h1.some(Boolean)) add('h1-missing', url);
    if (!page.description) add('description-missing', url);
    if (page.words < 40 && page.scripts > 0) add('empty-html', url, `${page.words} words, ${page.scripts} scripts`);
    if (page.firstImageLazy) add('first-image-lazy', url);
    if (sitemap.size && !sitemap.has(url) && url !== home) add('not-in-sitemap', url);
  }

  // --- The same text on several pages. Language versions may share a title.
  for (const field of ['title', 'description']) {
    const groups = new Map();
    for (const page of own) if (page[field] && isIndexable(page)) push(groups, `${page.lang.toLowerCase()}\n${page[field]}`, page);
    for (const group of groups.values()) {
      if (group.length > 1) for (const page of group) add(`${field}-duplicate`, page.url, `${group.length} pages: ${page[field].slice(0, 90)}`);
    }
  }

  // --- hreflang: HTML, the Link header and the sitemap count the same
  const alternatesOf = (page) => [...page.hreflang, ...(sitemap.get(page.url)?.alternates ?? []).map(({ lang, href }) => ({ lang, href: strictKey(href) ?? href }))];
  for (const page of own) {
    // A page that names another one as canonical (?sort=price) leaves hreflang to that one.
    if (!isLoaded(page) || page.noindex || (page.canonicals.length && !page.canonicals.includes(page.url))) continue;
    const alternates = [...new Map(alternatesOf(page).map((item) => [`${item.lang} ${item.href}`, item])).values()];
    if (!alternates.length) continue;
    for (const lang of new Set(alternates.map((item) => item.lang))) if (!isHreflangCode(lang)) add('hreflang-code', page.url, lang);
    const self = alternates.filter((item) => item.href === page.url);
    if (!self.length) {
      const near = alternates.find((item) => isSlashVariant(item.href, page.url));
      add('hreflang-self', page.url, near && `lists ${near.href} (only the trailing slash differs)`);
    }
    const code = self.find((item) => item.lang.toLowerCase() !== 'x-default')?.lang;
    if (code && page.lang && code.split('-')[0].toLowerCase() !== page.lang.split(/[-_]/)[0].toLowerCase()) add('lang-mismatch', page.url, `lang="${page.lang}", hreflang="${code}"`);
    for (const { lang, href } of alternates) {
      if (href === page.url) continue;
      const target = pages.get(href);
      const reason = whyNot(href);
      if (reason) add('hreflang-target', page.url, `${lang} ${href}: ${reason}`);
      else if (isLoaded(target) && !alternatesOf(target).some((item) => item.href === page.url)) add('hreflang-return', page.url, `${lang} ${href}`);
    }
  }

  // --- Links: one finding per target, with a page that carries it
  const sources = { body: new Map(), menu: new Map() };
  for (const page of own) {
    for (const target of page.bodyLinks ?? []) if (target !== page.url) push(sources.body, target, page.url);
    for (const target of page.menuLinks ?? []) if (target !== page.url) push(sources.menu, target, page.url);
  }
  for (const target of new Set([...sources.body.keys(), ...sources.menu.keys()])) {
    const { page: end, hops, loop } = endOf(target);
    if (!end || (isLoaded(end) && !hops)) continue;
    const body = sources.body.get(target) ?? [];
    const menu = sources.menu.get(target) ?? [];
    const where = `linked from ${body.length + menu.length} page(s)${body.length ? '' : ', in menus only'}, e.g. ${body[0] ?? menu[0]}`;
    if (loop) add('link-broken', target, `redirect loop; ${where}`);
    else if (!isLoaded(end)) add('link-broken', target, `${hops ? `redirects to ${end.url}, ` : ''}${statusOf(end)}; ${where}`);
    else add('link-redirect', target, `${pages.get(target).status} to ${end.url}${hops > 1 ? ` in ${hops} hops` : ''}; ${where}`);
  }
  if (complete) {
    // A link to an address that redirects here is still a link to this page.
    const reached = (map) => new Set([...map.keys()].map((target) => endOf(target).page?.url ?? target));
    const body = reached(sources.body);
    const menu = reached(sources.menu);
    for (const page of own) {
      if (!isIndexable(page) || page.url === home || body.has(page.url)) continue;
      if (menu.has(page.url)) add('menu-only', page.url);
      else if (sitemap.has(page.url)) add('orphan', page.url, isLikelyIntentionalOrphan(page.url) ? 'looks like a utility page' : undefined);
    }
  }

  // --- Against the previous audit, Search Console and a list of old addresses
  if (previous) {
    if (previous.sitemapSize >= 10 && sitemap.size < previous.sitemapSize * 0.8) add('sitemap-shrunk', home, `${previous.sitemapSize} URLs before, ${sitemap.size} now`);
    for (const before of previous.pages.values()) {
      const page = pages.get(before.url);
      if (!isLoaded(before) || isUnknown(page)) continue;
      if (!page.location && !isLoaded(page)) add('became-broken', page.url, statusOf(page));
      else if (page.noindex && !before.noindex) add('became-noindex', page.url);
      else if (isLoaded(page) && page.canonicals.join() !== before.canonicals.join()) add('canonical-changed', page.url, `${before.canonicals.join(', ') || 'none'} -> ${page.canonicals.join(', ') || 'none'}`);
    }
  }
  /**
   * A redirect to a working page or to another site passes its place on, and so does a variant
   * (?utm_source=, slash) that names the clean address as canonical. Only dead ends count.
   */
  const whyLost = (url) => {
    const { page: end, hops, loop } = endOf(url);
    if (hops && loop) return 'redirect loop';
    if (hops && !end) return undefined;
    const last = end ?? { url };
    const [canonical, ...more] = last.canonicals ?? [];
    const path = (address) => normalizeCanonicalUrl(address).split('?')[0];
    if (canonical && !more.length && canonical !== last.url && !last.noindex && path(canonical) === path(last.url)) return whyNot(canonical);
    return whyNot(last.url);
  };
  for (const [url, { clicks, impressions }] of search) {
    const reason = whyLost(url);
    if (reason) add('search-page-lost', url, `${reason}; ${clicks} clicks, ${impressions} impressions`);
  }
  for (const url of listed) {
    const reason = whyLost(url);
    if (reason) add('listed-url-lost', url, reason);
  }

  const totals = countTemplates(pages.keys());
  return [...found].map(([rule, items]) => summarise(rule, items, { totals, home, search }))
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || b.clicks - a.clicks || b.count - a.count);
}

/** Groups by template ("3,980 of 4,000") and raises what keeps a whole template or the home page out of the index. */
function summarise(rule, items, { totals, home, search }) {
  let [severity, message] = RULES[rule];
  const urls = new Set(items.map(({ url }) => url));
  const templates = [...countTemplates(urls)].map(([template, count]) => ({ template, count, of: Math.max(totals.get(template) ?? 0, count) })).sort((a, b) => b.count - a.count);
  if (STOPS_INDEXING.has(rule) && (urls.has(home) || templates.some(({ count, of }) => count >= 10 && count === of))) severity = 'blocker';
  const clicksOf = (url) => search.get(url)?.clicks ?? 0;
  const clicks = [...urls].reduce((sum, url) => sum + clicksOf(url), 0);
  if (rule === 'search-page-lost' && clicks) severity = 'blocker'; // a lone impression is no emergency
  return {
    rule, severity, message, count: urls.size, clicks,
    templates,
    items: [...items].sort((a, b) => clicksOf(b.url) - clicksOf(a.url)),
  };
}

/** Clicks from the home page: { 1: 24, 2: 310, ... }, and the pages no path leads to. */
export function clickDepth(pages, home) {
  const depth = new Map([[home, 0]]);
  const queue = [home];
  for (const url of queue) { // grows while it is read
    const page = pages.get(url);
    for (const next of page?.location ? [page.location] : [...(page?.bodyLinks ?? []), ...(page?.menuLinks ?? [])]) {
      if (depth.has(next) || !pages.has(next)) continue;
      depth.set(next, depth.get(url) + (page.location ? 0 : 1)); // a redirect is not a click
      queue.push(next);
    }
  }
  const counts = {};
  for (const page of pages.values()) {
    if (!isLoaded(page) || !page.html || bareHost(page.url) !== bareHost(home)) continue;
    const key = depth.get(page.url) ?? 'not reached';
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}
