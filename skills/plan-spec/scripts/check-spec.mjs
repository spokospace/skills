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
const notes = [];
const unix = (text) => text.replace(/\r\n/g, '\n');
const read = (path) => unix(readFileSync(path, 'utf8'));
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

const isFile = (path) => existsSync(path) && statSync(path).isFile();
// A slash, an extension, or a capitalised name that has neither (Makefile, LICENSE); host names are lower case.
const LOOKS_LIKE_A_PATH = /\/|\.[a-zA-Z][a-zA-Z0-9]*$|^[A-Z][A-Za-z]+$/;

/** The numbers after the word: "Phase 2", "Phases 1, 2 and 3", "fazy 2 i 3", "Phases 1 to 3" (both ends). */
function phaseNumbers(text) {
  const lists = text.matchAll(/(?:phases?|faz\p{L}*)\s*(\d+(?:(?:\s*[,&/–-]\s*|\s+(?:and|to|i|oraz|do)\s+)\d+)*)/giu);
  return [...lists].flatMap(([, list]) => list.match(/\d+/g).map(Number));
}

/**
 * Code references in backticks: `path/file.ext:12`, `Makefile:3-9`. Something counts as a reference when the
 * text looks like a path or the file exists, so `localhost:8080` is left alone and a deleted `Makefile` is not.
 */
function codeReferences(text) {
  const references = [];
  for (const [raw, path, from, to] of text.matchAll(/`([^`\s:]+):(\d+)(?:-(\d+))?`/g)) {
    if (LOOKS_LIKE_A_PATH.test(path) || isFile(path)) references.push({ raw, path, from: Number(from), to: Number(to ?? from) });
  }
  return references;
}

/**
 * Returns a function that gives a file's text as it was at the research's commit, or null when there was no such
 * file. Line numbers in the research are true for that commit, so a later checkout must not fail on them. When git
 * does not have the commit (a shallow clone, a branch deleted after a squash merge) the files are read as they
 * are now, and the output says so.
 */
function fileReader(sha) {
  const git = (...command) => execFileSync('git', command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 2 ** 28 });
  try {
    git('cat-file', '-e', `${sha}^{commit}`);
  } catch {
    if (sha) notes.push(`git does not have commit ${sha}; the code references were checked against the files as they are now.`);
    return (file) => (isFile(file) ? read(file) : null);
  }
  return (file) => {
    try {
      return unix(git('cat-file', 'blob', `${sha}:${file}`));
    } catch {
      return null;
    }
  };
}

/** The research names its commit and every code reference in it resolves. Returns the references. */
function checkResearch(path) {
  const research = read(path);
  const header = research.split('\n').slice(0, 8).join('\n');
  const sha = header.match(/Commit:\s*`?([0-9a-f]{7,40})\b/)?.[1];
  if (!sha) errors.push('research header has no "Commit: <sha>"');
  const textOf = fileReader(sha);
  const references = codeReferences(research);
  const lineCounts = new Map();
  for (const { path: file, from, to } of references) {
    if (!lineCounts.has(file)) lineCounts.set(file, textOf(file)?.replace(/\n$/, '').split('\n').length);
    const lines = lineCounts.get(file);
    if (lines === undefined) errors.push(`research: ${file}:${from} points at a file that does not exist`);
    else if (from < 1 || to < from || to > lines) {
      errors.push(`research: ${file}:${from}${to === from ? '' : '-' + to} is outside the file (${lines} lines)`);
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

/** Prints the summary lines for the result block, then what the reader should know about the check itself. */
function finish(...summary) {
  for (const line of [...summary, ...notes.map((note) => `Note: ${note}`)]) console.log(line);
  process.exit(0);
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
  finish(`Checked: ${found.length} code references point at existing lines`);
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
    else if (!value[key]) errors.push(`${name}: "${aliases[0]}" is empty`);
    value[key] ??= '';
  }
  const shown = value.visible.toLowerCase().replace(/[`*.]/g, '');
  if (YES.includes(shown)) visible += 1;
  else if (shown && !NO.includes(shown)) errors.push(`${name}: "${FIELDS.visible[0]}" must be yes or no, found "${shown}"`);
  for (const number of phaseNumbers(value.depends)) {
    // Earlier phases only: that also rules out phases that wait for each other.
    if (number < 1 || number > index) {
      errors.push(`${name} depends on phase ${number}, which is not an earlier phase of this spec`);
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

// Decisions: | D1 | decision | status | why |. They come after the phases, which an owner decision names.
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
  if (status.toLowerCase() !== 'owner') continue;
  // A decision that waits for the owner says what it blocks: "blocks Phase 2", "blokuje fazy 2 i 3".
  if (!/phase|faz/i.test(why)) errors.push(`decision ${id} waits for the owner but does not name the phases it blocks`);
  for (const number of phaseNumbers(why)) {
    if (phases.length && (number < 1 || number > phases.length)) errors.push(`decision ${id} names phase ${number}, which this spec does not have`);
  }
}

// Sequence diagrams come in pairs: today and after.
const diagrams = [...spec.matchAll(/```mermaid\s*\n\s*sequenceDiagram/g)].length;
if (diagrams % 2) errors.push(`${diagrams} sequence diagram(s) found; they come in pairs, "Today" and "After"`);

// Header lines (always in English): the earlier specs, the accepted mockup and the research they name exist.
for (const [, label, target] of spec.matchAll(/^(Extends|Supersedes|Prototype):\s*`?([^\s`]+)/gm)) {
  if (!existsSync(target)) errors.push(`${label}: ${target} does not exist`);
}
const researchPath = spec.match(/^Research:\s*`?([^\s`]+)`?\s*$/m)?.[1];
let references = [];
if (!researchPath) errors.push('spec header has no "Research: <path>" line');
else if (!existsSync(researchPath)) errors.push(`research file ${researchPath} does not exist`);
else references = checkResearch(researchPath);

report(specArgument);
const length = spec.replace(/\n$/, '').split('\n').length;
if (length > 250) notes.push(`the spec has ${length} lines. The owner approves from Summary, Decisions and Phases; cut what stays as it is today.`);
finish(
  `Decisions: ${count.decided} decided, ${count.assumed} assumed, ${count.owner} owner`,
  `Phases: ${phases.length} (${visible} user-visible)`,
  `Checked: ${criteria.length} acceptance criteria covered, ${diagrams} sequence diagrams, ${references.length} code references point at existing lines`,
);
