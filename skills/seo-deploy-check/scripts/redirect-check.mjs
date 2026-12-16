#!/usr/bin/env node
// Checks every URL of a redirect map against what the map says it must return.
// Usage: node redirect-check.mjs <map.csv> [--base <origin>] [--concurrency <n>] [--timeout <ms>]
//
// map.csv, one row per URL, an optional header row:
//   old,status,target
//   https://example.com/old-post/,301,https://example.com/blog/new-post/
//   https://example.com/blog/new-post/,200,
//   https://example.com/removed/,410,
//   http://example.com/,301,https://example.com/
//
// - 200 rows must answer 200 and carry no `noindex` in X-Robots-Tag.
// - 301/302/307/308 rows must answer exactly that code, with a Location that resolves to `target`,
//   and the target itself must answer 200: a target that redirects again is a chain.
// - 404/410 rows must answer exactly that code.
// - `--base https://staging.example.com` replaces every origin in the map, so the same map
//   runs on staging before the switch and on production after it. Host rows (http://, www)
//   only make sense on production; keep them in a separate map.
// - Paths are compared in their encoded form (`%C4%99`), the way servers and CDNs match them.
//
// Exit 0 = every row matches, 1 = mismatches (one line each), 2 = wrong call or an empty map:
// a check that examined nothing is broken, not green.

import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const REDIRECT = new Set([301, 302, 303, 307, 308]);
const EXPECTABLE = new Set([200, 301, 302, 307, 308, 404, 410]);

function usage(message) {
  console.error(`[redirect-check] ${message}`);
  console.error('usage: node redirect-check.mjs <map.csv> [--base <origin>] [--concurrency <n>] [--timeout <ms>]');
  process.exit(2);
}

function parseArgs(argv) {
  const options = { file: null, base: null, concurrency: 8, timeout: 15000 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base') options.base = argv[++i];
    else if (arg === '--concurrency') options.concurrency = Number(argv[++i]);
    else if (arg === '--timeout') options.timeout = Number(argv[++i]);
    else if (arg.startsWith('--')) usage(`unknown option ${arg}`);
    else if (!options.file) options.file = arg;
    else usage(`unexpected argument ${arg}`);
  }
  if (!options.file) usage('no map file given');
  if (options.base) {
    try {
      options.base = new URL(options.base).origin;
    } catch {
      usage(`--base is not a URL: ${options.base}`);
    }
  }
  if (!(options.concurrency >= 1 && options.concurrency <= 32)) usage('--concurrency must be 1–32');
  // A timer holds 31 bits: a longer one would fire at once.
  if (!(Number.isInteger(options.timeout) && options.timeout >= 1000 && options.timeout < 2 ** 31)) usage('--timeout must be a whole number of ms, 1000 or more');
  return options;
}

/** Rows of the map; a line whose status column is not a number is the header and is skipped. */
export function parseMap(text) {
  const rows = [];
  const errors = [];
  text.replace(/\r\n/g, '\n').split('\n').forEach((line, index) => {
    if (!line.trim() || line.trimStart().startsWith('#')) return;
    const [old = '', status = '', target = ''] = line.split(',').map((cell) => cell.trim());
    if (!/^\d+$/.test(status)) {
      if (rows.length === 0 && errors.length === 0 && index === 0) return; // header
      errors.push(`line ${index + 1}: status "${status}" is not a number`);
      return;
    }
    const code = Number(status);
    if (!EXPECTABLE.has(code)) errors.push(`line ${index + 1}: status ${code} is not one of ${[...EXPECTABLE].join(', ')}`);
    else if (REDIRECT.has(code) && !target) errors.push(`line ${index + 1}: a ${code} row needs a target`);
    else {
      try {
        rows.push({ line: index + 1, old: new URL(old).href, status: code, target: target ? new URL(target).href : null });
      } catch {
        errors.push(`line ${index + 1}: not an absolute URL: ${!URL.canParse(old) ? old : target}`);
      }
    }
  });
  return { rows, errors };
}

function rebase(href, base) {
  if (!base) return href;
  const url = new URL(href);
  return base + url.pathname + url.search + url.hash;
}

async function request(url, timeout) {
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(timeout) });
  await response.body?.cancel();
  const location = response.headers.get('location');
  return {
    status: response.status,
    location: location ? new URL(location, url).href : null,
    robots: response.headers.get('x-robots-tag') ?? '',
  };
}

async function checkRow(row, options, targets) {
  const url = rebase(row.old, options.base);
  const expectedTarget = row.target ? rebase(row.target, options.base) : null;
  let got;
  try {
    got = await request(url, options.timeout);
  } catch (error) {
    return `${url}\texpected ${row.status}\tgot ${error.name === 'TimeoutError' ? 'a timeout' : error.message}`;
  }
  if (got.status !== row.status) {
    const where = got.location ? ` to ${got.location}` : '';
    return `${url}\texpected ${row.status}${expectedTarget ? ` to ${expectedTarget}` : ''}\tgot ${got.status}${where}`;
  }
  if (row.status === 200 && /noindex/i.test(got.robots)) {
    return `${url}\texpected 200, indexable\tgot X-Robots-Tag: ${got.robots}`;
  }
  if (!REDIRECT.has(row.status)) return null;
  if (got.location !== expectedTarget) {
    return `${url}\texpected ${row.status} to ${expectedTarget}\tgot ${row.status} to ${got.location ?? '(no Location)'}`;
  }
  if (!targets.has(expectedTarget)) targets.set(expectedTarget, request(expectedTarget, options.timeout).catch((error) => ({ error })));
  const final = await targets.get(expectedTarget);
  if (final.error) return `${url}\ttarget ${expectedTarget} should answer 200\tgot ${final.error.message}`;
  if (REDIRECT.has(final.status)) return `${url}\ttarget ${expectedTarget} should answer 200\tgot ${final.status} to ${final.location} (a chain)`;
  if (final.status !== 200) return `${url}\ttarget ${expectedTarget} should answer 200\tgot ${final.status}`;
  return null;
}

export async function checkMap(rows, options) {
  const targets = new Map();
  const mismatches = [];
  let next = 0;
  async function worker() {
    while (next < rows.length) {
      const row = rows[next++];
      const result = await checkRow(row, options, targets);
      if (result) mismatches.push({ line: row.line, text: result });
    }
  }
  await Promise.all(Array.from({ length: Math.min(options.concurrency, rows.length) }, worker));
  return mismatches.sort((a, b) => a.line - b.line).map((m) => m.text);
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const options = parseArgs(process.argv.slice(2));
  let text;
  try {
    text = readFileSync(options.file, 'utf8');
  } catch (error) {
    usage(`cannot read ${options.file}: ${error.message}`);
  }
  const { rows, errors } = parseMap(text);
  if (errors.length) usage(`the map has ${errors.length} bad row(s):\n  ${errors.join('\n  ')}`);
  if (rows.length === 0) usage(`${options.file} has no rows; an empty inventory is a failure, not a pass`);
  const mismatches = await checkMap(rows, options);
  for (const line of mismatches) console.log(line);
  const where = options.base ? ` against ${options.base}` : '';
  console.log(`[redirect-check] ${rows.length} URL(s) checked${where}, ${mismatches.length} mismatch(es)`);
  process.exit(mismatches.length ? 1 : 0);
}
