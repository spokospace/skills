#!/usr/bin/env node
// Crawls a live site and reports what search engines would stumble over. Node 20+, nothing to install.
//
// Usage: node site-audit.mjs <https://example.com | sitemap URL> [options]
//        node site-audit.mjs --resume <dir> [options]
//
//   --limit <n|all>     pages to fetch, default 500. A large sitemap is sampled across its templates.
//   --out <dir>         a new folder for the results, default seo-audit/<host>/<date-time>
//   --resume <dir>      fetch only what is missing and evaluate again; raise --limit to read more
//   --previous <dir>    compare with an earlier audit: lost pages, new noindex, a shrunken sitemap
//   --search <file>     Search Console pages (gsc-report.py pages): findings on pages with clicks first
//   --urls <file>       old addresses, one per line or first CSV column, that must still lead somewhere;
//                       these and the --search pages are read on top of the limit
//   --host <origin>     another address of the same site, e.g. https://example.pages.dev; repeatable
//   --concurrency <n>   1–10, default 4     --delay <ms>    between batches, default 250
//   --timeout <ms>      default 15000       --user-agent <string>
//   --ignore-robots     also fetch what robots.txt forbids to all crawlers; only for your own site
//
// Pages come from the sitemaps, from internal links, and from canonical, hreflang and redirect
// targets. It writes pages.jsonl (the facts of every page) and audit.json (findings with every URL).
//
// What it cannot see: content added by JavaScript, how a bot protection treats the real Googlebot,
// what Google indexed, and speed. SKILL.md says how to check those.
//
// Exit 0 = no findings; 1 = findings; 2 = wrong call, or the site could not be read
// (bot protection, errors): then the findings are not a result.

import { existsSync, realpathSync } from 'node:fs';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs as parseCommand } from 'node:util';

import { bareHost, follow, isWebAddress, readSitemaps, request, strictKey, USER_AGENT } from './lib/fetch.mjs';
import { isAsset, readPage } from './lib/page.mjs';
import { clickDepth, countTemplates, findIssues, isAllowed, isLoaded, isTemporary, isUnknown, normalizeRobots, push, SEVERITIES, templateOf } from './lib/rules.mjs';
import { AI_CRAWLERS, classifyAICrawlers, createCrawlPacer, getRetryDelay, parseRobotsTxt } from './lib/spokoseo.mjs';

const SITEMAP_PATHS = ['/sitemap-index.xml', '/sitemap_index.xml', '/sitemap.xml', '/wp-sitemap.xml'];
const SITEMAP_SHARE = 0.8; // of a limited crawl; the rest goes to links and targets
const BLOCKED_IN_A_ROW = 5;
const REFUSED_IN_A_ROW = 10; // plain 401/403: single pages may be closed, ten in a row are a wall
// Calendars and filters link to themselves without end.
const MAX_LINKED = { query: 200, path: 5000 }; // addresses of one template that only links lead to
const MAX_PAGES = 100_000;
const MIN_READ = 0.8; // below this share of answered pages the crawl is no result
const TINY_SITEMAP = 5;
const RETRY = { attempts: 2, retryBaseDelay: 2000, giveUpAfter: 10 };
const SITE_CHECK_PAUSE = 250;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const note = (message) => console.error(`[site-audit] ${message}`);

function usage(message) {
  note(message);
  console.error('usage: node site-audit.mjs <url> [--limit n|all] [--out dir] [--previous dir] [--search file] [--urls file] [--host origin] [--concurrency n] [--delay ms] [--timeout ms] [--user-agent s] [--ignore-robots] | --resume <dir>');
  process.exit(2);
}

function parseArgs(args) {
  const text = { type: 'string' };
  let parsed;
  try {
    parsed = parseCommand({
      args,
      allowPositionals: true,
      options: {
        limit: text, out: text, resume: text, previous: text, search: text, urls: text, concurrency: text, delay: text, timeout: text,
        'user-agent': text, host: { type: 'string', multiple: true }, 'ignore-robots': { type: 'boolean' },
      },
    });
  } catch (error) {
    usage(error.message);
  }
  const { values, positionals } = parsed;
  const number = (name, fallback, min, max) => {
    const value = values[name] === undefined ? fallback : Number(values[name]);
    return Number.isInteger(value) && value >= min && value <= max ? value : usage(`--${name} must be a whole number, ${min}–${max}`);
  };
  if (positionals.length > 1) usage(`unexpected argument ${positionals[1]}`);
  let [start] = positionals;
  if (!start === !values.resume) usage('give a URL, or --resume with the folder of an earlier run');
  if (start && !/^https?:\/\//.test(start)) start = `https://${start}`;
  if (start && !URL.canParse(start)) usage(`not a URL: ${start}`);
  return {
    ...values,
    start,
    limit: values.limit === 'all' ? MAX_PAGES : values.limit && number('limit', 0, 1, MAX_PAGES),
    host: (values.host ?? []).map((host) => (isWebAddress(host) ? new URL(host).origin : usage(`--host is not a URL: ${host}`))),
    concurrency: number('concurrency', 4, 1, 10),
    delay: number('delay', 250, 0, 60000),
    timeout: number('timeout', 15000, 1000, 120000),
    userAgent: values['user-agent'] ?? USER_AGENT,
    ignoreRobots: values['ignore-robots'] ?? false,
  };
}

const readInput = (file) => readFile(file, 'utf8').catch(() => usage(`cannot read ${file}`));

/** One URL of each template in turn, so a limited crawl sees every template and not the first thousand products. */
export function interleave(urls) {
  const groups = new Map();
  for (const url of urls) push(groups, templateOf(url), url);
  const order = [];
  let left = [...groups.values()];
  for (let i = 0; left.length; i++) {
    left = left.filter((group) => group.length > i);
    for (const group of left) order.push(group[i]);
  }
  return order;
}

/**
 * The page store. Every answer is appended to pages.jsonl at once, so an interrupted run can go on.
 * Links repeat on thousands of pages, so a line `{ from, urls }` lists each address once, and
 * `bodyLinks` and `menuLinks` hold its numbers. readPages() gives them back as addresses.
 */
class Store {
  constructor(dir) {
    this.file = join(dir, 'pages.jsonl');
    this.pages = new Map();
    this.urls = [];
    this.ids = new Map();
  }

  /** @param {(page: object) => object} [keep] only the fields the caller needs */
  async load(keep = (page) => page) {
    if (!existsSync(this.file)) return this;
    const text = await readFile(this.file, 'utf8');
    for (const line of text.split('\n')) {
      let record;
      try { record = JSON.parse(line); } catch { continue; } // the last line of a killed run
      if (record.urls) record.urls.forEach((url, i) => { this.urls[record.from + i] = url; });
      else if (record.blocked) this.pages.delete(record.url); // a resumed run asks again
      else this.pages.set(record.url, keep(this.withLinks(record)));
    }
    this.urls.forEach((url, id) => this.ids.set(url, id));
    if (text && !text.endsWith('\n')) await appendFile(this.file, '\n'); // keep the broken line apart from the next one
    return this;
  }

  withLinks(record) {
    const read = (ids) => ids.map((id) => this.urls[id]).filter(Boolean); // one shared string per address
    return record.bodyLinks ? { ...record, bodyLinks: read(record.bodyLinks), menuLinks: read(record.menuLinks) } : record;
  }

  async save(records) {
    const from = this.urls.length;
    const number = (url) => {
      if (!this.ids.has(url)) this.ids.set(url, this.urls.push(url) - 1);
      return this.ids.get(url);
    };
    const lines = records.map((page) => {
      const record = page.bodyLinks ? { ...page, bodyLinks: page.bodyLinks.map(number), menuLinks: page.menuLinks.map(number) } : page;
      this.pages.set(page.url, this.withLinks(record));
      return JSON.stringify(record);
    });
    if (this.urls.length > from) lines.unshift(JSON.stringify({ from, urls: this.urls.slice(from) }));
    await appendFile(this.file, `${lines.join('\n')}\n`);
  }
}

/** For scripts that query a finished audit: every page as an object, links as addresses. */
export const readPages = async (dir) => [...(await new Store(dir).load()).pages.values()];

async function readOne(url, http) {
  const { headers, body, ...answer } = await request(url, { ...http, wantBody: (head) => /html/i.test(head.get('content-type') ?? 'html') });
  const record = { url, ...answer };
  if (!isLoaded(record)) return record;
  const facts = readPage(body ?? Buffer.alloc(0), headers, url);
  if (body) return { ...record, ...facts, html: true };
  // A PDF or an image: only its headers speak.
  return { ...record, robots: facts.robots, noindex: facts.noindex, canonicals: facts.canonicals, hreflang: facts.hreflang };
}

/**
 * Fetches everything that is known and may be fetched, politely, until the limit.
 * @param {string[]} audit.asked addresses the caller named: read first and on top of the limit
 * @param {string[]} audit.known addresses of an earlier audit: read when there is room
 */
async function crawl({ site, store, http, options, asked, known }) {
  const { home, sitemap, robots } = site;
  const { pages } = store;
  const isOurs = (url) => bareHost(url) === bareHost(home);
  const mayFetch = (url) => options.ignoreRobots || !isOurs(url) || isAllowed(robots, 'site-seo-audit', url);
  const queues = { asked: [], sitemap: [], target: [], link: [] };
  const queued = new Set();
  const linked = new Map(); // template -> addresses found through links only
  const capped = new Set();
  let limit = Math.max(options.limit, pages.size);
  const enqueue = (queue, url) => {
    if (queued.has(url)) return;
    queued.add(url);
    if (!isWebAddress(url) || pages.has(url) || !mayFetch(url)) return;
    if (queue === 'link') {
      if (isAsset(url)) return;
      const template = templateOf(url);
      const count = (linked.get(template) ?? 0) + 1;
      linked.set(template, count);
      if (count > (template.includes('?') ? MAX_LINKED.query : MAX_LINKED.path)) {
        capped.add(template);
        return;
      }
    }
    if (queue === 'asked') limit++;
    queues[queue].push(url);
  };
  const askedFor = new Set();
  const discover = (page) => {
    // A redirect away from the site ends there: the other site is not audited.
    if (page.location && (!isOurs(page.url) || isOurs(page.location))) {
      if (askedFor.has(page.url)) askedFor.add(page.location);
      enqueue(askedFor.has(page.url) ? 'asked' : 'target', page.location);
    }
    if (!isOurs(page.url)) return;
    for (const canonical of page.canonicals ?? []) enqueue('target', canonical);
    for (const { href } of page.hreflang ?? []) enqueue('target', href);
    for (const links of [page.bodyLinks, page.menuLinks]) for (const link of links ?? []) enqueue('link', link); // always of this site
  };
  enqueue('target', home);
  for (const url of asked) {
    askedFor.add(url);
    enqueue('asked', url);
  }
  for (const url of interleave([...sitemap.keys()].filter(isOurs))) enqueue('sitemap', url);
  for (const { alternates } of sitemap.values()) for (const { href } of alternates) enqueue('target', strictKey(href));
  for (const page of [...pages.values()]) discover(page);
  for (const url of known) enqueue('link', url);

  const left = () => Object.values(queues).reduce((sum, queue) => sum + queue.length, 0);
  const take = () => {
    if (queues.target[0] === home) return queues.target.shift();
    if (queues.asked.length) return queues.asked.shift();
    if (queues.sitemap.length && sitemapShare-- > 0) return queues.sitemap.shift();
    return queues.target.shift() ?? queues.link.shift() ?? queues.sitemap.shift();
  };
  let sitemapShare = Math.ceil(options.limit * SITEMAP_SHARE) - [...pages.keys()].filter((url) => sitemap.has(url)).length;

  /** Answers in a row that show a wall instead of the site. Other hosts do not count. */
  let wall = [];
  let isStopped = false;
  const watch = async (records) => {
    for (const record of records) {
      if (!isOurs(record.url)) continue;
      if (record.blocked || [401, 403].includes(record.status)) wall.push(record);
      else wall = [];
    }
    isStopped = wall.filter((record) => record.blocked).length >= BLOCKED_IN_A_ROW || wall.length >= REFUSED_IN_A_ROW;
    // Ten plain refusals in a row are no statement about ten pages.
    if (isStopped) await store.save(wall.filter((record) => !record.blocked).map((record) => ({ ...record, blocked: true })));
  };

  const pacer = createCrawlPacer({ batchSize: options.concurrency, delayBetweenBatches: options.delay, throttledDelay: 1000, maxDelayBetweenBatches: 10000, stepUpAfter: 5 }, isTemporary);
  const before = pages.size;
  const started = Date.now();
  let nextReport = 20;
  const readQueues = async () => {
    while (pages.size < limit && left() && !isStopped) {
      const batch = [];
      while (left() && batch.length < Math.min(pacer.concurrency, limit - pages.size)) batch.push(take());
      const records = await Promise.all(batch.map((url) => readOne(url, http)));
      await store.save(records);
      records.forEach(discover);
      await watch(records);
      const done = pages.size - before;
      if (done >= nextReport) {
        nextReport = done + 200;
        const pending = Math.min(limit - pages.size, left());
        note(`${pages.size} read, at least ${pending} to go, about ${Math.ceil((pending * (Date.now() - started)) / done / 60000)} min`);
      }
      const pause = pacer.recordBatch(records);
      if (left()) await wait(pause);
    }
  };
  const tries = new Map();
  const retry = async (failing) => {
    note(`asking again for ${failing.length} page(s) that timed out or were refused`);
    let failedInARow = 0;
    for (const page of failing) {
      const attempt = (tries.get(page.url) ?? 0) + 1;
      // Ten failures in a row: the server is down, more requests do not help it.
      tries.set(page.url, failedInARow >= RETRY.giveUpAfter ? RETRY.attempts : attempt);
      if (failedInARow >= RETRY.giveUpAfter) continue;
      await wait(getRetryDelay(attempt, page.retryAfterMs, RETRY));
      const record = await readOne(page.url, { ...http, timeout: http.timeout * 2 });
      await store.save([record]);
      discover(record);
      failedInARow = isTemporary(record) ? failedInARow + 1 : 0;
    }
  };
  for (;;) {
    await readQueues(); // a page that answers on retry brings new links, so this runs again
    const failing = isStopped ? [] : [...pages.values()].filter((page) => isTemporary(page) && (tries.get(page.url) ?? 0) < RETRY.attempts);
    if (!failing.length) break;
    await retry(failing);
  }
  if (isStopped) note(`stopped: the last ${wall.length} answers were a bot protection or a refusal`);
  return { left: left(), isStopped, capped: [...capped] };
}

/** Questions about the site rather than its pages: other hosts, http, missing pages, address variants, share images. */
async function checkSite({ home, pages, http, hosts, add }) {
  const { protocol, host, origin } = new URL(home);
  const ask = async (url, extra) => {
    await wait(SITE_CHECK_PAUSE);
    const answer = await follow(url, { ...http, ...extra });
    return { ...answer, facts: answer.status === 200 && answer.body && !answer.blocked ? readPage(answer.body, answer.headers, answer.url) : null };
  };
  const good = [...pages.values()].filter((page) => page.html && !page.noindex && new URL(page.url).origin === origin);
  const sample = interleave(good.map((page) => page.url).filter((url) => new URL(url).pathname !== '/' && !new URL(url).search)).slice(0, 3);

  const others = [`${protocol}//${host.startsWith('www.') ? host.slice(4) : `www.${host}`}`, ...hosts];
  if (protocol === 'https:') others.unshift(`http://${host}`);
  for (const other of new Set(others)) {
    for (const url of [home, ...sample.slice(0, 1)]) {
      const address = other + new URL(url).pathname;
      const answer = await ask(address);
      if (!answer.status || answer.blocked) break; // no such host, or no answer from it
      if (answer.status === 200 && new URL(answer.url).origin !== origin) {
        const { noindex, canonicals = [], title } = answer.facts ?? {};
        const isCopy = title === pages.get(url)?.title;
        add('second-host', address, `200 at ${answer.url}${noindex ? ', noindex' : ''}, canonical ${canonicals[0] ?? 'missing'}${isCopy ? '' : `, another title: "${title ?? ''}"`}`);
      } else if (answer.hops[0] && ![301, 308].includes(answer.hops[0].status)) add('host-redirect-temporary', address, `redirects with ${answer.hops[0].status}`);
    }
  }

  const nowhere = `site-seo-audit-${Math.random().toString(36).slice(2, 10)}`;
  for (const url of new Set([`${origin}/${nowhere}`, ...sample.map((page) => new URL(nowhere, page.replace(/\/$/, '')).href)])) {
    const answer = await ask(url);
    // 401 and 403 are a closed door, not a soft 404.
    if (answer.blocked || answer.status !== 200) continue;
    add('soft-404', url, `${answer.hops.length ? `redirects to ${answer.url}, ` : ''}HTTP 200${answer.facts?.noindex ? ' with noindex' : ''} for a page that does not exist`);
  }

  for (const url of sample) {
    const { pathname } = new URL(url);
    for (const variant of [
      origin + (pathname.endsWith('/') ? pathname.slice(0, -1) : `${pathname}/`),
      strictKey(origin + pathname.replace(/[^/]+\/?$/, (segment) => segment.toUpperCase())),
      `${url}?utm_source=site-seo-audit`,
    ]) {
      const { facts, url: landed } = variant === url ? {} : await ask(variant);
      if (facts && landed !== url && !facts.noindex && !facts.canonicals.includes(url)) add('address-variant', variant, `200, canonical ${facts.canonicals[0] ?? 'missing'}; the page is ${url}`);
    }
  }

  const images = new Map(interleave(good.filter((page) => page.ogImage).map((page) => page.url)).slice(0, 8).map((url) => [pages.get(url).ogImage, url]));
  for (const [image, page] of images) {
    const answer = isWebAddress(image) ? await ask(image, { wantBody: () => false }) : { status: 0, error: 'not a web address' };
    if (!answer.blocked && answer.status !== 200) add('share-image', page, `${image}: ${answer.error ?? `HTTP ${answer.status}`}`);
  }
}

/** robots.txt and the sitemap files themselves. */
function checkFiles({ robotsFile, home, sitemap, sitemapProblems }, add) {
  const { origin } = new URL(home);
  // 4xx means "no rules"; 429 and 5xx pause crawling of the whole site.
  if (!robotsFile.blocked && (robotsFile.status === 429 || robotsFile.status >= 500)) add('robots-error', `${origin}/robots.txt`, `HTTP ${robotsFile.status}`);
  if (robotsFile.isHtml) add('robots-html', `${origin}/robots.txt`);
  for (const { url, problem, detail } of sitemapProblems) add('sitemap-file', url, `${problem}: ${detail}`);
  if (!sitemap.size && !sitemapProblems.length) add('sitemap-missing', `${origin}/`);
  if (sitemap.size && sitemap.size <= TINY_SITEMAP) add('sitemap-tiny', `${origin}/`, `${sitemap.size} URL(s)`);
  for (const url of sitemap.keys()) if (new URL(url).origin !== origin) add('sitemap-foreign', url);
}

async function openSite(start, http) {
  const isSitemap = /\.(xml|gz)$/i.test(new URL(start).pathname);
  const first = await follow(isSitemap ? new URL(start).origin : start, http);
  if (first.blocked || !first.status) {
    note(first.blocked ? `${first.url} answers with a bot protection page, so nothing was checked` : `${first.url}: ${first.error}`);
    process.exit(2);
  }
  const { origin } = new URL(first.url);
  const answer = await follow(`${origin}/robots.txt`, http);
  const text = answer.body?.toString('utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n') ?? '';
  const isHtml = /^\s*<(!doctype|html)/i.test(text);
  const rules = answer.status === 200 && !isHtml ? normalizeRobots(parseRobotsTxt(text)) : null;
  let starts = isSitemap ? [start] : (rules?.sitemaps ?? []).map((url) => strictKey(url, origin)).filter(Boolean);
  for (const path of starts.length ? [] : SITEMAP_PATHS) {
    const probe = await follow(origin + path, { ...http, wantBody: () => false });
    if (probe.status !== 200 || /html/i.test(probe.headers.get('content-type') ?? '')) continue;
    starts = [origin + path];
    break;
  }
  const { urls, files, problems } = await readSitemaps(starts, http);
  note(`${urls.size} URLs in ${files} sitemap file(s)`);
  return {
    home: first.url, takenAt: new Date().toISOString(), robots: rules,
    robotsFile: { status: answer.status, blocked: answer.blocked, isHtml }, sitemap: urls, sitemapProblems: problems,
  };
}

/** The first column: one address per line, or a CSV with commas, semicolons or tabs, quoted or not. */
async function readList(file) {
  const cells = (await readInput(file)).replace(/^\uFEFF/, '').split(/\r?\n/).map((line) => line.trim().match(/^"([^"]*)"|^[^,;\t]*/));
  const urls = [...new Set(cells.map((cell) => strictKey((cell[1] ?? cell[0]).trim())).filter(isWebAddress))];
  return urls.length ? urls : usage(`${file} holds no URLs`);
}

async function readSearch(file) {
  let data;
  try { data = JSON.parse(await readInput(file)); } catch { usage(`${file} is not JSON`); }
  const search = new Map();
  for (const row of data.rows ?? data) {
    const url = strictKey(row.page ?? row.keys?.[0]);
    if (!url) continue;
    // Search Console lists #fragments as pages of their own.
    const sum = search.get(url) ?? { clicks: 0, impressions: 0 };
    search.set(url, { clicks: sum.clicks + (row.clicks ?? 0), impressions: sum.impressions + (row.impressions ?? 0) });
  }
  if (!search.size) usage(`${file} holds no rows with a page`);
  return search;
}

async function readPrevious(dir) {
  const saved = JSON.parse(await readInput(join(dir, 'site.json')));
  const keep = ({ url, status, location, noindex, canonicals }) => ({ url, status, location, noindex, canonicals });
  return { pages: (await new Store(dir).load(keep)).pages, sitemapSize: saved.sitemap.length };
}

function print({ findings, summary }, dir) {
  console.log(`${summary.home}: ${summary.pages} addresses read, ${summary.sitemapSize} in the sitemap${summary.complete ? '' : `; PARTIAL, at least ${summary.left} not read: no orphan check`}`);
  console.log(`clicks from the home page: ${Object.entries(summary.clickDepth).map(([depth, count]) => `${depth}: ${count}`).join(', ')}`);
  for (const severity of SEVERITIES) {
    const group = findings.filter((item) => item.severity === severity);
    if (group.length) console.log(`\n${severity.toUpperCase()}`);
    for (const { rule, message, count, clicks, templates, items } of group) {
      console.log(`- ${rule}: ${message} (${count})${clicks ? `, ${clicks} clicks` : ''}`);
      if (count > 3 && templates.length) console.log(`    ${templates.slice(0, 5).map((item) => `${item.template}: ${item.count} of ${item.of}`).join(' | ')}${templates.length > 5 ? ` | +${templates.length - 5} more` : ''}`);
      for (const { url, detail } of items.slice(0, 3)) console.log(`    ${url}${detail ? `  [${detail}]` : ''}`);
    }
  }
  if (summary.capped.length) console.log(`\nEndless addresses, read only in part (a calendar or filters? keep crawlers out of them): ${summary.capped.join(', ')}`);
  if (summary.unchecked) console.log(`\n${summary.unchecked} address(es) from --urls or --search could not be checked`);
  if (summary.aiCrawlers?.blocked.length) console.log(`\nAI crawlers blocked in robots.txt (the owner's choice, not a fault): ${summary.aiCrawlers.blocked.join(', ')}`);
  console.log(`\nEvery URL: ${join(dir, 'audit.json')}`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const http = { timeout: options.timeout, userAgent: options.userAgent };
  const search = options.search ? await readSearch(options.search) : undefined;
  const listed = options.urls ? await readList(options.urls) : [];
  const previous = options.previous ? await readPrevious(options.previous) : undefined;

  let site;
  let dir = options.resume;
  if (dir) {
    const { sitemap, limit, ...saved } = JSON.parse(await readInput(join(dir, 'site.json')));
    site = { ...saved, sitemap: new Map(sitemap) };
    options.limit ??= limit;
  } else {
    options.limit ??= 500;
    if (options.out && existsSync(join(options.out, 'site.json'))) usage(`${options.out} already holds a run: use --resume ${options.out}, or another --out`);
    site = await openSite(options.start, http);
    dir = options.out ?? join('seo-audit', new URL(site.home).hostname, site.takenAt.slice(0, 19).replace(/[:T]/g, '-'));
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'site.json'), JSON.stringify({ ...site, sitemap: [...site.sitemap], limit: options.limit }));
    note(`results go to ${dir}`);
  }

  const store = await new Store(dir).load();
  const isOurs = (url) => bareHost(url) === bareHost(site.home);
  // Search Console properties of a domain also list its subdomains: those are sites of their own.
  const asked = [...listed, ...[...(search?.keys() ?? [])].filter(isOurs)];
  const known = [...(previous?.pages.values() ?? [])].filter((page) => isLoaded(page) && isOurs(page.url)).map((page) => page.url);
  const { left, isStopped, capped } = await crawl({ site, store, http, options, asked, known });
  const { pages } = store;
  const own = [...pages.values()].filter((page) => isOurs(page.url));
  const read = own.filter((page) => !isUnknown(page)).length / (own.length || 1);
  const complete = !left && read > 0.98;

  const found = new Map();
  const add = (rule, url, detail) => push(found, rule, { url, detail });
  checkFiles(site, add);
  if (own.length && !isStopped) await checkSite({ home: site.home, pages, http, hosts: options.host, add });
  const findings = findIssues({ ...site, pages, complete, previous, search, listed, found });

  const crawlers = site.robots && classifyAICrawlers(site.robots, AI_CRAWLERS.filter((crawler) => !crawler.legacy));
  const names = (group) => group.map((crawler) => crawler.name);
  const summary = {
    home: site.home, takenAt: site.takenAt, pages: pages.size, sitemapSize: site.sitemap.size, complete, left, read, capped,
    unchecked: new Set(asked.filter((url) => isUnknown(pages.get(url)) && isAllowed(site.robots, 'googlebot', url))).size,
    clickDepth: clickDepth(pages, site.home),
    templates: Object.fromEntries([...countTemplates(pages.keys())].sort((a, b) => b[1] - a[1])),
    aiCrawlers: crawlers && { blocked: names(crawlers.blocked), partly: names(crawlers.partial) },
  };
  await writeFile(join(dir, 'audit.json'), JSON.stringify({ summary, findings }, null, 1));
  print({ findings, summary }, dir);
  if (!own.length) {
    console.log('\nrobots.txt forbids the crawl, so no page was read. On your own site --ignore-robots reads them all the same.');
    // Closed to Google as well: that is the finding. Closed to this crawler only: nothing was checked.
    return isAllowed(site.robots, 'googlebot', site.home) ? 2 : 1;
  }
  if (isStopped || read < MIN_READ) {
    console.log(`\nNOT A RESULT: ${Math.round(read * 100)}% of the addresses gave an answer${isStopped ? ' before the crawl was stopped' : ''}. See "The audit itself is blocked" in ref/outside-the-html.md.`);
    return 2;
  }
  return findings.length ? 1 : 0;
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main().then((code) => { process.exitCode = code; }, (error) => {
    note(error.stack ?? error.message);
    process.exitCode = 2;
  });
}
