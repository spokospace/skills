#!/usr/bin/env node
// Checks a plan-spec pair (spec + research) for the mistakes a model makes mechanically.
// Usage: node check-spec.mjs <spec.md> | --research <research.md> | --vocabulary
// Exit 0 = clean (prints the summary for the result block), 1 = errors, 2 = wrong call.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

// The only place that names the headings and phase fields: English first, then Polish.
// Ids (D1, AC1) and decision statuses are the same in every language.
const SECTIONS = {
  summary: ['summary', 'podsumowanie'],
  problem: ['problem'],
  solution: ['solution', 'rozwiązanie'],
  scope: ['scope', 'zakres'],
  decisions: ['decisions', 'decyzje'],
  testing: ['testing', 'testy'],
  criteria: ['acceptance criteria', 'kryteria akceptacji'],
  phases: ['phases', 'fazy'],
  risks: ['risks', 'ryzyko'],
  ships: ['how this ships', 'jak to trafia na serwer'],
};
const FIELDS = {
  visible: ['user-visible', 'widoczne dla użytkownika'],
  depends: ['depends on', 'zależy od'],
  covers: ['covers', 'pokrywa'],
  done: ['done when', 'gotowe, gdy'],
};
const YES = ['yes', 'tak'];
const NO = ['no', 'nie'];

if (process.argv[2] === '--vocabulary') {
  console.log(JSON.stringify({ sections: SECTIONS, phaseFields: FIELDS, yes: YES, no: NO }, null, 2));
  process.exit(0);
}

const errors = [];
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
// Headings and field names are compared whole, without decoration: "## 📝 Scope" and "**Covers**" both match.
const norm = (text) => text.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
const isOneOf = (text, aliases) => aliases.includes(norm(text));

/** Splits markdown on headings of one level, ignoring fenced code blocks. */
function split(markdown, level) {
  const marker = '#'.repeat(level) + ' ';
  const parts = [];
  let fenced = false;
  for (const line of markdown.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (!fenced && line.startsWith(marker)) parts.push({ title: line.slice(marker.length).trim(), body: '' });
    else if (parts.length) parts[parts.length - 1].body += line + '\n';
  }
  return parts;
}

/** The value of a "- Name: value" line, or null when the body has no such line. */
function field(body, aliases) {
  for (const line of body.split('\n')) {
    const match = line.match(/^\s*[-*]\s*([^:]+):(.*)$/);
    if (match && isOneOf(match[1], aliases)) return match[2].replace(/^[\s*]+/, '').trim();
  }
  return null;
}

/**
 * Code references in backticks: `path/file.ext:12`, `Makefile:3-9`. Something counts as a reference when the
 * file exists or the text looks like a path (a slash or an extension), so `localhost:8080` is left alone.
 */
function codeReferences(text) {
  const references = [];
  for (const [raw, path, from, to] of text.matchAll(/`([^`\s:]+):(\d+)(?:-(\d+))?`/g)) {
    const isFile = existsSync(path) && statSync(path).isFile();
    if (isFile || /\/|\.[a-z][a-z0-9]*$/i.test(path)) references.push({ raw, path, isFile, from: Number(from), to: Number(to ?? from) });
  }
  return references;
}

/** The research names its commit and every code reference in it resolves. Returns the references. */
function checkResearch(path) {
  const research = read(path);
  const header = research.split('\n').slice(0, 8).join('\n');
  if (!/Commit:\s*`?[0-9a-f]{7,40}\b/.test(header)) errors.push('research header has no "Commit: <sha>"');
  const references = codeReferences(research);
  const lineCounts = new Map();
  for (const { path: file, isFile, from, to } of references) {
    if (!isFile) {
      errors.push(`research: ${file}:${from} points at a file that does not exist`);
      continue;
    }
    if (!lineCounts.has(file)) lineCounts.set(file, read(file).replace(/\n$/, '').split('\n').length);
    if (from < 1 || to < from || to > lineCounts.get(file)) {
      errors.push(`research: ${file}:${from}${to === from ? '' : '-' + to} is outside the file (${lineCounts.get(file)} lines)`);
    }
  }
  if (!references.length) errors.push('research has no code references (`path/file.ext:line`)');
  return references;
}

/** Prints the problems and exits with 1 when there are any. */
function report(target) {
  const problems = [...new Set(errors)];
  if (!problems.length) return;
  console.error(`${problems.length} problem(s) in ${target}:`);
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}

const researchOnly = process.argv[2] === '--research';
const specArgument = process.argv[researchOnly ? 3 : 2];
if (!specArgument || !existsSync(specArgument)) {
  console.error('Usage: node check-spec.mjs <path to the spec> | --research <path to the research> | --vocabulary');
  process.exit(2);
}
// Paths in the spec and the research are relative to the repository root, wherever the script was called from.
const specPath = resolve(specArgument);
try {
  process.chdir(execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: dirname(specPath), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
} catch {
  // Not a git checkout: the current directory has to be the root.
}
if (researchOnly) {
  const found = checkResearch(specPath);
  report(specArgument);
  console.log(`Checked: ${found.length} code references point at existing lines`);
  process.exit(0);
}
const spec = read(specPath);

if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(basename(specPath))) {
  errors.push(`spec file name "${basename(specPath)}" is not <YYYY-MM-DD>-<kebab-case-slug>.md`);
}

// Sections
const sections = split(spec, 2);
const section = (key) => sections.find((part) => isOneOf(part.title, SECTIONS[key]));
for (const [key, aliases] of Object.entries(SECTIONS)) {
  if (!section(key)) errors.push(`spec has no section with the heading "${aliases.join('" or "')}"`);
}

// The spec is read by the owner: line references belong in the research.
for (const reference of codeReferences(spec)) {
  errors.push(`spec contains the line reference ${reference.raw}; move it to the research file`);
}

// Decisions: | D1 | decision | status | why |
const count = { decided: 0, assumed: 0, owner: 0 };
const decisionRows = [...(section('decisions')?.body ?? '').matchAll(/^\|\s*\**(D\d+)\**\s*\|(.*)\|\s*$/gm)];
if (section('decisions') && !decisionRows.length) errors.push('Decisions has no table rows with ids D1, D2…');
for (const [, id, rest] of decisionRows) {
  const cells = rest.split('|').map((cell) => cell.replace(/[`*]/g, '').trim());
  const [, status = '', why = ''] = cells;
  if (cells.length !== 3) errors.push(`decision ${id} has ${cells.length + 1} columns instead of 4; a "|" inside a cell splits it`);
  else if (!Object.hasOwn(count, status.toLowerCase())) errors.push(`decision ${id} has "${status}" in the third column; use one of: ${Object.keys(count).join(', ')}`);
  else count[status.toLowerCase()] += 1;
  if (!why) errors.push(`decision ${id} has an empty fourth column (why)`);
  if (status.toLowerCase() === 'owner' && !/phase|faz/i.test(why)) errors.push(`decision ${id} waits for the owner but does not name the phases it blocks`);
}

// Acceptance criteria and phases
const criteria = [...(section('criteria')?.body ?? '').matchAll(/^\s*[-*]\s*(?:\[[ xX]\]\s*)?\**(AC\d+)\b/gm)].map((m) => m[1]);
if (section('criteria') && !criteria.length) errors.push('Acceptance criteria has no list items with ids AC1, AC2…');

const phases = split(section('phases')?.body ?? '', 3);
if (section('phases') && !phases.length) errors.push('Phases has no "### Phase 1: …" heading');
const covered = new Set();
let visible = 0;
phases.forEach((phase, index) => {
  const name = `phase ${index + 1} ("${phase.title}")`;
  const value = {};
  for (const [key, aliases] of Object.entries(FIELDS)) {
    value[key] = field(phase.body, aliases);
    if (value[key] === null) errors.push(`${name} has no "- ${aliases[0]}: …" line`);
    value[key] ??= '';
  }
  const shown = value.visible.toLowerCase().replace(/[`*.]/g, '');
  if (YES.includes(shown)) visible += 1;
  else if (shown && !NO.includes(shown)) errors.push(`${name}: "${FIELDS.visible[0]}" must be yes or no, found "${shown}"`);
  for (const [, number] of value.depends.matchAll(/(?:phase|faza)\s*(\d+)/gi)) {
    if (Number(number) < 1 || Number(number) > phases.length || Number(number) === index + 1) {
      errors.push(`${name} depends on phase ${number}, which is not another phase of this spec`);
    }
  }
  for (const [id] of value.covers.matchAll(/AC\d+/g)) {
    if (criteria.includes(id)) covered.add(id);
    else errors.push(`${name} covers ${id}, which is not in Acceptance criteria`);
  }
});
for (const id of criteria) {
  if (phases.length && !covered.has(id)) errors.push(`${id} is not covered by any phase`);
}

// Sequence diagrams come in pairs: today and after.
const diagrams = [...spec.matchAll(/```mermaid\s*\n\s*sequenceDiagram/g)].length;
if (diagrams % 2) errors.push(`${diagrams} sequence diagram(s) found; they come in pairs, "Today" and "After"`);

// Header lines (always in English): the earlier specs and the research they name exist.
for (const [, label, target] of spec.matchAll(/^(Extends|Supersedes):\s*`?([^\s`]+)/gm)) {
  if (!existsSync(target)) errors.push(`${label}: ${target} does not exist`);
}
const researchPath = spec.match(/^Research:\s*`?([^\s`]+)`?\s*$/m)?.[1];
let references = [];
if (!researchPath) errors.push('spec header has no "Research: <path>" line');
else if (!existsSync(researchPath)) errors.push(`research file ${researchPath} does not exist`);
else references = checkResearch(researchPath);

report(specArgument);
console.log(`Decisions: ${count.decided} decided, ${count.assumed} assumed, ${count.owner} owner`);
console.log(`Phases: ${phases.length} (${visible} user-visible)`);
console.log(`Checked: ${criteria.length} acceptance criteria covered, ${diagrams} sequence diagrams, ${references.length} code references point at existing lines`);
const length = spec.replace(/\n$/, '').split('\n').length;
if (length > 250) console.log(`Note: the spec has ${length} lines. The owner approves from Summary, Decisions and Phases; cut what stays as it is today.`);
