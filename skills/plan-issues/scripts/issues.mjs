#!/usr/bin/env node
// Checks a plan of GitHub issues, creates it after approval, and keeps blockers up to date.
// Usage: node issues.mjs check <plan folder>
//        node issues.mjs apply <plan folder> --approve <plan id printed by check>
//        node issues.mjs audit|sync --repo <owner/name>
// Exit 0 = done or clean, 1 = errors or findings, 2 = wrong call.
// Talks to GitHub only through `gh api` (REST), which also works where GraphQL is refused.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

// The issue part of the Open Mercato label set, so the om-* skills read these issues without mapping.
const TYPES = {
  bug: ['d73a4a', 'Bug fix'],
  feature: ['a2eeef', 'New capability'],
  refactor: ['cfd3d7', 'No behavior change'],
  security: ['b60205', 'Security-relevant change'],
  dependencies: ['0366d6', 'Dependency update'],
  documentation: ['0075ca', 'Docs only'],
};
// Most urgent first: the order of work follows it.
const PRIORITIES = {
  'priority-extreme': ['b60205', 'Outage or security incident'],
  'priority-high': ['d93f0b', 'Release-blocking'],
  'priority-medium': ['fbca04', 'Ordinary bug or feature'],
  'priority-low': ['e4e669', 'Cosmetic or follow-up work'],
};
const RISKS = {
  'risk-high': ['b60205', 'Wide blast radius, review deeply'],
  'risk-medium': ['fbca04', 'Ordinary change with tests'],
  'risk-low': ['0e8a16', 'Isolated, low blast radius'],
};
const BLOCKED = 'blocked';
const EPIC = 'epic';
/** Shared with the claim-issue skill, which refuses to start such an issue. */
const HUMAN = 'needs-human';
// One goal cut into this many issues is a large change and gets an epic; below it blockers are enough.
const LARGE = 4;
const STANDARD = { ...TYPES, ...PRIORITIES, ...RISKS, [BLOCKED]: ['b60205', 'Blocked by a dependency'], [EPIC]: ['3e4b9e', 'Large change, the work is in its sub-issues'], [HUMAN]: ['d93f0b', 'Waits for a person: a decision, access, payment or approval'] };
// Workflow state of pull requests and claims; never part of planning.
const RESERVED = [
  'review', 'changes-requested', 'qa', 'qa-failed', 'merge-queue', 'do-not-merge', 'needs-qa', 'skip-qa',
  'qa-approved', 'qa-self-verified', 'in-progress', 'ci-monitoring',
];
const SECTIONS = [
  'Summary', 'Problem', 'Specification', 'Out of scope', 'Acceptance criteria', 'How to verify', 'Open questions',
];
const EPIC_SECTIONS = ['Summary', 'Problem', 'Approach', 'Out of scope', 'Acceptance criteria', 'Open questions'];
const OPEN = '<!-- plan-issues:order -->';
const CLOSE = '<!-- /plan-issues:order -->';
const BLOCK = new RegExp(`${OPEN}[\\s\\S]*?${CLOSE}\\n*`);

const usage = (message) => {
  console.error(`${message}\nUsage: issues.mjs check <plan folder> | apply <plan folder> --approve <plan id> | audit --repo <owner/name> | sync --repo <owner/name>`);
  process.exit(2);
};

// ---------------------------------------------------------------- GitHub

class GitHubError extends Error {}

/** The tests put a stand-in for gh in PLAN_ISSUES_GH. */
const FAKE = process.env.PLAN_ISSUES_GH;

function api(method, path, data) {
  // GitHub asks for a pause between writes; without it a batch runs into the secondary rate limit.
  if (method !== 'GET' && !FAKE) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
  const args = ['api', '-X', method, path, ...(data ? ['--input', '-'] : [])];
  const run = spawnSync(FAKE ? process.execPath : 'gh', FAKE ? [FAKE, ...args] : args, {
    encoding: 'utf8',
    input: data ? JSON.stringify(data) : undefined,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.error) throw new GitHubError(`cannot run gh: ${run.error.message}`);
  if (run.status !== 0) throw new GitHubError(`${method} ${path}: ${run.stderr.trim() || run.stdout.trim()}`);
  return run.stdout.trim() ? JSON.parse(run.stdout) : null;
}

/** Every page, asked for by number: `gh api --paginate` can stop after the first one behind a proxy. */
function list(path) {
  const all = [];
  for (let page = 1; ; page += 1) {
    const items = api('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    all.push(...items);
    if (items.length < 100) return all;
  }
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const names = (issue) => issue.labels.map((label) => label.name);
const unix = (text) => (text ?? '').replace(/\r\n/g, '\n');
const has = (labels, name) => labels.some((label) => same(label, name));
const openIssues = (repo) => list(`repos/${repo}/issues?state=open`).filter((issue) => !issue.pull_request);

/** "#12" inside its own repository, "owner/name#12" elsewhere. */
function refOf(issue, repo) {
  const [, home, number] = issue.html_url.match(/github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)/);
  return same(home, repo) ? `#${number}` : `${home}#${number}`;
}

// ---------------------------------------------------------------- The order section

/** Marks a blocker GitHub holds no link for, so that it is not taken for one somebody unlinked there. */
const UNLINKED = ' (not linked on GitHub)';

/** What an earlier version of the section says; GitHub stores neither the reasons nor the parent as text. */
function readBlock(body) {
  const block = unix(body).match(BLOCK)?.[0] ?? '';
  const why = {};
  const unlinked = [];
  for (const [, ref, text, mark] of block.matchAll(/^> - (\S*#\d+)(?:: (.*?))?( \(not linked on GitHub\))?$/gm)) {
    why[ref] = text ?? '';
    if (mark) unlinked.push(ref);
  }
  return { exists: block !== '', why, unlinked, blocks: block.includes('**Blocks:**'), parent: block.match(/^> \*\*Part of:\*\* (\S+)/m)?.[1] };
}

/** Says what has to be closed first, not what is open now, so it stays true when a blocker closes. */
function withBlock(body, { why, unlinked = [], blocking = [], parent, epic }) {
  const refs = Object.keys(why);
  const lines = refs.length
    ? ['> [!IMPORTANT]', '> **Blocked by** (start only when all of these are closed):', '>',
      ...refs.map((ref) => `> - ${ref}${why[ref] ? `: ${why[ref]}` : ''}${unlinked.includes(ref) ? UNLINKED : ''}`)]
    : ['> [!NOTE]', `> **Blocked by:** nothing${epic ? '.' : ', can be started on its own.'}`];
  if (epic) lines.push('>', '> **Epic:** the work is in the sub-issues. Pick one that is not blocked.');
  if (blocking.length) lines.push('>', `> **Blocks:** ${blocking.join(', ')}`);
  if (parent) lines.push('>', `> **Part of:** ${parent}`);
  return `${OPEN}\n${lines.join('\n')}\n${CLOSE}\n\n${unix(body).replace(BLOCK, '')}`;
}

/** Whether a blocker without a link is still open; when it cannot be read, it counts as open. */
function isOpen(repo, ref) {
  const [home, number] = ref.split('#');
  try {
    return api('GET', `repos/${home || repo}/issues/${number}`).state === 'open';
  } catch (error) {
    if (!(error instanceof GitHubError)) throw error;
    return true;
  }
}

/** What the section and the blocked label should be: the links GitHub holds and the blockers it refused to link. */
function desired(repo, issue, planned = {}, parent) {
  const links = (kind) => list(`repos/${repo}/issues/${issue.number}/dependencies/${kind}`);
  const blockers = links('blocked_by');
  const linked = blockers.map((blocker) => refOf(blocker, repo));
  const old = readBlock(issue.body);
  const unlinked = [...new Set([...old.unlinked, ...Object.keys(planned)])].filter((ref) => !linked.includes(ref));
  const why = {};
  for (const ref of [...linked, ...unlinked]) why[ref] = planned[ref] ?? old.why[ref] ?? '';
  const blocking = links('blocking').map((other) => refOf(other, repo));
  return {
    linked: linked.length > 0,
    unlinked,
    blocked: blockers.some((blocker) => blocker.state === 'open') || unlinked.some((ref) => isOpen(repo, ref)),
    body: withBlock(issue.body, { why, unlinked, blocking, parent: parent ?? old.parent, epic: has(names(issue), EPIC) }),
  };
}

/** Sets the labels of a plan and removes others of the same group. Returns the ones GitHub did not set. */
function setLabels(repo, number, current, labels) {
  const missing = labels.filter((label) => !has(current, label));
  const now = missing.length ? api('POST', `repos/${repo}/issues/${number}/labels`, { labels: missing }).map((label) => label.name) : current;
  const groups = [TYPES, PRIORITIES, RISKS].flatMap(Object.keys);
  for (const name of current) {
    if (has(groups, name) && !has(labels, name)) api('DELETE', `repos/${repo}/issues/${number}/labels/${encodeURIComponent(name)}`);
  }
  return labels.filter((label) => !has(now, label));
}

function setBlocked(repo, number, on) {
  if (on) api('POST', `repos/${repo}/issues/${number}/labels`, { labels: [BLOCKED] });
  else api('DELETE', `repos/${repo}/issues/${number}/labels/${BLOCKED}`);
}

// ---------------------------------------------------------------- The plan

/** Splits a body into its second-level sections, ignoring fenced code. */
function sectionsOf(markdown) {
  const parts = {};
  let current = null;
  let fenced = false;
  for (const line of markdown.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (!fenced && line.startsWith('## ')) parts[(current = line.slice(3).trim())] = '';
    else if (current !== null) parts[current] += `${line}\n`;
  }
  return parts;
}

/** Words with Polish letters, outside code, quotes and addresses: UI texts are quoted in their own language. */
function polishWords(text) {
  const prose = text
    .replace(/^\s*(```|~~~)[\s\S]*?^\s*\1/gm, ' ')
    .replace(/`[^`\n]*`|"[^"\n]*"|„[^”"\n]*[”"]|“[^”\n]*”|https?:\/\/\S+/g, ' ');
  return [...new Set(prose.match(/\p{L}*[ąćęłńóśźż]\p{L}*/giu) ?? [])];
}

/** Reads the folder and reports every mistake that needs no network. */
function readPlan(folder) {
  const errors = [];
  const file = join(folder, 'plan.json');
  if (!existsSync(file)) usage(`No plan.json in ${folder}`);
  const source = readFileSync(file, 'utf8');
  let plan;
  try {
    plan = JSON.parse(source);
  } catch (error) {
    return { errors: [`plan.json: ${error.message}`] };
  }
  const hash = createHash('sha256').update(source);
  if (!/^[\w.-]+\/[\w.-]+$/.test(plan.repo ?? '')) errors.push('plan.json: "repo" must be "owner/name"');
  const issues = plan.issues ?? [];
  const byKey = new Map();
  for (const issue of issues) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(issue.key ?? '')) errors.push(`"${issue.key}": a key is lower-case letters, digits and hyphens`);
    else if (byKey.has(issue.key)) errors.push(`${issue.key}: the key is used twice`);
    byKey.set(issue.key, issue);
  }
  /** A plan key when the reference points into the plan, also when it names a planned issue by number. */
  const resolve = (ref) => {
    if (byKey.has(ref)) return { key: ref };
    const [, home, number] = String(ref).match(/^([\w.-]+\/[\w.-]+)?#(\d+)$/) ?? [];
    if (!number) return null;
    const repo = home ?? plan.repo;
    const known = same(repo, plan.repo ?? '') && issues.find((issue) => issue.number === Number(number));
    return known ? { key: known.key } : { repo, number: Number(number) };
  };

  for (const issue of issues) {
    const fail = (message) => errors.push(`${issue.key}: ${message}`);
    if (!Object.hasOwn(TYPES, issue.type ?? '')) fail(`"type" must be one of ${Object.keys(TYPES).join(', ')}`);
    if (!Object.hasOwn(PRIORITIES, issue.priority ?? '')) fail(`"priority" must be one of ${Object.keys(PRIORITIES).join(', ')}`);
    if (!Object.hasOwn(RISKS, issue.risk ?? '')) fail(`"risk" must be one of ${Object.keys(RISKS).join(', ')}`);
    for (const name of ['priorityWhy', 'riskWhy']) if (!issue[name]?.trim()) fail(`"${name}" is empty`);
    for (const label of issue.labels ?? []) {
      if (has(Object.keys(STANDARD), label)) fail(`"${label}" in "labels": use type, priority, risk, epic, needsHuman or blockedBy`);
      if (has(RESERVED, label)) fail(`"${label}" belongs to pull requests and running work, not to planning`);
    }
    issue.blockers = [];
    for (const { on, why } of issue.blockedBy ?? []) {
      const target = resolve(on);
      if (!target) fail(`blocker "${on}" is neither a key of the plan nor "#12" or "owner/name#12"`);
      else if (target.key === issue.key) fail('blocks itself');
      else issue.blockers.push({ ...target, why: (why ?? '').replace(/\s+/g, ' ').trim() });
      if (!why?.trim()) fail(`blocker "${on}" has no "why"`);
    }
    if (issue.parent) {
      issue.parentRef = resolve(issue.parent);
      if (!issue.parentRef) fail(`parent "${issue.parent}" is neither a key of the plan nor an issue`);
      else if (issue.parentRef.key === issue.key) fail('is its own parent');
      else if (issue.parentRef.key && !byKey.get(issue.parentRef.key).epic) fail(`parent "${issue.parent}" needs "epic": true`);
    }

    if (issue.number) {
      if (issue.needsHuman) fail('"needsHuman" is for new issues; ask on an existing one with the claim-issue skill, so that the question is there too');
      if (issue.file || issue.title) fail('an existing issue keeps its title and text; remove "title" and "file"');
      continue;
    }
    if (!issue.title?.trim()) fail('"title" is empty');
    else if (polishWords(issue.title).length) fail(`the title is not in English: ${polishWords(issue.title).join(', ')}`);
    if (!issue.file || issue.file !== basename(issue.file) || !existsSync(join(folder, issue.file))) {
      fail(`"file" must name a file in the plan folder: ${issue.file}`);
      continue;
    }
    issue.body = unix(readFileSync(join(folder, issue.file), 'utf8'));
    hash.update(`\0${issue.key}\0${issue.body}`);
    const sections = sectionsOf(issue.body);
    for (const name of issue.epic ? EPIC_SECTIONS : SECTIONS) {
      if (!(name in sections)) fail(`the section "## ${name}" is missing`);
      else if (!sections[name].trim()) fail(`the section "## ${name}" is empty`);
    }
    if (sections['Acceptance criteria']?.trim() && !/^- \[ \] \S/m.test(sections['Acceptance criteria'])) {
      fail('"Acceptance criteria" has no "- [ ]" line');
    }
    if (issue.needsHuman && /^\W*none\b/i.test(sections['Open questions']?.trim() ?? '')) fail('"needsHuman" without a question under "Open questions"');
    if (issue.body.includes('TODO:')) fail('a "TODO:" of the template is still there');
    if (issue.body.includes(OPEN)) fail('leave out the order section, it is written from "blockedBy"');
    const polish = polishWords(issue.body);
    if (polish.length) fail(`not in English: ${polish.slice(0, 8).join(', ')} (put UI texts and names in quotes or backticks)`);
  }

  const order = errors.length ? [] : sortByOrder(issues, errors);
  return { plan, issues, byKey, order, errors, id: hash.digest('hex').slice(0, 8) };
}

/** Blockers and parents first, then by priority. Also gives each issue its step: equal steps can run in parallel. */
function sortByOrder(issues, errors) {
  const urgency = Object.keys(PRIORITIES);
  const waiting = [...issues];
  const done = new Map();
  const needs = (issue) => [...issue.blockers, ...(issue.parentRef ? [issue.parentRef] : [])].filter((ref) => ref.key);
  while (waiting.length) {
    const ready = waiting.filter((issue) => needs(issue).every((ref) => done.has(ref.key)));
    if (!ready.length) {
      errors.push(`these issues wait for each other: ${waiting.map((issue) => issue.key).join(', ')}`);
      return [];
    }
    const next = ready.reduce((best, issue) => (urgency.indexOf(issue.priority) < urgency.indexOf(best.priority) ? issue : best));
    next.step = 1 + Math.max(0, ...next.blockers.filter((ref) => ref.key).map((ref) => done.get(ref.key).step));
    done.set(next.key, next);
    waiting.splice(waiting.indexOf(next), 1);
  }
  return [...done.values()];
}

/** Size of the change, judged by the plan: many issues tied together without an epic, or an epic with little in it. */
function sizeNotes(issues) {
  const notes = [];
  const loose = issues.filter((issue) => !issue.epic && !issue.parentRef);
  const group = new Map(loose.map((issue) => [issue.key, new Set([issue.key])]));
  for (const issue of loose) {
    for (const { key } of issue.blockers) {
      if (!group.has(key) || group.get(key) === group.get(issue.key)) continue;
      const joined = new Set([...group.get(key), ...group.get(issue.key)]);
      for (const member of joined) group.set(member, joined);
    }
  }
  for (const members of new Set(group.values())) {
    if (members.size >= LARGE) notes.push(`${[...members].join(', ')} depend on each other: a large change, give them an epic`);
  }
  for (const epic of issues.filter((issue) => issue.epic && !issue.number)) {
    const parts = issues.filter((issue) => issue.parentRef?.key === epic.key).length;
    if (parts < LARGE) notes.push(`${epic.key}: an epic with ${parts} sub-issues, is the change really large? Below ${LARGE} blockers are enough`);
  }
  return notes;
}

const createdFile = (folder) => join(folder, 'created.json');
/** Issues an interrupted run of this plan already created: { key: { number, id } }. */
function readCreated(folder, { id, errors }) {
  const created = Object.create(null);
  if (!existsSync(createdFile(folder))) return created;
  const saved = JSON.parse(readFileSync(createdFile(folder), 'utf8'));
  if (saved.plan !== id) {
    const numbers = Object.values(saved.issues).map(({ number }) => `#${number}`).join(', ');
    errors.push(`plan ${saved.plan} in this folder already created ${numbers}: undo the later changes to finish it, or put what is new in another folder`);
  }
  return Object.assign(created, saved.issues);
}
/** Hidden in the text of a new issue: finds it again when the run stopped before created.json was written. */
const markerOf = (id, key) => `<!-- plan-issues:${id}/${key} -->`;

/** Everything that depends on the current state of GitHub. Writes nothing. */
function lookAtGitHub(read, created) {
  const { plan, issues, errors, id } = read;
  const notes = sizeNotes(issues);
  const live = list(`repos/${plan.repo}/labels`).map((label) => label.name);
  const newLabels = Object.entries(STANDARD)
    .filter(([name]) => !has(live, name) && (name !== EPIC || issues.some((issue) => issue.epic)))
    .map(([name, [color, description]]) => ({ name, color, description, why: 'standard set' }));
  for (const label of plan.newLabels ?? []) {
    if (!/^[0-9a-f]{6}$/i.test(label.color ?? '') || !label.name || !label.description || !label.why) {
      errors.push(`new label "${label.name}": needs name, a six-digit color without "#", description and why`);
    } else if (has(RESERVED, label.name) || has(newLabels.map(({ name }) => name), label.name)) {
      errors.push(`new label "${label.name}": the name is taken by the standard set`);
    } else if (!has(live, label.name)) newLabels.push(label);
  }
  const known = [...live, ...newLabels.map((label) => label.name)];

  const outside = new Map();
  const look = (repo, number) => {
    const name = `${repo}#${number}`;
    if (!outside.has(name)) {
      try {
        outside.set(name, api('GET', `repos/${repo}/issues/${number}`));
      } catch (error) {
        errors.push(`cannot read ${name}: ${error.message}`);
        outside.set(name, null);
      }
    }
    return outside.get(name);
  };
  const titles = new Map(openIssues(plan.repo).map((issue) => [issue.title.trim().toLowerCase(), issue]));

  for (const issue of issues) {
    for (const label of issue.labels ?? []) {
      if (!has(known, label)) errors.push(`${issue.key}: the repository has no label "${label}"; use one it has or add it to "newLabels"`);
    }
    if (issue.number) {
      issue.live = look(plan.repo, issue.number);
      if (issue.live?.pull_request) errors.push(`${issue.key}: #${issue.number} is a pull request`);
      else if (issue.live?.state === 'closed') errors.push(`${issue.key}: #${issue.number} is closed`);
    } else if (!created[issue.key]) {
      const twin = titles.get(issue.title?.trim().toLowerCase());
      if (twin?.body?.includes(markerOf(id, issue.key))) {
        // GitHub takes all labels of a new issue or none: with the type there, needs-human was there too.
        created[issue.key] = { number: twin.number, id: twin.id, ...(issue.needsHuman && has(names(twin), issue.type) && { asked: true }) };
      } else if (twin) errors.push(`${issue.key}: #${twin.number} is open under the same title`);
    }
    for (const ref of [...issue.blockers, ...(issue.parentRef ? [issue.parentRef] : [])]) {
      if (ref.key) continue;
      ref.live = look(ref.repo, ref.number);
      if (ref.live?.state === 'closed') notes.push(`${issue.key}: ${ref.repo}#${ref.number} is already closed, is it still a blocker or parent?`);
    }
    for (const ref of issue.blockers) {
      const blocker = read.byKey.get(ref.key);
      const rank = (one) => Object.keys(PRIORITIES).indexOf(one.priority);
      if (blocker && rank(blocker) > rank(issue)) {
        notes.push(`${blocker.key} (${blocker.priority}) blocks ${issue.key} (${issue.priority}): raise the blocker or lower the other`);
      }
    }
  }
  return { newLabels, notes };
}

const stepOf = (issue) => (issue.epic ? 'epic' : issue.step);
const labelsOf = (issue) => [issue.type, issue.priority, issue.risk, ...(issue.epic ? [EPIC] : []), ...(issue.needsHuman ? [HUMAN] : []), ...(issue.labels ?? [])];
const show = (ref) => ref.key ?? `${ref.repo}#${ref.number}`;
const cell = (text) => String(text).replace(/\|/g, '\\|');

function printPlan({ plan, issues, order, id }, { newLabels, notes }, created) {
  console.log(`Plan ${id} for ${plan.repo}: ${issues.filter((issue) => !issue.number).length} new, ${issues.filter((issue) => issue.number).length} existing\n`);
  if (order.length) {
    console.log('| Step | Issue | Title | Labels | Blocked by |\n|---|---|---|---|---|');
    for (const issue of order) {
      const name = issue.number ? `#${issue.number}` : created[issue.key] ? `${issue.key} (created: #${created[issue.key].number})` : issue.key;
      const labels = labelsOf(issue).join(', ');
      const now = issue.live ? ` (now: ${names(issue.live).join(', ') || 'none'})` : '';
      const blockers = issue.blockers.map((ref) => `${show(ref)}: ${ref.why}`).join('; ') || 'nothing';
      const parent = issue.parentRef ? ` (part of ${show(issue.parentRef)})` : '';
      console.log(`| ${stepOf(issue)} | ${name} | ${cell((issue.title ?? issue.live.title) + parent)} | ${cell(labels + now)} | ${cell(blockers)} |`);
    }
    console.log('\nWhy these labels:');
    for (const issue of order) console.log(`- ${issue.key}: ${issue.priority}, ${issue.priorityWhy}; ${issue.risk}, ${issue.riskWhy}`);
  }
  if (newLabels.length) {
    console.log('\nLabels to create in the repository:');
    for (const label of newLabels) console.log(`- ${label.name} (${label.description}): ${label.why}`);
  }
  for (const note of notes) console.log(`Note: ${note}`);
}

/** With `approved` it refuses any other plan; what it returns is the version that was compared. */
function check(folder, approved) {
  const read = readPlan(folder);
  if (!read.errors.length && approved && read.id !== approved) {
    read.errors.push(`the approved plan is ${approved}, the folder holds ${read.id}. Show the current plan and ask again.`);
  }
  const created = read.errors.length ? {} : readCreated(folder, read);
  const state = read.errors.length ? null : lookAtGitHub(read, created);
  if (read.errors.length) {
    for (const error of read.errors) console.error(`Error: ${error}`);
    process.exit(1);
  }
  printPlan(read, state, created);
  return { ...read, ...state, created };
}

// ---------------------------------------------------------------- Writing

function apply(folder, approved) {
  const { plan, order, byKey, newLabels, created, id: planId } = check(folder, approved);
  const { repo } = plan;
  const problems = [];
  /** A failed link must not stop the rest: the text and the label still name the blocker. */
  const attempt = (what, action) => {
    try {
      action();
    } catch (error) {
      if (!(error instanceof GitHubError)) throw error;
      problems.push(`${what}: ${error.message}`);
    }
  };

  for (const { name, color, description } of newLabels) api('POST', `repos/${repo}/labels`, { name, color, description });

  /** Number, id and state of a blocker or parent; issues of the plan exist by the time they are asked for. */
  const target = (ref) => {
    if (!ref.key) return { id: ref.live.id, number: ref.number, repo: ref.repo, open: ref.live.state === 'open' };
    const issue = byKey.get(ref.key);
    const { id, number } = issue.live ?? created[ref.key];
    return { id, number, repo, open: issue.now.state === 'open' };
  };
  const text = ({ repo: home, number }) => (same(home, repo) ? `#${number}` : `${home}#${number}`);

  for (const issue of order) {
    const blockers = issue.blockers.map((ref) => ({ ...target(ref), why: ref.why }));
    issue.why = Object.fromEntries(blockers.map((blocker) => [text(blocker), blocker.why]));
    issue.parentText = issue.parentRef && text(target(issue.parentRef));
    // Asked once: a person may have answered and removed the label before this plan is continued.
    const labels = labelsOf(issue).filter((label) => label !== HUMAN || !created[issue.key]?.asked);
    if (blockers.some((blocker) => blocker.open)) labels.push(BLOCKED);

    if (issue.live) issue.now = issue.live;
    else if (created[issue.key]) issue.now = api('GET', `repos/${repo}/issues/${created[issue.key].number}`);
    else {
      issue.now = api('POST', `repos/${repo}/issues`, {
        title: issue.title.trim(),
        // Every blocker counts as not linked until GitHub has the link, in case the run stops in between.
        body: `${withBlock(issue.body, { why: issue.why, unlinked: Object.keys(issue.why), parent: issue.parentText, epic: issue.epic }).trimEnd()}\n\n${markerOf(planId, issue.key)}\n`,
        labels,
      });
      // Written at once, so that a run that stops here continues instead of creating the issue twice.
      created[issue.key] = { number: issue.now.number, id: issue.now.id, ...(has(names(issue.now), HUMAN) && { asked: true }) };
      writeFileSync(createdFile(folder), `${JSON.stringify({ plan: planId, issues: created }, null, 2)}\n`);
    }
    issue.number ??= created[issue.key].number;
    attempt(`#${issue.number} labels`, () => {
      const missing = setLabels(repo, issue.number, names(issue.now), labels);
      if (missing.length) throw new GitHubError(`GitHub did not set ${missing.join(', ')} (labels need triage access)`);
      if (issue.needsHuman && !created[issue.key].asked) {
        created[issue.key].asked = true;
        writeFileSync(createdFile(folder), `${JSON.stringify({ plan: planId, issues: created }, null, 2)}\n`);
      }
    });
    const own = issue.live?.id ?? created[issue.key].id;

    if (blockers.length) {
      attempt(`#${issue.number} blocked by`, () => {
        const path = `repos/${repo}/issues/${issue.number}/dependencies/blocked_by`;
        const linked = list(path).map((blocker) => blocker.id);
        for (const { id } of blockers) if (!linked.includes(id)) api('POST', path, { issue_id: id });
      });
    }
    if (issue.parentRef) {
      attempt(`#${issue.number} part of ${issue.parentText}`, () => {
        const parent = target(issue.parentRef);
        const path = `repos/${parent.repo}/issues/${parent.number}/sub_issues`;
        if (!list(path).some((child) => child.id === own)) api('POST', path, { sub_issue_id: own });
      });
    }
  }

  // Only now does every issue know what it blocks.
  for (const issue of order) {
    attempt(`#${issue.number} order section`, () => {
      const now = api('GET', `repos/${repo}/issues/${issue.number}`);
      const { body } = desired(repo, now, issue.why, issue.parentText);
      if (body !== unix(now.body)) api('PATCH', `repos/${repo}/issues/${issue.number}`, { body });
    });
  }

  console.log('\nplan-issues result');
  for (const issue of order) {
    const blockers = Object.keys(issue.why).join(', ');
    console.log(`Step ${stepOf(issue)}: https://github.com/${repo}/issues/${issue.number} ${issue.title ?? issue.live.title}${blockers ? ` (blocked by ${blockers})` : ''}`);
  }
  for (const problem of problems) console.error(`Error: ${problem}`);
  process.exit(problems.length ? 1 : 0);
}

/** Lists what is missing or out of date on the open issues; with `write` repairs the part links decide. */
function audit(repo, write) {
  let findings = 0;
  for (const issue of openIssues(repo)) {
    const labels = names(issue);
    const block = readBlock(issue.body);
    const missing = Object.entries({ type: TYPES, priority: PRIORITIES, risk: RISKS })
      .filter(([, group]) => !Object.keys(group).some((name) => has(labels, name)))
      .map(([name]) => name);
    const problems = missing.length ? [`no ${missing.join(', no ')} label`] : [];
    const repairs = [];
    const links = issue.issue_dependencies_summary ?? {};
    if (links.total_blocked_by || links.total_blocking || block.blocks || Object.keys(block.why).length) {
      const want = desired(repo, issue);
      if ((want.linked || want.unlinked.length) && want.blocked !== has(labels, BLOCKED)) {
        repairs.push([want.blocked ? 'has an open blocker but no "blocked" label' : 'every blocker is closed, "blocked" can go',
          () => setBlocked(repo, issue.number, want.blocked)]);
      }
      // Issues without the section keep their text: adding one is a change of somebody's issue, so it needs a plan.
      if (block.exists && want.body !== unix(issue.body)) {
        repairs.push(['the order section is out of date', () => {
          // Read again: the list is minutes old by now, and the author may have edited the text.
          const now = api('GET', `repos/${repo}/issues/${issue.number}`);
          api('PATCH', `repos/${repo}/issues/${issue.number}`, { body: desired(repo, now).body });
        }]);
      }
      if (want.unlinked.length) problems.push(`the text names ${want.unlinked.join(', ')} as blocker, GitHub has no link`);
    }
    const parts = issue.sub_issues_summary ?? {};
    if (parts.total && parts.completed === parts.total) problems.push('every sub-issue is closed: check the acceptance criteria and close it');
    if (!links.total_blocked_by && !block.unlinked.length && has(labels, BLOCKED)) problems.push('"blocked" without a linked blocker');
    const repaired = [];
    for (const [text, repair] of repairs) {
      try {
        if (write) repair();
        (write ? repaired : problems).push(write ? `repaired: ${text}` : text);
      } catch (error) {
        if (!(error instanceof GitHubError)) throw error;
        problems.push(`${text}, and the repair failed: ${error.message}`);
      }
    }
    const lines = [...problems, ...repaired];
    findings += problems.length;
    if (lines.length) console.log(`#${issue.number} ${issue.title}\n${lines.map((line) => `  - ${line}`).join('\n')}`);
  }
  console.log(findings ? `${findings} findings` : 'Nothing left to fix');
  process.exit(findings ? 1 : 0);
}

const [command, ...rest] = process.argv.slice(2);
const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
try {
  if (command === 'check' && rest.length === 1) {
    const { id } = check(rest[0]);
    console.log(`\nNothing is written yet. After approval: apply ${rest[0]} --approve ${id}`);
  } else if (command === 'apply' && rest[1] === '--approve' && rest[2]) apply(rest[0], rest[2]);
  else if ((command === 'audit' || command === 'sync') && option('--repo')) audit(option('--repo'), command === 'sync');
  else usage('Wrong call');
} catch (error) {
  if (!(error instanceof GitHubError)) throw error;
  console.error(`Error: ${error.message}\nWhat was created so far is in created.json of the plan folder; the same call continues from there.`);
  process.exit(1);
}
