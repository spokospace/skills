#!/usr/bin/env node
// Collects the facts a page-quality review starts from, and compares them before and after a
// migration or redesign. It reads the HTML the server sends, with parse5; it does not rate pages.
//
// Usage: node page-facts.mjs show <url|file.html> [...]
//        node page-facts.mjs snapshot <urls.txt|map.csv> --out before.json [--base <origin>]
//        node page-facts.mjs compare before.json [--map map.csv] [--base <origin>]
//   all modes: [--concurrency <n>] [--timeout <ms>]
//
// - show: status, title, headings, main text size, author, dates, links to the about, contact,
//   privacy, terms, returns and delivery pages, media, sponsored links and JSON-LD types, as JSON.
//   An error page is shown too, so the 404 page can be reviewed.
// - snapshot: the HTML of every URL in the first column of the file, saved to --out. Take it
//   before the switch: afterwards the old pages are gone.
// - compare: fetches each page again and reports what it lost. `map.csv` is the redirect map of
//   the seo-deploy-check skill (old,status,target): a 3xx row compares the old page with its
//   target, 404/410 rows are skipped. A URL that is not in the map is compared with itself.
//   `--base https://staging.example.com` replaces every origin, to compare on staging.
//
// parse5 has to be installed in the project (`npm i -D parse5`); run the script from its root.
//
// What it cannot see: a loss of less than a fifth of the text, content added by JavaScript, how
// ads and pop-ups cover the page, whether a claim is true, and what others say about the site.
// The review covers those.
//
// Exit 0 = done, nothing lost; 1 = findings (one line each: URL, rule, value); 2 = wrong call,
// nothing checked or, in show and snapshot, a page that could not be read.

import { existsSync, realpathSync } from 'node:fs';
import { access, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const KEPT_TEXT = 0.8; // below this share of the old words, the main text counts as lost
const SAME_TEXT = 0.98; // above this share in both directions, the text counts as unchanged
const KEPT_IMAGES = 0.75; // blocks of related items rotate, so a few images fewer are no finding
const MAP_STATUS = [200, 301, 302, 307, 308, 404, 410]; // the ones redirect-check.mjs accepts
const BLOCK = /^(address|article|aside|blockquote|br|dd|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|li|main|ol|option|p|pre|section|table|td|th|tr|ul)$/;
const CONTENT_TYPE = /Article|Posting|Recipe|Review|HowTo|VideoObject|Report/;
// Matched against the last path segment and the link text: lower case, no diacritics, single spaces.
const TRUST_LINKS = {
  about: /^about\b|^o (nas|mnie|firmie|stronie|serwisie|blogu)\b|^(our team|zespol|kim jestesmy)\b/,
  contact: /\b(contact|kontakt)/,
  privacy: /\b(privacy|prywatnosc)/,
  terms: /^(terms|regulamin)/,
  returns: /\b(returns?|refunds?|zwrot(y|u|ow)?|reklamacj[aei])\b/,
  delivery: /\b(shipping|delivery|dostaw[ay]|wysylk[ai])\b/,
};

function usage(message) {
  console.error(`[page-facts] ${message}`);
  console.error('usage: node page-facts.mjs show <url|file.html> [...] | snapshot <urls.txt|map.csv> --out before.json | compare before.json [--map map.csv]; snapshot and compare take [--base <origin>]');
  process.exit(2);
}

function parseArgs(argv) {
  const options = { mode: argv[0], inputs: [], out: null, map: null, base: null, concurrency: 4, timeout: 15000 };
  if (!['show', 'snapshot', 'compare'].includes(options.mode)) usage('the first argument is show, snapshot or compare');
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (['--out', '--map', '--base'].includes(arg)) {
      if (!argv[i + 1]) usage(`${arg} needs a value`);
      options[arg.slice(2)] = argv[++i];
    } else if (['--concurrency', '--timeout'].includes(arg)) options[arg.slice(2)] = Number(argv[++i]);
    else if (arg.startsWith('--')) usage(`unknown option ${arg}`);
    else options.inputs.push(arg);
  }
  if (!options.inputs.length) usage('nothing to read');
  if (options.mode !== 'show' && options.inputs.length > 1) usage(`unexpected argument ${options.inputs[1]}`);
  if (options.mode === 'snapshot' && !options.out) usage('snapshot needs --out');
  if (options.base) {
    if (!URL.canParse(options.base)) usage(`--base is not a URL: ${options.base}`);
    options.base = new URL(options.base).origin;
  }
  if (!(options.concurrency >= 1 && options.concurrency <= 32)) usage('--concurrency must be 1–32');
  // A timer holds 31 bits: a longer one would fire at once.
  if (!(Number.isInteger(options.timeout) && options.timeout >= 1000 && options.timeout < 2 ** 31)) usage('--timeout must be a whole number of ms, 1000 or more');
  return options;
}

async function loadParse5() {
  try {
    return await import('parse5');
  } catch {
    // Not next to the script: look in the project the script is run from.
  }
  try {
    const require = createRequire(join(process.cwd(), 'package.json'));
    return await import(pathToFileURL(require.resolve('parse5')).href);
  } catch {
    usage('parse5 is not installed in this project: run `npm i -D parse5` (or pnpm/yarn), then run the script from the project root');
  }
}

const attr = (node, name) => node.attrs?.find((attribute) => attribute.name === name)?.value;
const squash = (string) => string.replace(/\s+/g, ' ').trim();
const fold = (string) => string.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '');
const words = (string) => fold(string).match(/[\p{L}\p{N}]+/gu) ?? [];

const isCode = (node) => /^(head|script|style|noscript|template)$/.test(node.tagName ?? '');

/** Code, menus, consent banners, and the header, footer and asides of the site rather than of its content. */
function isOutsideContent(node) {
  if (isCode(node) || ['nav', 'svg'].includes(node.tagName)) return true;
  if (/cookie-?(banner|bar|notice)|consent/i.test(`${attr(node, 'id') ?? ''} ${attr(node, 'class') ?? ''}`)) return true;
  if (!['header', 'footer', 'aside'].includes(node.tagName)) return false;
  for (let parent = node.parentNode; parent; parent = parent.parentNode) {
    if (/^(main|article|section)$/.test(parent.tagName ?? '') || attr(parent, 'role') === 'main') return false;
  }
  return true;
}

function elements(node, skip = () => false, found = []) {
  if (skip(node)) return found;
  if (node.tagName) found.push(node);
  for (const child of node.childNodes ?? []) elements(child, skip, found);
  return found;
}

function text(node, skip = isCode) {
  if (node.nodeName === '#text') return node.value;
  if (skip(node)) return ' ';
  const inner = (node.childNodes ?? []).map((child) => text(child, skip)).join('');
  return BLOCK.test(node.tagName ?? '') ? ` ${inner} ` : inner;
}

/** The main content: <main>, else the only <article> when it holds most of the text, else the whole page. */
function mainRegion(all) {
  const main = all.find((node) => node.tagName === 'main' || attr(node, 'role') === 'main');
  if (main) return main;
  const page = all.find((node) => node.tagName === 'body' || node.tagName === 'frameset');
  const articles = all.filter((node) => node.tagName === 'article');
  const size = (node) => words(text(node, isOutsideContent)).length;
  return articles.length === 1 && size(articles[0]) >= size(page) / 2 ? articles[0] : page;
}

/** Every JSON-LD node (`nodes`), and those that describe the page itself, content types first (`own`). */
function readJsonLd(all) {
  const nodes = [];
  const own = [];
  const visit = (value, isOwn) => {
    if (Array.isArray(value)) value.forEach((item) => visit(item, isOwn));
    else if (value && typeof value === 'object') {
      nodes.push(value);
      if (isOwn && !/Comment|Answer/.test(value['@type'])) own.push(value);
      // Other properties lead to other things: comments, reviews, related articles, list items.
      for (const [key, child] of Object.entries(value)) visit(child, isOwn && ['@graph', 'mainEntity', 'mainEntityOfPage'].includes(key));
    }
  };
  for (const script of all) {
    if (script.tagName !== 'script' || (attr(script, 'type') ?? '').trim().toLowerCase() !== 'application/ld+json') continue;
    try {
      visit(JSON.parse((script.childNodes ?? []).map((child) => child.value ?? '').join('')), true);
    } catch {
      // check-seo.mjs in the seo-deploy-check skill reports JSON-LD that does not parse.
    }
  }
  const isContent = (node) => CONTENT_TYPE.test(node['@type']);
  return { nodes, own: own.sort((a, b) => isContent(b) - isContent(a)) };
}

/** The first link of each kind; an address that names the page wins over a link text. */
function findTrustLinks(links) {
  const byAddress = {};
  const byText = {};
  for (const link of links) {
    const href = attr(link, 'href').trim();
    if (/^(mailto|tel):/i.test(href)) byAddress[href.split(':')[0].toLowerCase()] ??= href;
    else if (URL.canParse(href, 'https://page.invalid/')) {
      const slug = words(new URL(href, 'https://page.invalid/').pathname.split('/').filter(Boolean).at(-1) ?? '');
      const label = words(elements(link).flatMap((node) => node.childNodes).map((node) => node.value ?? ' ').join(' '));
      for (const [kind, pattern] of Object.entries(TRUST_LINKS)) {
        // More words make a teaser ("How to contact support in five steps"), not a link to the page.
        if (slug.length <= 4 && pattern.test(slug.join(' '))) byAddress[kind] ??= href;
        if (label.length <= 4 && pattern.test(label.join(' '))) byText[kind] ??= href;
      }
    }
  }
  return { ...byText, ...byAddress };
}

export function pageFacts(html, parse) {
  const all = elements(parse(html));
  const root = mainRegion(all);
  const main = elements(root, isOutsideContent);
  const count = (...tags) => main.filter((node) => tags.includes(node.tagName)).length;
  const meta = (key, value) => attr(all.find((node) => node.tagName === 'meta' && attr(node, key)?.toLowerCase() === value) ?? {}, 'content');
  const headings = (tag) => main.filter((node) => node.tagName === tag).map((node) => squash(text(node))).filter(Boolean);

  const { nodes: jsonLd, own } = readJsonLd(all);
  const byId = new Map(jsonLd.filter((node) => node['@id'] && node.name).map((node) => [node['@id'], node]));
  const names = [own.find((node) => node.author)?.author ?? []].flat().map((author) =>
    typeof author === 'string' ? author : author?.name ?? byId.get(author?.['@id'])?.name);
  for (const node of all) {
    const marked = (attr(node, 'rel') ?? '').split(/\s+/).includes('author') || attr(node, 'itemprop') === 'author';
    if (marked && node.tagName !== 'link') names.push(text(node));
  }
  names.push(meta('name', 'author'));
  const authors = [...new Set(names.filter((name) => typeof name === 'string').map(squash).filter(Boolean))];
  const visible = fold(squash(text(all.find((node) => node.tagName === 'html'))));

  const itemprop = (name) => {
    const marked = all.filter((node) => attr(node, 'itemprop') === name);
    if (marked.length !== 1) return undefined; // several belong to the items of a list
    return attr(marked[0], 'datetime') ?? attr(marked[0], 'content');
  };
  const date = (key, openGraph) =>
    own.map((node) => node[key]).find((value) => typeof value === 'string') ?? itemprop(key) ?? meta('property', openGraph) ?? null;

  const links = all.filter((node) => node.tagName === 'a' && attr(node, 'href'));
  const mainText = squash(text(root, isOutsideContent));
  const title = all.find((node) => node.tagName === 'title');
  return {
    title: title ? squash(text(title)) : '',
    description: squash(meta('name', 'description') ?? ''),
    h1: headings('h1'),
    h2: headings('h2'),
    region: root.tagName,
    words: words(mainText).length,
    authors,
    authorVisible: authors.some((name) => visible.includes(fold(name))),
    datePublished: date('datePublished', 'article:published_time'),
    dateModified: date('dateModified', 'article:modified_time'),
    timeElements: main.filter((node) => node.tagName === 'time').map((node) => attr(node, 'datetime') ?? squash(text(node))).slice(0, 5),
    trustLinks: findTrustLinks(links),
    sponsoredLinks: links.filter((link) => /\bsponsored\b/i.test(attr(link, 'rel') ?? '')).length,
    media: { images: count('img'), video: count('video', 'iframe'), tables: count('table') },
    jsonLdTypes: [...new Set(jsonLd.flatMap((node) => node['@type'] ?? []))].sort(),
    text: mainText,
  };
}

/** The share of the words of `a` that `b` still has, counting repeats. */
export function keptShare(a, b) {
  const left = new Map();
  for (const word of words(b)) left.set(word, (left.get(word) ?? 0) + 1);
  const old = words(a);
  if (!old.length) return 1;
  let kept = 0;
  for (const word of old) {
    const n = left.get(word) ?? 0;
    if (n > 0) {
      kept++;
      left.set(word, n - 1);
    }
  }
  return kept / old.length;
}

/** Days from one date to another; less than 1 for a mere change of time zone, NaN when one is not a date. */
const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / (24 * 60 * 60 * 1000);
const sameDate = (a, b) => a === b || Math.abs(daysBetween(a, b)) < 1;
const day = (value) => value?.slice(0, 10) ?? 'none';

/** The items of the old list that the new one no longer has. */
function gone(before, after) {
  const now = new Set(after.map(fold));
  return before.filter((item) => !now.has(fold(item)));
}

/** What the new page lost, as [rule, value] pairs. */
export function compareFacts(before, after) {
  const findings = [];
  const add = (rule, value) => findings.push([rule, value]);

  const kept = keptShare(before.text, after.text);
  if (kept < KEPT_TEXT) add('main-text', `${Math.round(kept * 100)}% of the old words kept (${before.words} -> ${after.words} words)`);
  if (before.title !== after.title) add('title', `"${before.title}" -> "${after.title}"`);
  if (before.h1.join(' | ') !== after.h1.join(' | ')) add('h1', `"${before.h1.join(' | ')}" -> "${after.h1.join(' | ')}"`);
  const sections = gone(before.h2, after.h2);
  if (sections.length) add('sections', `h2 gone: ${sections.map((heading) => `"${heading}"`).join(', ')}`);

  const authors = gone(before.authors, after.authors);
  if (authors.length) add('author', `gone: ${authors.join(', ')}`);
  else if (before.authorVisible && !after.authorVisible) add('author', `only in the markup, not visible: ${after.authors.join(', ')}`);

  if (before.datePublished && !sameDate(before.datePublished, after.datePublished)) {
    add('date-published', `${day(before.datePublished)} -> ${day(after.datePublished)}`);
  }
  // On a page without its own date the first <time> may be the newest item of a list.
  const [shown] = before.timeElements;
  const isOwnDate = before.datePublished || before.timeElements.length === 1;
  if (shown && isOwnDate && !after.timeElements.some((value) => sameDate(shown, value))) {
    add('date-visible', `${day(shown)} -> ${day(after.timeElements[0])}`);
  }
  const lastDate = before.dateModified ?? before.datePublished;
  const isSameText = kept >= SAME_TEXT && keptShare(after.text, before.text) >= SAME_TEXT;
  if (isSameText && daysBetween(lastDate, after.dateModified) >= 1) {
    add('date-modified', `${day(lastDate)} -> ${day(after.dateModified)}, but the text is the same`);
  }

  const links = gone(Object.keys(before.trustLinks), Object.keys(after.trustLinks));
  if (links.length) add('trust-links', `gone: ${links.join(', ')}`);
  for (const [kind, n] of Object.entries(before.media)) {
    const expected = kind === 'images' ? n * KEPT_IMAGES : n;
    if (after.media[kind] < expected) add('media', `${kind}: ${n} -> ${after.media[kind]}`);
  }
  const types = gone(before.jsonLdTypes, after.jsonLdTypes);
  if (types.length) add('json-ld', `types gone: ${types.join(', ')}`);
  return findings;
}

const rebase = (href, base) => {
  const url = new URL(href);
  return base ? base + url.pathname + url.search : url.href;
};

/** Decodes a page the way a browser does: HTTP charset, then the one declared in the HTML, then UTF-8. */
function decode(bytes, contentType = '') {
  const declared = /charset=["']?([\w-]+)/i;
  const charset = declared.exec(contentType)?.[1] ?? declared.exec(Buffer.from(bytes.slice(0, 2048)).toString('latin1'))?.[1];
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

/** The page as { url, status, html }, with the final URL after redirects. */
async function load(input, options) {
  if (!/^https?:/i.test(input)) return { url: input, html: decode(await readFile(input)) };
  const response = await fetch(input, { signal: AbortSignal.timeout(options.timeout) });
  const { status, url } = response;
  const type = response.headers.get('content-type') ?? '';
  let problem = null;
  if (status === 200 && !/html/i.test(type)) problem = `not HTML: ${type}`;
  // An error page is worth reading only when it is the page under review.
  if (status !== 200 && options.mode !== 'show') problem = `status ${status}`;
  if (problem) {
    await response.body?.cancel();
    throw new Error(problem);
  }
  return { url, status, html: decode(new Uint8Array(await response.arrayBuffer()), type) };
}

/** Runs `task` over `items`, a few at a time, and keeps their order. */
async function pool(items, concurrency, task) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]).catch((error) => ({ error: error.name === 'TimeoutError' ? 'timeout' : error.cause?.code ?? error.message }));
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

/**
 * Rows of a URL list or, with `isMap`, of a redirect map, whose statuses have to make sense: a wrong one
 * would skip the page. A first line without a dot or a slash in its first cell is the header.
 */
async function readRows(file, { isMap } = {}) {
  const rows = [];
  (await readFile(file, 'utf8')).split(/\r?\n/).forEach((line, index) => {
    if (!line.trim() || line.trimStart().startsWith('#')) return;
    const [old, status = '', target = ''] = line.split(',').map((cell) => cell.trim());
    const reject = (problem) => usage(`${file}, line ${index + 1}: ${problem}: ${line}`);
    if (!URL.canParse(old) || (target && !URL.canParse(target))) {
      if (index > 0 || /[./]/.test(old)) reject('not an absolute URL');
      return;
    }
    const row = { old: new URL(old).href, status: Number(status), target };
    if (isMap) {
      if (!MAP_STATUS.includes(row.status)) reject(`status is not one of ${MAP_STATUS.join(', ')}`);
      if (row.status >= 300 && row.status < 400 && !target) reject('a redirect needs a target');
    }
    rows.push(row);
  });
  return rows;
}

async function show(options) {
  const { parse } = await loadParse5();
  const pages = await pool(options.inputs, options.concurrency, async (input) => {
    const { html, ...page } = await load(input, options);
    const { text: _, ...facts } = pageFacts(html, parse);
    return { ...page, ...facts };
  });
  console.log(JSON.stringify(pages.map((page, i) => ({ input: options.inputs[i], ...page })), null, 2));
  return pages.some((page) => page.error) ? 2 : 0;
}

/** Saves the HTML, not the facts: both sides of a later comparison then go through the same rules. */
async function snapshot(options) {
  const urls = [...new Set((await readRows(options.inputs[0])).map((row) => row.old))];
  if (!urls.length) usage(`${options.inputs[0]} has no URLs`);
  await access(dirname(options.out)); // before the requests, not after them
  const results = await pool(urls, options.concurrency, (url) => load(rebase(url, options.base), options));
  const pages = {};
  let failed = 0;
  results.forEach((page, i) => {
    if (!page.error) pages[urls[i]] = page;
    else {
      failed++;
      console.error(`${urls[i]}\tnot saved\t${page.error}`);
    }
  });
  await writeFile(options.out, JSON.stringify({ takenAt: new Date().toISOString(), pages }));
  console.log(`[page-facts] ${urls.length - failed} page(s) saved to ${options.out}, ${failed} failed`);
  return failed ? 2 : 0;
}

async function compare(options) {
  const { parse } = await loadParse5();
  const { pages = {} } = JSON.parse(await readFile(options.inputs[0], 'utf8'));
  const map = new Map((options.map ? await readRows(options.map, { isMap: true }) : []).map((row) => [row.old, row]));
  const oldByUrl = new Map(); // many old pages may lead to one new page: fetch it once
  let removed = 0;
  for (const old of Object.keys(pages)) {
    const row = map.get(old);
    if (row?.status >= 400) {
      removed++;
      continue;
    }
    const url = rebase(row?.target || old, options.base);
    oldByUrl.set(url, [...(oldByUrl.get(url) ?? []), old]);
  }
  if (!oldByUrl.size) usage(`nothing to compare in ${options.inputs[0]}`);

  let unrecognised = 0;
  const results = await pool([...oldByUrl], options.concurrency, async ([url, olds]) => {
    const page = await load(url, options).catch((error) => ({ error }));
    if (page.error) throw page.error;
    const after = pageFacts(page.html, parse);
    return olds.map((old) => {
      const before = pageFacts(pages[old].html, parse);
      if (!Object.keys(before.trustLinks).some((kind) => kind in TRUST_LINKS)) unrecognised++;
      const findings = compareFacts(before, after);
      if (page.url !== url && page.url !== rebase(pages[old].url, options.base)) findings.unshift(['redirected', `to ${page.url}`]);
      return findings;
    });
  });

  let compared = 0;
  let changed = 0;
  let total = 0;
  [...oldByUrl].forEach(([url, olds], i) => {
    olds.forEach((old, j) => {
      const findings = results[i].error ? [['unreadable', results[i].error]] : results[i][j];
      compared++;
      if (findings.length) changed++;
      total += findings.length;
      const name = olds.length > 1 ? `${url} (was ${old})` : url;
      for (const [rule, value] of findings) console.log(`${name}\t${rule}\t${value}`);
    });
  });
  if (unrecognised) console.log(`[page-facts] ${unrecognised} old page(s) had no recognised about, contact or policy link (English and Polish only): check those by hand`);
  console.log(`[page-facts] ${compared} page(s) compared, ${removed} removed on purpose, ${changed} with findings, ${total} finding(s)`);
  return total ? 1 : 0;
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const options = parseArgs(process.argv.slice(2));
  try {
    process.exitCode = await { show, snapshot, compare }[options.mode](options);
  } catch (error) {
    usage(error.message);
  }
}
