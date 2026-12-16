#!/usr/bin/env node
// Checks the built HTML for the indexing contract: stray `noindex`, one absolute canonical on the
// production origin, JSON-LD that parses, and exceptions that state what they expect.
// Usage: node check-seo.mjs --origin <https://example.com> [--dist dist] [--exceptions seo-exceptions.json]
//
// Run it from the project root after the build ("postbuild": "node <path>/check-seo.mjs --origin …").
// It reads HTML with parse5, the parser browsers follow, never regex: install it in the project
// (`npm i -D parse5`, `pnpm add -D parse5`); the script finds it there even when it runs from the
// skill's directory.
//
// seo-exceptions.json names pages that are meant to differ, each with a reason and a review date:
//   {
//     "404.html": { "reason": "Not found page.", "reviewBy": "2027-06-01",
//                   "expectNoindex": true, "allowMissingCanonical": true },
//     "thank-you/index.html": { "reason": "Form confirmation.", "reviewBy": "2027-06-01",
//                   "expectNoindex": true, "allowMissingCanonical": true }
//   }
// An exception states an expectation, it does not skip the page: a listed page without `noindex`
// fails, a listed file that no longer exists fails, and so does an expired `reviewBy`.
// `allowCrossOriginCanonical` lets a canonical point to another origin on purpose.
// A key with `*` is one written rule for a group of pages (`*` within a folder, `**` across
// folders), e.g. "tag/**" for tag listings kept out of the index; a rule that matches no file
// is stale too. An exact path wins over a rule.
// Redirect stubs (an HTML file whose head is a `<meta http-equiv="refresh">`, as static site
// generators write for redirects) are counted and skipped: the host's redirect is what crawlers see.
//
// What it cannot see: response headers (X-Robots-Tag), status codes, robots.txt, redirects and
// whether a same-origin canonical names the right page. Those belong to the post-deploy smoke
// test (redirect-check.mjs) and Search Console.
//
// Exit 0 = clean, 1 = errors (file, rule and value on each line), 2 = wrong call or nothing checked.

import { existsSync, realpathSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const EXCEPTION_KEYS = new Set(['reason', 'reviewBy', 'expectNoindex', 'allowMissingCanonical', 'allowCrossOriginCanonical']);

function usage(message) {
  console.error(`[check-seo] ${message}`);
  console.error('usage: node check-seo.mjs --origin <https://example.com> [--dist dist] [--exceptions seo-exceptions.json]');
  process.exit(2);
}

function parseArgs(argv) {
  const options = { dist: 'dist', origin: null, exceptions: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dist') options.dist = argv[++i];
    else if (arg === '--origin') options.origin = argv[++i];
    else if (arg === '--exceptions') options.exceptions = argv[++i];
    else usage(`unknown argument ${arg}`);
  }
  if (!options.origin) usage('--origin is required: the production origin every canonical must stay on');
  try {
    options.origin = new URL(options.origin).origin;
  } catch {
    usage(`--origin is not a URL: ${options.origin}`);
  }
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
    usage('parse5 is not installed in this project: run `npm i -D parse5` (or pnpm/yarn), then run the check from the project root');
  }
}

async function loadExceptions(file) {
  if (!file) return new Map();
  let data;
  try {
    data = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    usage(`cannot read ${file}: ${error.message}`);
  }
  const problems = [];
  for (const [path, exception] of Object.entries(data)) {
    for (const key of Object.keys(exception)) if (!EXCEPTION_KEYS.has(key)) problems.push(`${path}: unknown key "${key}"`);
    if (!exception.reason) problems.push(`${path}: an exception needs a reason`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exception.reviewBy ?? '')) problems.push(`${path}: reviewBy must be a YYYY-MM-DD date`);
  }
  if (problems.length) usage(`${file} has ${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  return new Map(Object.entries(data));
}

function compileRule(pattern) {
  const source = pattern
    .split(/(\*\*|\*)/)
    .map((part) => (part === '**' ? '.*' : part === '*' ? '[^/]*' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')))
    .join('');
  return new RegExp(`^${source}$`);
}

/** The exception for a path: the exact entry first, then the first rule whose pattern matches. */
function findException(exceptions, rules, path) {
  if (exceptions.has(path) && !path.includes('*')) return [path, exceptions.get(path)];
  const rule = rules.find(({ regex }) => regex.test(path));
  return rule ? [rule.key, exceptions.get(rule.key)] : [null, null];
}

async function* htmlFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(file);
    else if (entry.isFile() && entry.name.endsWith('.html')) yield file;
  }
}

function walk(node, visit) {
  visit(node);
  for (const child of node.childNodes ?? []) walk(child, visit);
  if (node.content) walk(node.content, visit); // <template>
}

const attr = (node, name) => node.attrs?.find((attribute) => attribute.name === name)?.value;
const textContent = (node) =>
  (node.childNodes ?? []).map((child) => (typeof child.value === 'string' ? child.value : textContent(child))).join('');

export async function checkDist({ dist, origin, exceptions, parse }) {
  const errors = [];
  const seen = new Set();
  const today = new Date().toISOString().slice(0, 10);
  const rules = [...exceptions.keys()].filter((key) => key.includes('*')).map((key) => ({ key, regex: compileRule(key) }));
  let pages = 0;
  let jsonLd = 0;
  let stubs = 0;

  for await (const file of htmlFiles(dist)) {
    const path = relative(dist, file).split(sep).join('/');
    const elements = [];
    walk(parse(await readFile(file, 'utf8')), (node) => node.tagName && elements.push(node));
    const refresh = elements.some((node) => node.tagName === 'meta' && (attr(node, 'http-equiv') ?? '').toLowerCase() === 'refresh');
    if (refresh && !elements.some((node) => node.tagName === 'link' && /canonical/i.test(attr(node, 'rel') ?? ''))) {
      stubs++;
      continue;
    }
    pages++;

    const [key, exception] = findException(exceptions, rules, path);
    if (exception) {
      if (!seen.has(key) && exception.reviewBy <= today) errors.push(`${key}: exception expired on ${exception.reviewBy}, review it: ${exception.reason}`);
      seen.add(key);
    }

    const robots = elements.filter((node) => {
      if (node.tagName !== 'meta') return false;
      const name = (attr(node, 'name') ?? '').toLowerCase();
      return name === 'robots' || name.startsWith('googlebot');
    });
    const noindex = robots.some((meta) =>
      (attr(meta, 'content') ?? '').toLowerCase().split(/[,\s]+/).some((d) => d === 'noindex' || d === 'none'),
    );
    if (exception?.expectNoindex && !noindex) errors.push(`${path}: expected meta noindex (${exception.reason})`);
    else if (!exception?.expectNoindex && noindex) errors.push(`${path}: noindex on an indexable page`);

    const canonicals = elements.filter(
      (node) => node.tagName === 'link' && (attr(node, 'rel') ?? '').toLowerCase().split(/\s+/).includes('canonical'),
    );
    if (canonicals.length === 0 && exception?.allowMissingCanonical) {
      // Listed as a page without a canonical on purpose.
    } else if (canonicals.length !== 1) {
      errors.push(`${path}: expected one canonical, found ${canonicals.length}`);
    } else {
      const href = attr(canonicals[0], 'href') ?? '';
      let url = null;
      try {
        url = new URL(href);
      } catch {
        // Relative or malformed: reported below.
      }
      if (!url || !['http:', 'https:'].includes(url.protocol)) errors.push(`${path}: canonical must be an absolute http(s) URL, got "${href}"`);
      else if (url.origin !== origin && !exception?.allowCrossOriginCanonical) errors.push(`${path}: canonical leaves the production origin: ${href}`);
    }

    for (const script of elements) {
      if (script.tagName !== 'script' || (attr(script, 'type') ?? '').trim().toLowerCase() !== 'application/ld+json') continue;
      jsonLd++;
      try {
        JSON.parse(textContent(script));
      } catch (error) {
        errors.push(`${path}: JSON-LD does not parse (${error.message})`);
      }
    }
  }

  for (const [path, exception] of exceptions) {
    if (seen.has(path)) continue;
    errors.push(path.includes('*')
      ? `${path}: stale rule, it matches no file; remove it (${exception.reason})`
      : `${path}: stale exception, the file is gone; remove it (${exception.reason})`);
  }
  return { errors, pages, jsonLd, stubs };
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const options = parseArgs(process.argv.slice(2));
  const { parse } = await loadParse5();
  const exceptions = await loadExceptions(options.exceptions);
  let result;
  try {
    result = await checkDist({ ...options, exceptions, parse });
  } catch (error) {
    usage(`cannot read ${options.dist}: ${error.message}`);
  }
  if (result.pages === 0) usage(`no HTML files in ${options.dist}; a check that examined nothing is broken, not green`);
  for (const line of result.errors) console.error(line);
  console.log(`[check-seo] ${result.pages} page(s), ${result.stubs} redirect stub(s) skipped, ${result.jsonLd} JSON-LD block(s), ${exceptions.size} exception(s), ${result.errors.length} error(s)`);
  process.exit(result.errors.length ? 1 : 0);
}
