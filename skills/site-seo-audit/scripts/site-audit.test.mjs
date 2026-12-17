import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { follow, parseRetryAfter, parseSitemap, readSitemaps, strictKey } from './lib/fetch.mjs';
import { Pacer } from './lib/pacer.mjs';
import { decodeHtml, pageFacts, parseLinkHeader, saysNoindex } from './lib/page.mjs';
import { aiCrawlerAccess, isAllowed, readRobots } from './lib/robots.mjs';
import { clickDepth, findIssues, isHreflangCode, templateOf } from './lib/rules.mjs';
import { interleave, readPages } from './site-audit.mjs';

const SCRIPT = fileURLToPath(new URL('./site-audit.mjs', import.meta.url));
const temp = await mkdtemp(join(tmpdir(), 'site-audit-'));
after(() => rm(temp, { recursive: true, force: true }));

/** routes: path -> html string, or { status, headers, body }, or a function of the request. */
async function serve(t, routes) {
  const hits = [];
  const server = createServer((req, res) => {
    const path = req.url;
    hits.push(path);
    let answer = routes[path] ?? { status: 404, body: 'gone' };
    if (typeof answer === 'function') answer = answer(req);
    if (typeof answer === 'string') answer = { body: answer };
    const body = typeof answer.body === 'string' ? answer.body.replaceAll('ORIGIN', `http://localhost:${server.address().port}`) : answer.body;
    res.writeHead(answer.status ?? 200, { 'content-type': path.includes('.xml') ? 'application/xml' : 'text/html; charset=utf-8', ...answer.headers });
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { origin: `http://localhost:${server.address().port}`, hits };
}

function run(...args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], { cwd: temp });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    child.on('close', (code) => resolve({ code, out }));
  });
}
const audit = async (dir) => JSON.parse(await readFile(join(dir, 'audit.json'), 'utf8'));
const rulesOf = (result) => Object.fromEntries(result.findings.map((item) => [item.rule, item]));

const html = ({ title = 'T', canonical, head = '', body = '', main = '', lang = 'en' } = {}) => `<!doctype html><html lang="${lang}"><head><title>${title}</title><meta name="description" content="About ${title}">${canonical ? `<link rel="canonical" href="${canonical}">` : ''}${head}</head><body>${body}<main><h1>${title}</h1>${main}</main></body></html>`;
const urlset = (...paths) => `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((path) => `<url><loc>ORIGIN${path}</loc></url>`).join('')}</urlset>`;

// --- reading

test('strictKey keeps the trailing slash and has one spelling of percent escapes', () => {
  assert.notEqual(strictKey('https://x.pl/a'), strictKey('https://x.pl/a/'));
  assert.equal(strictKey('https://x.pl/%c5%bc#top'), strictKey('https://X.pl/ż'));
  assert.equal(strictKey('nonsense'), null);
});

test('parseSitemap reads CDATA, prefixes, entities and hreflang, and skips comments and image addresses', () => {
  const locs = (xml) => parseSitemap(xml).entries.map((entry) => entry.loc);
  assert.deepEqual(locs('<urlset><url><loc><![CDATA[https://e.com/?a=1&b=2]]></loc></url></urlset>'), ['https://e.com/?a=1&b=2']);
  assert.deepEqual(locs('<sm:urlset><sm:url><sm:loc>https://e.com/a</sm:loc></sm:url></sm:urlset>'), ['https://e.com/a']);
  assert.deepEqual(locs('<urlset><!--<url><loc>https://e.com/old</loc></url>--><url><image:image><image:loc>https://e.com/i.jpg</image:loc></image:image><loc> https://e.com/?a=1&amp;copy=2 </loc></url></urlset>'), ['https://e.com/?a=1&copy=2']);
  const [entry] = parseSitemap('<urlset><url><loc>https://e.com/a</loc><lastmod>2026-12-01</lastmod><xhtml:link rel="alternate" hreflang="pl" href="https://e.com/pl/a"/></url></urlset>').entries;
  assert.deepEqual(entry, { loc: 'https://e.com/a', lastmod: '2026-12-01', alternates: [{ lang: 'pl', href: 'https://e.com/pl/a' }] });
  assert.equal(parseSitemap('<html><body>Not found</body></html>').kind, undefined);
});

test('readSitemaps unpacks gzip whatever the headers say, and reports children it cannot read', async (t) => {
  const gz = (body, headers) => ({ body: gzipSync(body), headers });
  const { origin } = await serve(t, {
    '/index.xml': '<sitemapindex><sitemap><loc>ORIGIN/a.xml.gz</loc></sitemap><sitemap><loc>ORIGIN/b.xml</loc></sitemap><sitemap><loc>ORIGIN/missing.xml</loc></sitemap><sitemap><loc>ORIGIN/nested.xml</loc></sitemap></sitemapindex>',
    '/a.xml.gz': gz('<urlset><url><loc>https://e.com/a</loc></url></urlset>', { 'content-type': 'application/gzip' }),
    '/b.xml': gz('<urlset><url><loc>https://e.com/b</loc></url><url><loc>/relative</loc></url></urlset>', { 'content-encoding': 'gzip' }),
    '/nested.xml': '<sitemapindex><sitemap><loc>ORIGIN/index.xml</loc></sitemap></sitemapindex>',
  });
  const { urls, problems } = await readSitemaps([`${origin}/index.xml`], { timeout: 5000 });
  assert.deepEqual([...urls.keys()], ['https://e.com/a', 'https://e.com/b']);
  assert.deepEqual(problems.map((item) => item.problem).sort(), ['nested index', 'not an absolute URL', 'unreadable']);
});

test('follow keeps the status of every hop and stops at a loop', async (t) => {
  const go = (status, location) => ({ status, headers: { location } });
  const { origin } = await serve(t, { '/1': go(301, '/2'), '/2': go(302, 'end?x=1'), '/end?x=1': 'ok', '/loop': go(301, '/loop') });
  const end = await follow(`${origin}/1`);
  assert.deepEqual([end.status, end.url, end.hops.map((hop) => hop.status)], [200, `${origin}/end?x=1`, [301, 302]]);
  assert.equal((await follow(`${origin}/loop`)).error, 'redirect loop');
});

test('saysNoindex reads directives for Google only', () => {
  for (const value of ['noindex', 'none', 'NOINDEX, nofollow', 'googlebot: noindex', 'max-snippet:20, noindex', 'bingbot: nofollow, googlebot: noindex']) assert.equal(saysNoindex(value), true, value);
  for (const value of ['', 'index, follow', 'bingbot: noindex', 'bingbot: nofollow, noindex', 'max-image-preview:none', 'unavailable_after: 25 Jun 2030 15:00:00 PST']) assert.equal(saysNoindex(value), false, value);
});

test('pageFacts separates content links from menus and reads relative addresses against <base>', () => {
  const page = pageFacts(`<html lang="pl"><head><link href="/p/" rel="canonical"><link rel="alternate" hreflang="en" href="/en/p"><base href="https://e.com/sub/"></head><body>
    <header><a href="/menu">m</a></header><nav><a href="/both">b</a></nav>
    <main><h1>Tytuł &amp; reszta</h1><p>Dwa słowa <a href="inner">i</a> <a href="/both">b</a> <a href="#x">x</a> <a href="mailto:a@e.com">@</a> <a href="https://other.com/">o</a></p><article><header><a href="/in-article-header">h</a></header></article></main>
    <footer><a href="https://www.e.com/foot">f</a></footer></body></html>`, 'https://e.com/p/');
  assert.deepEqual(page.bodyLinks, ['https://e.com/sub/inner', 'https://e.com/both', 'https://e.com/in-article-header']);
  assert.deepEqual(page.menuLinks, ['https://e.com/menu', 'https://www.e.com/foot']);
  assert.deepEqual(page.canonicals, ['https://e.com/p/']);
  assert.deepEqual(page.h1, ['Tytuł & reszta']);
  assert.equal(page.lang, 'pl');
});

test('pageFacts reads canonical, hreflang and noindex from the headers too', () => {
  const headers = new Headers([['link', '<https://e.com/a,b>; rel="canonical"'], ['link', '</en>; rel="alternate"; hreflang="en"'], ['x-robots-tag', 'noindex']]);
  const page = pageFacts('<title>x</title>', 'https://e.com/p', headers);
  assert.deepEqual(page.canonicals, ['https://e.com/a,b']);
  assert.deepEqual(page.hreflang, [{ lang: 'en', href: 'https://e.com/en' }]);
  assert.equal(page.noindex, true);
});

test('pageFacts finds JSON-LD that does not parse and @id references nothing defines', () => {
  const ld = (value) => `<script type="application/ld+json">${typeof value === 'string' ? value : JSON.stringify(value)}</script>`;
  const page = pageFacts(`${ld('{oops')}${ld({ '@graph': [{ '@type': 'Article', '@id': '#a', author: { '@id': '#me' }, publisher: { '@id': '#org' } }, { '@type': ['Person', 'Thing'], '@id': '#me', name: 'X' }] })}`, 'https://e.com/');
  assert.equal(page.jsonLdErrors, 1);
  assert.deepEqual(page.jsonLdDangling, ['#org']);
  assert.deepEqual(page.jsonLd.map((item) => item.type), [['Article'], ['Person', 'Thing']]);
});

test('a lazy first image counts near the top of the content only', () => {
  const lazy = '<img src="a.jpg" loading="lazy">';
  assert.equal(pageFacts(`<header><img src="logo.png"></header><main><h1>T</h1>${lazy}</main>`, 'https://e.com/').firstImageLazy, true);
  assert.equal(pageFacts(`<main><img src="hero.jpg">${lazy}</main>`, 'https://e.com/').firstImageLazy, false);
  assert.equal(pageFacts(`<main>${'word '.repeat(100)}${lazy}</main>`, 'https://e.com/').firstImageLazy, false);
});

// --- rules

test('templateOf groups by folder, with the language in front', () => {
  assert.equal(templateOf('https://e.com/'), 'e.com/');
  assert.equal(templateOf('https://e.com/pl/'), 'e.com/pl/');
  assert.equal(templateOf('https://e.com/about/'), 'e.com/*');
  assert.equal(templateOf('https://e.com/pl/blog/post'), 'e.com/pl/blog/*');
  assert.equal(templateOf('https://e.com/2026/12/post?b=1&a=2'), 'e.com/#/#/*?a&b');
});

test('interleave takes one URL of each template in turn', () => {
  assert.deepEqual(interleave(['https://e.com/p/1', 'https://e.com/p/2', 'https://e.com/b/1']), ['https://e.com/p/1', 'https://e.com/b/1', 'https://e.com/p/2']);
});

test('robots.txt: own group before *, longest rule, Allow on a tie, wildcards, comments', () => {
  const robots = readRobots([
    'User-agent: *', 'Disallow: /a # old', 'Allow: /a/open', 'Disallow: /*.pdf$', 'Disallow: /tie', 'Allow: /tie', '',
    'User-agent: Googlebot', 'Crawl-delay: 5', 'user-agent: Bingbot', 'Disallow:', 'Disallow: /g?x=*&y',
  ].join('\r\n'));
  const may = (agent, path) => isAllowed(robots, agent, `https://e.com${path}`);
  assert.deepEqual(['/a/x', '/a/open/1', '/f.pdf', '/f.pdf?v=1', '/tie', '/'].map((path) => may('other', path)), [false, true, false, true, true, true]);
  for (const agent of ['googlebot', 'bingbot']) assert.deepEqual(['/a/x', '/g?x=1&y=2', '/g'].map((path) => may(agent, path)), [true, false, true]);
  assert.equal(isAllowed(readRobots('User-agent: *\nDisallow: /\nUser-agent: googlebot'), 'googlebot', 'https://e.com/'), true, 'a group without rules');
  assert.equal(isAllowed(readRobots('Disallow: /x'), 'any', 'https://e.com/x'), false);
  assert.equal(isAllowed(readRobots('User-agent: *\nDisallow: /\nUser-agent: googlebot\nDisallow:'), 'googlebot', 'https://e.com/'), true);
});

test('AI crawlers: shut out by * or by name, closed in part, let in again', () => {
  const { blocked, partly } = aiCrawlerAccess(readRobots('User-agent: *\nDisallow: /\nUser-agent: GPTBot\nDisallow: /private\nUser-agent: CCBot\nDisallow: /\nAllow: /\nUser-agent: ClaudeBot\nDisallow:'));
  assert.deepEqual(partly, ['GPTBot']);
  assert.ok(blocked.includes('PerplexityBot'));
  assert.ok(!blocked.includes('CCBot') && !blocked.includes('ClaudeBot'));
  assert.deepEqual(aiCrawlerAccess(readRobots('User-agent: *\nDisallow: /private')), { blocked: [], partly: [] });
});

test('the pacer slows down for a struggling server and recovers step by step', () => {
  const pacer = new Pacer({ concurrency: 2, delay: 600 });
  assert.equal(pacer.afterBatch({ isThrottled: true }), 1200);
  assert.equal(pacer.concurrency, 1);
  assert.equal(pacer.afterBatch({ isThrottled: true, retryAfterMs: 9000 }), 9000);
  const calm = () => { for (let i = 0; i < 5; i++) pacer.afterBatch({ isThrottled: false }); return [pacer.delay, pacer.concurrency]; };
  assert.deepEqual([calm(), calm(), calm(), calm()], [[1200, 1], [600, 1], [600, 2], [600, 2]]);
  const slow = new Pacer({ concurrency: 1, delay: 60000 });
  assert.equal(slow.afterBatch({ isThrottled: true }), 60000, 'never faster than the caller asked for');
});

test('Retry-After, the charset of a page and the Link header', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  assert.deepEqual(['5', 'Thu, 01 Jan 2026 00:00:10 GMT', 'Wed, 31 Dec 2025 00:00:00 GMT', '-5', 'soon', null].map((value) => parseRetryAfter(value, now)), [5000, 10000, 0, 0, 0, 0]);
  const polish = Buffer.from('<meta charset="iso-8859-2">\xb1', 'latin1');
  assert.ok(decodeHtml(polish, 'text/html').endsWith('ą'));
  assert.ok(decodeHtml(polish, 'text/html; charset=nonsense').endsWith('ą'));
  assert.equal(decodeHtml(Buffer.from('\ufeffą'), 'text/html; charset=iso-8859-2'), 'ą');
  assert.deepEqual(parseLinkHeader('</a>; title="x, <b>; rel=no"; rel="Canonical nofollow", </c>;rel=next').map(({ href, rel }) => [href, rel]), [['/a', ['canonical', 'nofollow']], ['/c', ['next']]]);
});

test('robots.txt: an empty User-agent means everyone, a line separator stays in the path', () => {
  assert.equal(isAllowed(readRobots('User-agent:\nDisallow: /x'), 'googlebot', 'https://e.com/x'), false);
  assert.equal(isAllowed(readRobots('User-agent:\nUser-agent: a\nDisallow: /x'), 'googlebot', 'https://e.com/x'), true);
  assert.equal(isAllowed(readRobots('User-agent: *\nDisallow: /a\u2028b'), 'googlebot', 'https://e.com/a\u2028b'), false);
});

test('a robots.txt with 150,000 repeated lines does not overflow the stack', () => {
  const many = (line) => `${line}\n`.repeat(150_000);
  assert.equal(isAllowed(readRobots(`${many('User-agent: a')}Disallow: /private`), 'a', 'https://e.com/private'), false);
  assert.equal(isAllowed(readRobots(`User-agent: *\n${many('Disallow: /')}`), 'any', 'https://e.com/'), false);
});

test('a robots.txt rule with Polish letters blocks the encoded address', () => {
  const robots = readRobots('User-agent: *\nDisallow: /zażółć\nDisallow: /%c4%85');
  assert.equal(isAllowed(robots, 'googlebot', 'https://e.com/zażółć/1'), false);
  assert.equal(isAllowed(robots, 'googlebot', 'https://e.com/ą'), false);
  assert.equal(isAllowed(robots, 'googlebot', 'https://e.com/inne'), true);
});

const HOME = 'https://e.com/';
const page = (path, extra = {}) => {
  const url = strictKey(path, HOME);
  return { url, status: 200, html: true, title: `Title ${path}`, description: `About ${path}`, h1: ['H'], lang: 'en', canonicals: [url], robots: [], noindex: false, hreflang: [], words: 300, scripts: 1, jsonLd: [], jsonLdErrors: 0, jsonLdDangling: [], bodyLinks: [], menuLinks: [], ...extra };
};
const issues = (pages, extra = {}) => {
  const sitemap = new Map((extra.sitemap ?? pages.map((item) => item.url)).map((entry) => (Array.isArray(entry) ? [strictKey(entry[0], HOME), { lastmod: '', alternates: [], ...entry[1] }] : [strictKey(entry, HOME), { lastmod: '', alternates: [] }])));
  const result = findIssues({ robots: null, home: HOME, complete: true, ...extra, pages: new Map(pages.map((item) => [item.url, item])), sitemap });
  return Object.fromEntries(result.map((item) => [item.rule, item]));
};

test('a healthy site gives no findings', () => {
  assert.deepEqual(issues([page('/', { bodyLinks: [`${HOME}a/`] }), page('/a/', { bodyLinks: [HOME] })]), {});
});

test('a canonical that differs by the slash and redirects back is found', () => {
  const found = issues([
    page('/', { bodyLinks: [`${HOME}a/`] }), page('/a/', { canonicals: [`${HOME}a`] }),
    { url: `${HOME}a`, status: 301, location: `${HOME}a/` },
  ], { sitemap: ['/', '/a/'] });
  assert.equal(found['sitemap-slash'].count, 1);
  assert.match(found['canonical-target'].items[0].detail, /redirects \(301\)/);
});

test('noindex over a whole template or on the home page is a blocker, on single pages a fix', () => {
  const posts = Array.from({ length: 12 }, (_, i) => page(`/blog/${i}`, { noindex: true, robots: [{ from: 'meta robots', value: 'noindex' }] }));
  assert.equal(issues([page('/'), ...posts])['sitemap-noindex'].severity, 'blocker');
  assert.deepEqual(issues([page('/'), ...posts])['sitemap-noindex'].templates, [{ template: 'e.com/blog/*', count: 12, of: 12 }]);
  assert.equal(issues([page('/'), posts[0], page('/blog/ok')])['sitemap-noindex'].severity, 'fix');
  assert.equal(issues([page('/', { noindex: true })])['home-not-indexable'].items[0].detail, 'noindex');
});

test('orphans need a complete crawl; a menu link is not a link from content', () => {
  const pages = [page('/', { bodyLinks: [`${HOME}linked`, `${HOME}old`], menuLinks: [`${HOME}menu`] }), page('/linked'), page('/menu'), page('/alone'), page('/new'), { url: `${HOME}old`, status: 301, location: `${HOME}new` }];
  const sitemap = ['/', '/linked', '/menu', '/alone', '/new'];
  const found = issues(pages, { sitemap });
  assert.deepEqual(found.orphan.items.map((item) => item.url), [`${HOME}alone`]);
  assert.deepEqual(found['menu-only'].items.map((item) => item.url), [`${HOME}menu`]);
  assert.equal(found['link-redirect'].count, 1);
  assert.equal(issues(pages, { sitemap, complete: false }).orphan, undefined);
});

test('a page that was refused as overload says nothing about its content', () => {
  const found = issues([page('/', { bodyLinks: [`${HOME}busy`] }), { url: `${HOME}busy`, status: 503 }]);
  assert.deepEqual(Object.keys(found), ['temporary-error']);
});

test('hreflang: missing return link, bad target, wrong code; nothing for parameter pages', () => {
  const alt = (...pairs) => pairs.map(([lang, path]) => ({ lang, href: strictKey(path, HOME) }));
  const links = { bodyLinks: [HOME, `${HOME}pl/`, `${HOME}de/`, `${HOME}?sort=1`] };
  const found = issues([
    page('/', { ...links, hreflang: alt(['en', '/'], ['pl', '/pl/'], ['en-UK', '/de/'], ['fr', '/fr/']) }),
    page('/pl/', { ...links, lang: 'pl', hreflang: alt(['pl', '/pl/'], ['en', '/']) }),
    page('/de/', { ...links, lang: 'de' }),
    { url: `${HOME}fr/`, status: 404 },
    page('/?sort=1', { canonicals: [HOME], hreflang: alt(['en', '/'], ['pl', '/pl/']) }),
  ], { sitemap: ['/', '/pl/', '/de/'] });
  assert.deepEqual(found['hreflang-return'].items.map((item) => item.detail), [`en-UK ${HOME}de/`]);
  assert.match(found['hreflang-target'].items[0].detail, /fr .*HTTP 404/);
  assert.equal(found['hreflang-code'].items[0].detail, 'en-UK');
  assert.equal(found['hreflang-self'], undefined);
});

test('hreflang in the sitemap counts like the one in the HTML', () => {
  const alternates = [{ lang: 'en', href: HOME }, { lang: 'pl', href: `${HOME}pl/` }];
  const pages = [page('/', { bodyLinks: [`${HOME}pl/`] }), page('/pl/', { lang: 'pl' })];
  assert.deepEqual(issues(pages, { sitemap: [['/', { alternates }], ['/pl/', { alternates }]] }), {});
});

test('lastmod: a shared second is suspicious, a wrong date is a finding', () => {
  const sitemap = Array.from({ length: 40 }, (_, i) => [`/${i}`, { lastmod: i < 12 ? '2026-12-01T10:00:00Z' : `2026-11-${String((i % 28) + 1).padStart(2, '0')}` }]);
  sitemap.push(['/x', { lastmod: '2026-13-45' }], ['/y', { lastmod: '2027-06-01' }]);
  const found = issues([page('/')], { sitemap, complete: false, now: new Date('2026-12-17') });
  assert.match(found['lastmod-cluster'].items[0].detail, /^12 of 42/);
  assert.equal(found['lastmod-wrong'].count, 2);
});

test('Search Console: a lost page is a blocker, a redirect to a working page is not; clicks set the order', () => {
  const pages = [page('/', { bodyLinks: [`${HOME}a`, `${HOME}b`] }), page('/a', { description: '' }), page('/b', { description: '' }), { url: `${HOME}moved`, status: 301, location: `${HOME}a` }, { url: `${HOME}gone`, status: 404 }];
  const search = new Map([[`${HOME}b`, { clicks: 9, impressions: 90 }], [`${HOME}moved`, { clicks: 5, impressions: 50 }], [`${HOME}gone`, { clicks: 3, impressions: 30 }]]);
  const found = issues(pages, { search, listed: [`${HOME}gone`, `${HOME}moved`], sitemap: ['/', '/a', '/b'] });
  assert.deepEqual(found['search-page-lost'].items.map((item) => item.url), [`${HOME}gone`]);
  assert.equal(found['search-page-lost'].severity, 'blocker');
  assert.deepEqual(found['listed-url-lost'].items.map((item) => item.url), [`${HOME}gone`]);
  assert.deepEqual([found['description-missing'].clicks, found['description-missing'].items[0].url], [9, `${HOME}b`]);
});

test('duplicates: the same title in two languages is fine', () => {
  const same = { title: 'SEO', bodyLinks: [`${HOME}a`, `${HOME}b`, `${HOME}pl/a`] };
  const found = issues([page('/', { bodyLinks: same.bodyLinks }), page('/a', same), page('/pl/a', { ...same, lang: 'pl' })]);
  assert.equal(found['title-duplicate'], undefined);
  assert.equal(issues([page('/', { bodyLinks: same.bodyLinks }), page('/a', same), page('/b', same)])['title-duplicate'].count, 2);
});

test('clickDepth: a redirect is not a click', () => {
  const pages = new Map([page('/', { bodyLinks: [`${HOME}old`] }), { url: `${HOME}old`, status: 301, location: `${HOME}a` }, page('/a', { menuLinks: [`${HOME}b`] }), page('/b'), page('/lost')].map((item) => [item.url, item]));
  assert.deepEqual(clickDepth(pages, HOME), { 0: 1, 1: 1, 2: 1, 'not reached': 1 });
});

test('another domain is a target, not a part of the site', () => {
  const other = { ...page('/'), url: 'https://e.net/', canonicals: ['https://e.net/'], lang: 'de', title: '', hreflang: [{ lang: 'en', href: HOME }, { lang: 'de', href: 'https://e.net/' }] };
  const home = page('/', { bodyLinks: [`${HOME}away`], hreflang: [{ lang: 'en', href: HOME }, { lang: 'de', href: 'https://e.net/' }] });
  const search = new Map([[`${HOME}away`, { clicks: 1, impressions: 5 }]]);
  assert.deepEqual(issues([home, other, { url: `${HOME}away`, status: 301, location: 'https://third.com/' }], { sitemap: ['/'], search }), {});
});

test('a canonical to another page takes a page out: home, whole template, page with clicks', () => {
  const moved = (path, to) => page(path, { canonicals: [strictKey(to, HOME)] });
  assert.match(issues([moved('/', '/x'), page('/x')])['home-not-indexable'].items[0].detail, /its canonical is/);
  const posts = Array.from({ length: 12 }, (_, i) => moved(`/blog/${i}`, '/'));
  assert.equal(issues([page('/'), ...posts])['sitemap-canonicalised'].severity, 'blocker');
  assert.equal(issues([page('/'), ...posts], { sitemap: [] })['canonical-home'].severity, 'blocker');
  const search = new Map([[`${HOME}a`, { clicks: 9, impressions: 90 }], [`${HOME}b?utm_source=x`, { clicks: 1, impressions: 9 }]]);
  const found = issues([page('/', { bodyLinks: [`${HOME}b`] }), moved('/a', '/b'), page('/b'), moved('/b?utm_source=x', '/b')], { search, sitemap: ['/', '/b'] });
  assert.deepEqual(found['search-page-lost'].items.map((item) => item.url), [`${HOME}a`]);
});

test('addresses that cannot be parsed and redirects without a target are findings, not crashes', () => {
  const found = issues([
    page('/', { bodyLinks: [`${HOME}odd`], canonicals: [HOME], hreflang: [{ lang: 'en', href: HOME }, { lang: 'pl', href: 'https://[object Object]/' }] }),
    page('/a', { canonicals: ['https://[object Object]/a'] }), { url: `${HOME}odd`, status: 301 },
    page('/b', { canonicals: ['https://nowhere.invalid/b'] }), { url: 'https://nowhere.invalid/b', status: 0, error: 'ENOTFOUND' },
  ], { complete: false });
  assert.deepEqual(found['canonical-target'].items.map((item) => item.detail), ['https://[object Object]/a: not a web address', 'https://nowhere.invalid/b: the host does not exist']);
  assert.match(found['hreflang-target'].items[0].detail, /not a web address/);
  assert.match(found['sitemap-http-error'].items[0].detail, /301 without a usable target/);
  assert.equal(found['link-broken'].count, 1);
});

test('isHreflangCode knows languages and countries', () => {
  for (const code of ['en', 'pl-PL', 'zh-Hant', 'zh-Hant-TW', 'x-default', 'EN-gb']) assert.equal(isHreflangCode(code), true, code);
  for (const code of ['en-UK', 'cz', 'jp', 'xx', 'eng', 'en-EU', 'en-ZZ', 'en_US', '']) assert.equal(isHreflangCode(code), false, code);
});

test('a class that only mentions consent is content; an h1 may be a logo', () => {
  assert.equal(pageFacts('<article class="tag-consent">one two three</article>', HOME).words, 3);
  assert.equal(pageFacts('<div class="cookie-banner">one two three</div>', HOME).words, 0);
  assert.deepEqual(pageFacts('<h1><img src="l.svg" alt="Brand"></h1>', HOME).h1, ['Brand']);
});

test('a text sitemap is a sitemap', () => {
  assert.deepEqual(parseSitemap('https://e.com/a\nhttps://e.com/b\n').entries.map((entry) => entry.loc), ['https://e.com/a', 'https://e.com/b']);
});

test('cases from the review: base, header canonicals, robots groups, JSON-LD names, cut sitemaps, clicks', () => {
  const first = pageFacts('<base href="/docs/"><base href="/old/"><main><a href="intro">i</a></main>', HOME);
  assert.deepEqual(first.bodyLinks, [`${HOME}docs/intro`]);
  const link = new Headers({ link: '</item>; rel="canonical", </item/>; rel="canonical", </x>; rel="canonical"; anchor="/y"' });
  assert.deepEqual(pageFacts('', HOME, link).canonicals, [`${HOME}item`, `${HOME}item/`]);
  const robots = readRobots('User-agent: site-seo-audit\nSitemap: https://e.com/s.xml\nUser-agent: Googlebot\nDisallow: /private');
  assert.equal(isAllowed(robots, 'site-seo-audit', `${HOME}private`), false);
  assert.deepEqual(robots.sitemaps, ['https://e.com/s.xml']);
  assert.deepEqual(issues([page('/', { jsonLd: [{ type: ['constructor'], fields: [] }] })]), {});
  assert.equal(parseSitemap('<urlset><url><loc>https://e.com/a</loc></url><url><loc>').isUnclosed, true);
  assert.equal(parseSitemap('<urlset><url><loc>https://e.com/a</loc></url></urlset>').isUnclosed, false);
  const pages = [page('/', { bodyLinks: [`${HOME}a`, `${HOME}old`] }), page('/a', { bodyLinks: [`${HOME}item`] }), { url: `${HOME}old`, status: 301, location: `${HOME}item` }, page('/item')];
  assert.deepEqual(clickDepth(new Map(pages.map((item) => [item.url, item])), HOME), { 0: 1, 1: 2 });
});

// --- the whole script

test('crawls sitemap and links, writes every URL, and evaluates a finished run again', async (t) => {
  const { origin, hits } = await serve(t, {
    '/robots.txt': { body: 'User-agent: *\nDisallow: /private\nSitemap: ORIGIN/sitemap.xml', headers: { 'content-type': 'text/plain' } },
    '/sitemap.xml': urlset('/', '/a/', '/alone/', '/private/x', '/gone/'),
    '/': html({ title: 'Home', canonical: 'ORIGIN/', body: '<nav><a href="/a/">A</a></nav>', main: '<a href="/a/">A</a> <a href="/extra/">E</a> <a href="/dead/">D</a> <a href="/file.pdf">P</a>' }),
    '/a/': html({ title: 'A', canonical: 'ORIGIN/a/' }),
    '/extra/': html({ title: 'Extra', canonical: 'ORIGIN/extra/' }),
    '/alone/': html({ title: 'Alone', canonical: 'ORIGIN/alone/' }),
  });
  const dir = join(temp, 'full');
  const first = await run(origin, '--out', dir, '--delay', '0');
  assert.equal(first.code, 1, first.out);
  const result = await audit(dir);
  const rules = rulesOf(result);
  assert.equal(result.summary.complete, true);
  assert.deepEqual(rules['link-broken'].items.map((item) => item.url), [`${origin}/dead/`]);
  assert.deepEqual(rules['sitemap-http-error'].items.map((item) => item.url), [`${origin}/gone/`]);
  assert.deepEqual(rules['sitemap-robots-blocked'].items.map((item) => item.url), [`${origin}/private/x`]);
  assert.deepEqual(rules.orphan.items.map((item) => item.url), [`${origin}/alone/`]);
  assert.deepEqual(rules['not-in-sitemap'].items.map((item) => item.url), [`${origin}/extra/`]);
  assert.equal(rules['soft-404'], undefined);
  assert.ok(!hits.includes('/private/x') && !hits.includes('/file.pdf'));

  assert.match((await run(origin, '--out', dir)).out, /already holds a run/);
  const before = hits.filter((path) => path === '/a/').length;
  const again = await run('--resume', dir);
  assert.equal(again.code, 1, again.out);
  assert.deepEqual(Object.keys(rulesOf(await audit(dir))).sort(), Object.keys(rules).sort());
  assert.ok(hits.filter((path) => path === '/a/').length <= before + 2, 'a finished crawl is not fetched again');
});

test('--limit samples every template and says that the crawl is partial', async (t) => {
  const products = Array.from({ length: 60 }, (_, i) => `/product/${i}`);
  const routes = { '/sitemap.xml': urlset(...products, '/blog/one', '/blog/two') };
  for (const path of ['/', '/blog/one', '/blog/two', ...products]) routes[path] = html({ title: path, canonical: `ORIGIN${path}` });
  const { origin } = await serve(t, routes);
  const dir = join(temp, 'limit');
  const { out } = await run(origin, '--out', dir, '--delay', '0', '--limit', '10');
  const { summary, findings } = await audit(dir);
  assert.equal(summary.pages, 10);
  assert.equal(summary.complete, false);
  assert.equal(Object.entries(summary.templates).find(([name]) => name.endsWith('/blog/*'))[1], 2);
  assert.equal(findings.some((item) => item.rule === 'orphan'), false);
  assert.match(out, /PARTIAL/);
});

test('a missing page that answers 200 and a copy without the right canonical are found', async (t) => {
  const { origin } = await serve(t, new Proxy({ '/sitemap.xml': urlset('/', '/blog/a') }, {
    get: (routes, path) => routes[path] ?? (String(path).endsWith('.xml') || path === '/robots.txt' ? undefined : html({ title: 'Same', canonical: 'ORIGIN/somewhere', main: '<a href="/blog/a">a</a>' }).replace('/somewhere', String(path).split('?')[0])),
  }));
  const dir = join(temp, 'soft');
  await run(origin, '--out', dir, '--delay', '0', '--limit', '10', '--host', origin.replace('localhost', '127.0.0.1'));
  const rules = rulesOf(await audit(dir));
  assert.ok(rules['soft-404'] && rules['second-host'] && rules['address-variant']);
});

test('a bot protection is no result: exit 2, also when it starts during the crawl', async (t) => {
  const challenge = { status: 403, headers: { 'cf-mitigated': 'challenge' }, body: '<title>Just a moment...</title>' };
  const wall = await serve(t, { '/': challenge });
  const refused = await run(wall.origin, '--out', join(temp, 'wall'));
  assert.equal(refused.code, 2);
  assert.match(refused.out, /bot protection/);

  const paths = Array.from({ length: 30 }, (_, i) => `/p/${i}`);
  const routes = { '/': html({ title: 'Home' }), '/sitemap.xml': urlset('/', ...paths) };
  for (const path of paths) routes[path] = challenge;
  const { origin } = await serve(t, routes);
  const later = await run(origin, '--out', join(temp, 'later'), '--delay', '0');
  assert.equal(later.code, 2, later.out);
  assert.match(later.out, /NOT A RESULT/);
  const { summary, findings } = await audit(join(temp, 'later'));
  assert.ok(summary.pages < 12, 'it stops early');
  assert.equal(findings.some((item) => /title|http-error|link-broken/.test(item.rule)), false);
});

test('an overloaded page is asked again and then read', async (t) => {
  let asked = 0;
  const { origin } = await serve(t, {
    '/sitemap.xml': urlset('/', '/busy'),
    '/': html({ title: 'Home', canonical: 'ORIGIN/', main: '<a href="/busy">b</a>' }),
    '/busy': () => (++asked === 1 ? { status: 503, body: 'busy' } : html({ title: 'Busy', canonical: 'ORIGIN/busy' })),
  });
  const dir = join(temp, 'busy');
  await run(origin, '--out', dir, '--delay', '0');
  assert.equal(rulesOf(await audit(dir))['temporary-error'], undefined);
});

test('--urls checks old addresses', async (t) => {
  const { origin } = await serve(t, { '/': html({ title: 'Home', canonical: 'ORIGIN/' }), '/old': { status: 301, headers: { location: '/' } } });
  const list = join(temp, 'old.csv');
  await writeFile(list, `${origin}/old,301\n${origin}/lost,404\n`);
  const dir = join(temp, 'old');
  await run(origin, '--out', dir, '--delay', '0', '--urls', list);
  assert.deepEqual(rulesOf(await audit(dir))['listed-url-lost'].items, [{ url: `${origin}/lost`, detail: 'HTTP 404' }]);
});

test('plain 403 on everything is a wall, not twenty broken pages', async (t) => {
  const paths = Array.from({ length: 30 }, (_, i) => `/p/${i}`);
  const routes = { '/': html({ title: 'Home' }), '/sitemap.xml': urlset('/', ...paths) };
  for (const path of paths) routes[path] = { status: 403, body: 'Forbidden' };
  const { origin } = await serve(t, routes);
  const dir = join(temp, 'forbidden');
  assert.equal((await run(origin, '--out', dir, '--delay', '0')).code, 2);
  assert.equal(rulesOf(await audit(dir))['sitemap-http-error'], undefined);
});

test('a success at the end of the batch does not hide ten refusals', async (t) => {
  const paths = Array.from({ length: 12 }, (_, i) => `/p/${i}`);
  const routes = { '/': html({ title: 'Home', canonical: 'ORIGIN/' }), '/sitemap.xml': urlset('/', ...paths) };
  for (const [i, path] of paths.entries()) routes[path] = i < 10 ? { status: 403, body: 'Forbidden' } : html({ title: path, canonical: `ORIGIN${path}` });
  const { origin } = await serve(t, routes);
  assert.equal((await run(origin, '--out', join(temp, 'late-success'), '--delay', '0')).code, 2);
});

test('a protection that appears only on retry stops the audit', async (t) => {
  const asked = {};
  const paths = Array.from({ length: 6 }, (_, i) => `/p/${i}`);
  const routes = { '/': html({ title: 'Home', canonical: 'ORIGIN/' }), '/sitemap.xml': urlset('/', ...paths) };
  for (const path of paths) routes[path] = () => ((asked[path] = (asked[path] ?? 0) + 1) === 1 ? { status: 503, body: 'busy' } : { status: 403, body: '<title>Just a moment...</title>' });
  const { origin } = await serve(t, routes);
  const { code, out } = await run(origin, '--out', join(temp, 'retry-wall'), '--delay', '0');
  assert.equal(code, 2, out);
  assert.match(out, /before the crawl was stopped/);
});

test('an asked address that redirects into the queue is followed beyond the limit', async (t) => {
  const { origin } = await serve(t, {
    '/': html({ title: 'Home', canonical: 'ORIGIN/' }), '/sitemap.xml': urlset('/', '/a', '/b'),
    '/a': html({ title: 'A', canonical: 'ORIGIN/a' }), '/b': html({ title: 'B', canonical: 'ORIGIN/b' }), '/was-b': { status: 301, headers: { location: '/b' } },
  });
  const dir = join(temp, 'asked');
  await run(origin, '--out', dir, '--delay', '0', '--limit', '1');
  const list = join(temp, 'asked.txt');
  await writeFile(list, `${origin}/was-b\n`);
  await run('--resume', dir, '--urls', list, '--delay', '0');
  assert.deepEqual((await readPages(dir)).map((item) => item.url).sort(), [`${origin}/`, `${origin}/b`, `${origin}/was-b`]);
});

test('a page with the script of a bot protection is a page', async (t) => {
  const { origin } = await serve(t, { '/': html({ title: 'Home', canonical: 'ORIGIN/', head: '<script src="/_Incapsula_Resource?x"></script>' }) });
  assert.equal((await run(origin, '--out', join(temp, 'incapsula'), '--delay', '0')).code, 1);
});

test('Disallow: / for everyone is the finding, not a failed audit', async (t) => {
  const { origin, hits } = await serve(t, { '/': html(), '/robots.txt': 'User-agent: *\nDisallow: /' });
  const dir = join(temp, 'closed');
  const { code, out } = await run(origin, '--out', dir, '--delay', '0');
  assert.equal(code, 1, out);
  assert.equal(rulesOf(await audit(dir))['home-not-indexable'].items[0].detail, 'blocked by robots.txt');
  assert.ok(hits.every((path) => path === '/' || path.endsWith('.xml') || path === '/robots.txt'));
});

test('links of a page that answers only on retry are followed', async (t) => {
  let asked = 0;
  const { origin } = await serve(t, {
    '/': () => (++asked === 2 ? { status: 503, body: 'busy' } : html({ title: 'Home', canonical: 'ORIGIN/', main: '<a href="/a">a</a>' })),
    '/a': html({ title: 'A', canonical: 'ORIGIN/a' }),
  });
  const dir = join(temp, 'late');
  await run(origin, '--out', dir, '--delay', '0');
  assert.equal((await audit(dir)).summary.pages, 2);
});

test('an endless calendar ends, and is named', async (t) => {
  const { origin } = await serve(t, new Proxy({}, {
    get: (_, path) => {
      const day = /^\/\?d=(\d+)$/.exec(String(path))?.[1] ?? (path === '/' ? 0 : undefined);
      return day === undefined ? undefined : html({ title: `Day ${day}`, canonical: 'ORIGIN/', main: `<a href="/?d=${Number(day) + 1}">next</a>` });
    },
  }));
  const dir = join(temp, 'endless');
  const { out } = await run(origin, '--out', dir, '--delay', '0', '--limit', 'all');
  assert.equal((await audit(dir)).summary.pages, 201);
  assert.match(out, /Endless addresses/);
});

test('resume: a broken last line costs nothing, --urls is read on top of the limit', async (t) => {
  const routes = {
    '/sitemap.xml': urlset('/', '/a', '/old'),
    '/': html({ title: 'Home', canonical: 'ORIGIN/', body: '<nav><a href="/old">o</a></nav>', main: '<a href="/a">a</a>' }),
    '/a': html({ title: 'A', canonical: 'ORIGIN/a', body: '<nav><a href="/old">o</a></nav>' }),
    '/old': html({ title: 'Old', canonical: 'ORIGIN/old' }),
  };
  const { origin } = await serve(t, routes);
  const dir = join(temp, 'resume');
  await run(origin, '--out', dir, '--delay', '0', '--limit', '3');
  await appendFile(join(dir, 'pages.jsonl'), '{"url":"brok');
  const list = join(temp, 'urls.csv');
  await writeFile(list, `"${origin}/lost";15\n${origin}/a;3\n`);
  await run('--resume', dir, '--urls', list, '--delay', '0');
  assert.deepEqual(rulesOf(await audit(dir))['listed-url-lost'].items.map((item) => item.url), [`${origin}/lost`]);
  await run('--resume', dir);
  const pages = await readPages(dir);
  assert.deepEqual(pages.find((item) => item.url === `${origin}/a`).menuLinks, [`${origin}/old`]);
  assert.equal(pages.length, 4);
});

test('a sitemap start uses the page the site really opens on', async (t) => {
  const { origin } = await serve(t, { '/': { status: 302, headers: { location: '/pl/' } }, '/pl/': html({ title: 'PL', canonical: 'ORIGIN/pl/' }), '/map.xml': urlset('/pl/') });
  const dir = join(temp, 'start');
  await run(`${origin}/map.xml`, '--out', dir, '--delay', '0');
  const rules = rulesOf(await audit(dir));
  assert.equal(rules['home-not-indexable'], undefined);
  assert.equal(rules.orphan, undefined);
});

test('wrong calls exit 2', async () => {
  for (const args of [[], ['https://e.com', '--limit', '0'], ['https://e.com', '--nope'], ['https://e.com', '--limit'], ['https://e.com', '--out', '--ignore-robots'], ['--resume', join(temp, 'nothing')], ['https://e.com', '--resume', temp], ['https://e.com', '--search', join(temp, 'none.json')]]) {
    assert.equal((await run(...args)).code, 2, args.join(' '));
  }
});
