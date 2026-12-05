#!/usr/bin/env node
// Checks one revision of a mockup for the mistakes a model makes mechanically.
// Usage: node check-prototype.mjs <.ai/prototypes/<date>-<slug>/revision-NNN>
// Exit 0 = clean (prints the summary for the result block), 1 = errors, 2 = wrong call.
// It reads the HTML as text: a page that passes can still load something through script it does not know.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { PLACEHOLDER, header, nameProblems, read, readRevision, shotNames, withoutHeader } from './revision.mjs';

const REQUIRED = ['Spec', 'Decision', 'Date', 'Verification'];
const VERIFICATION = ['passed', 'incomplete', 'not-run'];
const REMOTE = /^\s*(https?:)?\/\//i;
const errors = [];
const dir = process.argv[2] && resolve(process.argv[2]);
if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) {
  console.error('Usage: node check-prototype.mjs <path to the revision folder>');
  process.exit(2);
}
const git = (...command) => execFileSync('git', command, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
// Paths in the README are relative to the repository root; outside a git checkout, to the current directory.
let root = process.cwd();
try {
  root = resolve(git('rev-parse', '--show-toplevel').trim());
} catch {}

const number = basename(dir).match(/^revision-(\d{3})$/)?.[1];
const later = number && number !== '001';
if (!number) errors.push(`the folder "${basename(dir)}" is not revision-<three digits>`);
if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*$/.test(basename(dirname(dir)))) {
  errors.push(`the folder above, "${basename(dirname(dir))}", is not <YYYY-MM-DD>-<kebab-case-slug>`);
}

// README.md: the header lines
const { readme, variants, states, extras } = readRevision(dir);
if (!readme) errors.push('README.md is missing: it says what the mockups compare and what in them is made up');
const value = Object.fromEntries([...REQUIRED, 'Previous', 'Chosen'].map((name) => [name, header(readme, name)]));
for (const name of REQUIRED) {
  if (readme && !value[name]) errors.push(`README.md has no "${name}: …" line`);
}
if (value.Spec && value.Spec !== 'none' && !existsSync(resolve(root, value.Spec))) errors.push(`Spec: ${value.Spec} does not exist`);
if (value.Date && !/^\d{4}-\d{2}-\d{2}$/.test(value.Date)) errors.push(`Date: "${value.Date}" is not YYYY-MM-DD`);
if (value.Verification && !VERIFICATION.includes(value.Verification)) errors.push(`Verification: "${value.Verification}" is not one of: ${VERIFICATION.join(', ')}`);
if (readme && !states.length) errors.push('README.md has no "States: typical, empty, …" line');
const expected = shotNames(variants, states, extras);
errors.push(...nameProblems(states, expected));
if (later && !value.Previous) errors.push('README.md has no "Previous: …" line; every revision after the first names the one it replaces');
const previous = value.Previous ? resolve(root, value.Previous) : null;
if (previous && !existsSync(previous)) errors.push(`Previous: ${value.Previous} does not exist`);
else if (previous === dir) errors.push('Previous: names this revision itself');
else if (previous && (dirname(previous) !== dirname(dir) || !/^revision-\d{3}$/.test(basename(previous)))) errors.push(`Previous: ${value.Previous} is not a revision-<three digits> folder next to this one`);
if (value.Chosen && !variants.includes(value.Chosen.split(/[\s(,]/)[0])) errors.push(`Chosen: "${value.Chosen}" does not start with one of: ${variants.join(', ')}`);
if (PLACEHOLDER.test(readme)) errors.push('README.md still has a {{placeholder}} from the template');

// Two or three variants answer a question; a later revision may keep only those still in play.
if (variants.length > 3 || variants.length < (later ? 1 : 2)) {
  errors.push(`${variants.length} variant file(s) (variant-a.html, variant-b.html…); ${later ? 'a revision has one to three' : 'the first revision compares two or three'}`);
}

// Pages: they open from disk, load nothing, and every link in them leads somewhere inside the revision. The
// README and the index may also show the revision this one replaces (before and after); a mockup page may not.
let links = 0;
const within = (folder, path) => path === folder || path.startsWith(folder + sep);
const local = (page, target) => {
  if (/^([a-z][a-z0-9+.-]*:|\/\/|[#?]|$)/i.test(target)) return; // another site or scheme, or this same page
  let path;
  try {
    path = resolve(dir, decodeURIComponent(target.split(/[?#]/)[0]));
  } catch {
    return errors.push(`${page} has a malformed link ${target}`);
  }
  const showsPrevious = previous && ['README.md', 'index.html'].includes(page) && within(previous, path);
  if (!within(dir, path) && !showsPrevious) errors.push(`${page} links to ${target}, outside this revision`);
  else if (!existsSync(path)) errors.push(`${page} links to ${target}, which does not exist`);
  else links += 1;
};
const hrefs = {};
const pages = ['index.html', ...variants, ...extras.map((extra) => extra.name)].map((name) => (name.endsWith('.html') ? name : `${name}.html`));
for (const page of pages) {
  hrefs[page] = [];
  if (!existsSync(join(dir, page))) {
    errors.push(`${page} is missing`);
    continue;
  }
  const text = read(join(dir, page));
  // Markup without comments and without the text of scripts, where "<" and "href=" are not tags and attributes.
  const uncommented = text.replace(/<!--[\s\S]*?-->/g, '');
  const markup = uncommented.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1');
  if (!/<html[^>]*\slang=/i.test(markup)) errors.push(`${page}: <html> has no lang attribute`);
  if (!/<meta[^>]*name=["']viewport/i.test(markup)) errors.push(`${page} has no viewport meta tag, so a phone shows it as a shrunken desktop page`);
  if (!/<title>[^<]*\S[^<]*<\/title>/i.test(markup)) errors.push(`${page} has no <title>`);
  if (!/<style\b/i.test(markup)) errors.push(`${page} has no styles; a mockup never shows the browser's default look`);
  if (PLACEHOLDER.test(uncommented)) errors.push(`${page} still has a {{placeholder}} from the template`); // in a script too
  for (const [, tag, attributes] of markup.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/gi)) {
    for (const [, name, double, single] of attributes.matchAll(/([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      const attribute = name.toLowerCase();
      if (!['src', 'srcset', 'data', 'poster', 'action', 'href', 'xlink:href'].includes(attribute)) continue;
      const whole = double ?? single;
      const navigates = attribute === 'href' && ['a', 'area'].includes(tag.toLowerCase()); // a link loads nothing by itself
      if (navigates) hrefs[page].push(whole);
      for (const target of attribute === 'srcset' ? whole.split(',').map((part) => part.trim().split(/\s+/)[0]) : [whole]) {
        if (!REMOTE.test(target)) local(page, target);
        else if (!navigates) errors.push(`${page} loads ${target}; a mockup works with the network off`);
      }
    }
  }
  for (const [, target] of text.matchAll(/(?:url\(\s*["']?|@import\s+["'])\s*((?:https?:)?\/\/[^"'\s)]+)/gi)) errors.push(`${page} loads ${target}; a mockup works with the network off`);
  if (/\b(fetch|sendBeacon|importScripts)\s*\(|\bnew\s+(XMLHttpRequest|WebSocket|EventSource)\b/.test(text)) errors.push(`${page} has script that talks to a server; a mockup changes only the page`);
  if (/file:\/\/|\b[A-Za-z]:\\{1,2}Users\\|\/(home|Users)\/[\w.-]+\//.test(text)) errors.push(`${page} contains a path from somebody's computer`);
}
for (const [, target] of readme.matchAll(/\]\(([^)\s]+)\)/g)) local('README.md', target);

const linksTo = (page, target) => hrefs[page].some((href) => href === target || href.startsWith(`${target}?`) || href.startsWith(`${target}#`));
for (const variant of variants) {
  const page = `${variant}.html`;
  if (!linksTo('index.html', page)) errors.push(`index.html has no link to ${page}`);
  if (!linksTo(page, 'index.html')) errors.push(`${page} has no link back to index.html`);
  for (const other of variants) {
    if (other !== variant && !linksTo(page, `${other}.html`)) errors.push(`${page} has no link to ${other}.html`);
  }
  for (const state of states) {
    if (!linksTo(page, `?state=${state}`)) errors.push(`${page} has no link to its state "${state}" (href="?state=${state}")`);
  }
}

for (const extra of extras) {
  if (!extra.states.length) errors.push(`${extra.name}.html has no state links (href="?state=…"); an extra screen has the mockup bar too`);
  else if (!linksTo('index.html', `${extra.name}.html`)) errors.push(`index.html has no link to ${extra.name}.html`);
}

// Screenshots: "passed" means somebody looked, and the pictures are there for whoever did not.
const shotsDir = join(dir, 'shots');
const shots = existsSync(shotsDir) ? readdirSync(shotsDir).filter((name) => name.endsWith('.png')) : [];
if (value.Verification === 'passed') {
  for (const name of expected) {
    if (!shots.includes(name)) errors.push(`Verification: passed, but shots/${name} is missing (scripts/shots.mjs takes it)`);
  }
}

// A revision is never edited once it has been shown: the owner's comments point at it. Compared with the branch
// point, so that an edit already committed on this branch counts too. A revision that is itself new on this
// branch is only "added" against the branch point, so the others are also compared with the commit before this
// revision appeared and with the commit that added it (HEAD until it is committed). The owner's pick is the one
// exception: a "Chosen:" line added to the README of the revision it was made from.
let others = 'no other revision';
const siblings = readdirSync(dirname(dir)).filter((name) => /^revision-\d{3}$/.test(name) && name !== basename(dir));
if (siblings.length) {
  try {
    const fork = (ref) => {
      try {
        return git('merge-base', 'HEAD', ref).trim();
      } catch {
        return null;
      }
    };
    const base = fork('origin/HEAD') ?? fork('origin/main') ?? fork('main') ?? 'HEAD';
    const started = git('log', '--diff-filter=A', '--format=%H', '--', dir).trim().split('\n').at(-1);
    const before = started && fork(`${started}^`); // null for the first commit of the repository
    for (const then of new Set([base, before, started || 'HEAD'].filter(Boolean))) {
      const changed = git('diff', '--name-status', '--no-renames', '-z', then, '--', dirname(dir)).split('\0');
      for (let at = 0; at + 1 < changed.length; at += 2) {
        const path = changed[at + 1];
        if (!/^[MD]/.test(changed[at]) || !/\/revision-\d{3}\//.test(path) || within(dir, resolve(root, path))) continue;
        const pickOnly = () => withoutHeader(read(resolve(root, path)), 'Chosen') === withoutHeader(git('show', `${then}:${path}`).replace(/\r\n/g, '\n'), 'Chosen');
        if (changed[at] === 'M' && /\/revision-\d{3}\/README\.md$/.test(path) && pickOnly()) continue;
        errors.push(`${path} belongs to another revision and was changed; a revision is never edited`);
      }
    }
    // git knows nothing about a folder it does not track, so an edit there cannot be seen.
    const untracked = siblings.filter((name) => !git('ls-files', '--', join(dirname(dir), name)).trim());
    others = untracked.length ? `not compared with ${untracked.join(', ')} (not committed yet)` : 'the other revisions are unchanged';
  } catch {
    others = 'the other revisions were not compared (no git history here)';
  }
}

const problems = [...new Set(errors)];
if (problems.length) {
  console.error(`${problems.length} problem(s) in ${process.argv[2]}:`);
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}
console.log(`Variants: ${variants.length} (${variants.join(', ')})`);
console.log(`States: ${states.length} (${states.join(', ')})`);
console.log(`Checked: ${links} local links resolve, nothing loads from the network, ${shots.length} screenshots, ${others}`);
