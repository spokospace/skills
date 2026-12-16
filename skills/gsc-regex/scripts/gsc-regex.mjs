#!/usr/bin/env node
// Lint, test and link regex filters for Google Search Console (RE2). No dependencies, no network.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const MAX_LENGTH = 4096;
const MAX_REPEAT = 1000;
const PATTERNS_FILE = fileURLToPath(new URL('../references/patterns.md', import.meta.url));

/** Presets live in references/patterns.md: a "### name" heading followed by a ```text block. */
export function loadPresets(markdown = readFileSync(PATTERNS_FILE, 'utf8')) {
  const presets = new Map();
  let name = null;
  let inBlock = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (inBlock) {
      if (line.startsWith('```')) inBlock = false;
      else if (name) presets.set(name, line);
    } else if (line.startsWith('#')) {
      name = line.match(/^### (\S+)$/)?.[1] ?? null;
    } else if (line === '```text') {
      inBlock = true;
    }
  }
  return presets;
}

/** Compiles the way Search Console matches: partial, case-insensitive, with an optional leading (?i) or (?-i). */
export function compile(pattern) {
  const flag = pattern.match(/^\(\?(-?)i\)/);
  return new RegExp(flag ? pattern.slice(flag[0].length) : pattern, flag?.[1] ? '' : 'i');
}

/** Returns [{ level: 'error' | 'warning', message }]. An error means no rows or a failed request. */
export function lint(pattern) {
  const found = [];
  const add = (level, message) => found.push({ level, message });

  if (!pattern) add('error', 'The pattern is empty.');
  if ([...pattern].length > MAX_LENGTH) add('error', `Longer than ${MAX_LENGTH} characters. Split it into several filters.`);

  // Escaped backslashes are removed first, so "\\b" is not read as "\b".
  const doubled = /\\\\[a-zA-Z]/.test(pattern);
  const code = pattern.replace(/\\\\/g, '');
  if (doubled) add('error', 'Doubled backslash (\\\\b, \\\\s): the JSON or code form. In the report use a single one.');

  if (/\(\?(?:[=!>]|<[=!])/.test(code)) {
    add('error', 'Lookahead, lookbehind and atomic groups do not exist in RE2. To exclude, use "Doesn\'t match regex".');
  } else {
    try {
      compile(pattern);
    } catch (error) {
      add('error', `Does not compile: ${error.message}`);
    }
  }
  if (/\\[1-9]/.test(code)) add('error', 'Backreferences (\\1) do not exist in RE2.');
  if ([...code.matchAll(/\{(\d+)(?:,(\d*))?\}/g)].some((m) => Math.max(+m[1], +(m[2] || 0)) > MAX_REPEAT)) {
    add('error', `RE2 allows at most ${MAX_REPEAT} repetitions.`);
  }

  if (/\\w/.test(code)) {
    add('warning', '\\w covers only a-z, 0-9 and _. Accents, hyphens and apostrophes drop out; use \\S to count words.');
  }
  if (/\\b/.test(code) && /[^\x00-\x7F]/.test(code)) {
    add('warning', '\\b is ASCII-only and misfires next to accented letters. Use (^|\\s) before and (\\s|$) after the word.');
  }
  if (/(?:^|[(|])b\(.+\)b(?:$|[)|])/.test(code) || /\][*+]s[)*+{]/.test(code)) {
    add('warning', 'Looks like a lost backslash: "b(...)b" or "]*s" probably meant \\b or \\s.');
  }
  // Character classes are blanked, so "[ |]" and "[^/]" do not count as a space or a path.
  const outside = code.replace(/\\.|\[\^?\]?(?:\\.|[^\]\\])*\]/g, (token) => (token[0] === '[' ? '[]' : token));
  if (/ \||(?<!\\)\| /.test(outside)) {
    add('warning', 'Spaces around | are part of the pattern: "geo | aeo" needs a space after "geo" or before "aeo". Remove them.');
  }
  if (/\d\.\d/.test(outside)) {
    add('warning', 'An unescaped dot matches any character: 1.4 also finds 104. Write 1\\.4.');
  }
  if (/\^(?:\((?:\?:)?)*\\?\//.test(outside)) {
    add('warning', 'Page addresses start with https://, so a path right after ^ finds nothing. Drop ^ or write the full address.');
  }
  for (const [placeholder] of code.matchAll(/\[[a-z]{4,}\]/gi)) {
    add('warning', `${placeholder} matches any single one of these letters. If it is a placeholder, replace it.`);
  }
  if (/^[a-z0-9 |()]+$/i.test(code)) {
    const loose = code.split(/[|()]/).map((word) => word.trim()).filter((word) => word && word.length <= 4);
    if (loose.length) {
      add('warning', `Matching is partial: ${loose.join(', ')} will also match inside longer words. Anchor or add boundaries.`);
    }
  }
  return found;
}

function parseCsvLine(line) {
  const cells = [];
  for (const m of line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)) {
    cells.push(m[1] !== undefined ? m[1].replaceAll('""', '"') : m[2]);
  }
  return cells;
}

/** Reads Queries.csv exported from the report (query, clicks, impressions, ...) or one query per line. */
export function parseQueries(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  const header = parseCsvLine(lines[0] ?? '');
  // The export has five columns in every interface language: query, clicks, impressions, CTR, position.
  const isExport = header.length >= 3 && Number.isNaN(Number(header[1]));
  if (!isExport) return lines.map((query) => ({ query: query.trim(), clicks: 0, impressions: 0 }));
  return lines.slice(1).map((line) => {
    const [query, clicks, impressions] = parseCsvLine(line);
    return { query, clicks: Number(clicks) || 0, impressions: Number(impressions) || 0 };
  });
}

export function matchQueries(pattern, rows) {
  const regex = compile(pattern);
  return rows.filter((row) => regex.test(row.query));
}

export function reportUrl(pattern, property, { days = 90 } = {}) {
  const params = { resource_id: property, num_of_days: days, breakdown: 'query', query: `~${pattern}` };
  const search = Object.entries(params).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return `https://search.google.com/search-console/performance/search-analytics?${search}`;
}

const USAGE = `usage: gsc-regex.mjs <command> [pattern | --preset <name> | --file <path>] [options]
  list                                          names of the ready patterns
  show  --preset <name>                         print a pattern
  check <pattern>                               lint against RE2 and the known traps
  test  <pattern> --queries <file> [--compare <pattern>]
  url   <pattern> --property <sc-domain:example.com | https://example.com/> [--days 90]`;

function summary(rows) {
  const sum = (key) => rows.reduce((total, row) => total + row[key], 0);
  return `${rows.length} queries, ${sum('clicks')} clicks, ${sum('impressions')} impressions`;
}

function printRows(rows, limit = 20) {
  for (const row of rows.slice(0, limit)) console.log(`  ${row.query}`);
  if (rows.length > limit) console.log(`  ... and ${rows.length - limit} more`);
}

function main(argv) {
  const options = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    if (['--preset', '--file', '--queries', '--compare', '--property', '--days'].includes(argv[i])) {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${argv[i - 1]} needs a value`);
      options[argv[i - 1].slice(2)] = value;
    } else {
      positional.push(argv[i]);
    }
  }
  const [command, argument] = positional;

  if (command === 'list') {
    for (const [name, pattern] of loadPresets()) console.log(`${name.padEnd(20)} ${pattern}`);
    return 0;
  }
  if (!['show', 'check', 'test', 'url'].includes(command)) {
    console.error(USAGE);
    return 2;
  }

  const preset = options.preset ?? (command === 'show' ? argument : undefined);
  let pattern = argument;
  if (preset) {
    pattern = loadPresets().get(preset);
    if (pattern === undefined) throw new Error(`unknown preset "${preset}", see: list`);
  } else if (options.file) {
    pattern = readFileSync(options.file, 'utf8').replace(/^\uFEFF/, '').replace(/\r?\n$/, '');
  }
  if (!pattern) throw new Error('no pattern given');

  if (command === 'show') {
    console.log(pattern);
    return 0;
  }

  const problems = lint(pattern);
  for (const { level, message } of problems) console.error(`${level}: ${message}`);
  const failed = problems.some(({ level }) => level === 'error');
  if (command === 'check') {
    if (!problems.length) console.log('ok');
    return failed ? 1 : 0;
  }
  if (failed) return 1;

  if (command === 'url') {
    if (!options.property) throw new Error('url needs --property');
    console.log(reportUrl(pattern, options.property, { days: options.days }));
    return 0;
  }

  if (!options.queries) throw new Error('test needs --queries');
  const rows = parseQueries(readFileSync(options.queries, 'utf8'));
  const matched = matchQueries(pattern, rows);
  console.log(`matched: ${summary(matched)} (of ${rows.length})`);
  printRows(matched);
  if (options.compare) {
    const other = matchQueries(options.compare, rows);
    const onlyHere = matched.filter((row) => !other.includes(row));
    const onlyThere = other.filter((row) => !matched.includes(row));
    console.log(`only in this pattern: ${summary(onlyHere)}`);
    printRows(onlyHere);
    console.log(`only in --compare: ${summary(onlyThere)}`);
    printRows(onlyThere);
  }
  return 0;
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`error: ${error.message}`);
    process.exitCode = 2;
  }
}
