// Run: node --test skills/plan-issues/scripts/issues.test.mjs
// Runs issues.mjs against fake-gh.mjs, a stand-in for GitHub that keeps its state in a file.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const asset = (name) => readFileSync(join(here, '..', 'assets', name), 'utf8');
const BODY = asset('issue-template.md').replaceAll('TODO: ', '');
const EPIC_BODY = asset('epic-template.md').replaceAll('TODO: ', '');
const STANDARD = [
  'bug', 'feature', 'refactor', 'security', 'dependencies', 'documentation', 'blocked',
  'priority-extreme', 'priority-high', 'priority-medium', 'priority-low', 'risk-high', 'risk-medium', 'risk-low',
];
const issue = (key, more = {}) => ({
  key, title: `Title of ${key}`, file: `${key}.md`, type: 'feature',
  priority: 'priority-medium', priorityWhy: 'ordinary', risk: 'risk-low', riskWhy: 'isolated', ...more,
});
const live = (number, more = {}) => ({ number, id: number * 1000, title: `Live ${number}`, body: 'Reported text', state: 'open', labels: [], ...more });

function setup(t, { issues = [], newLabels, bodies = {}, repo = {}, other = [], fail = [] }) {
  const folder = mkdtempSync(join(tmpdir(), 'plan-issues-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const statePath = join(folder, 'state.json');
  const write = (state) => writeFileSync(statePath, JSON.stringify(state));
  const state = () => JSON.parse(readFileSync(statePath, 'utf8'));
  write({ fail, log: [], repos: { 'o/r': { labels: STANDARD, issues: [], ...repo }, 'o/other': { labels: [], issues: other } } });
  const plan = (list) => writeFileSync(join(folder, 'plan.json'), JSON.stringify({ repo: 'o/r', newLabels, issues: list }));
  plan(issues);
  for (const { key, file } of issues) if (file) writeFileSync(join(folder, file), bodies[key] ?? BODY);
  const run = (...args) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(here, 'issues.mjs'), ...args], {
      encoding: 'utf8', env: { ...process.env, PLAN_ISSUES_GH: join(here, 'fake-gh.mjs'), FAKE_GH_STATE: statePath },
    });
    return { status, out: stdout + stderr };
  };
  const check = () => run('check', folder);
  const apply = () => {
    const { status, out } = check();
    assert.equal(status, 0, out);
    return run('apply', folder, '--approve', out.match(/--approve (\w+)/)[1]);
  };
  const find = (number, name = 'o/r') => state().repos[name].issues.find((one) => one.number === number);
  return { folder, run, check, apply, state, write, plan, find };
}

const rejects = (t, options, pattern) => {
  const { status, out } = setup(t, options).check();
  assert.equal(status, 1, out);
  assert.match(out, pattern);
};

test('the example plan with the template as text is accepted, and check writes nothing', (t) => {
  const example = JSON.parse(asset('plan-example.json'));
  const s = setup(t, {
    issues: example.issues.map((one) => ({ ...one, blockedBy: one.blockedBy?.map((b) => ({ ...b, on: b.on.replace('owner/other-repo', 'o/other') })) })),
    newLabels: example.newLabels, repo: { issues: [live(41)] }, other: [live(7)],
  });
  const { status, out } = s.check();
  assert.equal(status, 0, out);
  assert.match(out, /seo \(Search visibility\)/);
  assert.deepEqual(s.state().log, []);
});

test('the untouched template is rejected', (t) => {
  rejects(t, { issues: [issue('a')], bodies: { a: asset('issue-template.md') } }, /TODO/);
});

test('missing sections, labels, reasons and blocker reasons are errors', (t) => {
  rejects(t, { issues: [issue('a')], bodies: { a: BODY.replace('## Specification', '## Details') } }, /"## Specification" is missing/);
  rejects(t, { issues: [issue('a')], bodies: { a: BODY.replace('- [ ]', '-') } }, /no "- \[ \]" line/);
  rejects(t, { issues: [issue('a', { priority: undefined })] }, /"priority" must be one of/);
  rejects(t, { issues: [issue('a', { riskWhy: '' })] }, /"riskWhy" is empty/);
  rejects(t, { issues: [issue('a', { labels: ['seo'] })] }, /no label "seo"/);
  rejects(t, { issues: [issue('a', { labels: ['in-progress'] })] }, /running work/);
  rejects(t, { issues: [issue('a'), issue('b', { blockedBy: [{ on: 'a' }] })] }, /has no "why"/);
  rejects(t, { issues: [issue('a', { blockedBy: [{ on: 'zzz', why: 'x' }] })] }, /neither a key/);
  rejects(t, { issues: [issue('a')], repo: { issues: [live(3, { title: 'title of A' })] } }, /#3 is open under the same title/);
});

test('Polish text is rejected, quoted interface texts and code are not', (t) => {
  rejects(t, { issues: [issue('a')], bodies: { a: `${BODY}\nDodać przycisk zgłoszeń` } }, /not in English: Dodać, zgłoszeń/);
  rejects(t, { issues: [issue('a', { title: 'Dodać przycisk' })] }, /title is not in English/);
  const quoted = `${BODY}\nThe "Zgłoś" button, „Zamknij wątek” and \`wątek\`.\n\n\`\`\`\nŻółć\n\`\`\`\n`;
  assert.equal(setup(t, { issues: [issue('a')], bodies: { a: quoted } }).check().status, 0);
});

test('issues that wait for each other are an error', (t) => {
  rejects(t, {
    issues: [issue('a', { blockedBy: [{ on: 'b', why: 'x' }] }), issue('b', { blockedBy: [{ on: 'a', why: 'x' }] })],
  }, /wait for each other: a, b/);
});

test('a blocker less urgent than what it blocks is pointed out', (t) => {
  const { status, out } = setup(t, {
    issues: [issue('a', { priority: 'priority-low' }), issue('b', { blockedBy: [{ on: 'a', why: 'x' }] })],
  }).check();
  assert.equal(status, 0);
  assert.match(out, /Note: a \(priority-low\) blocks b/);
});

test('apply creates blockers first, links them, labels them and writes the order into the text', (t) => {
  const s = setup(t, {
    issues: [
      issue('third', { parent: 'epic', blockedBy: [{ on: 'second', why: 'uses its table' }, { on: 'o/other#7', why: 'fixed there' }] }),
      issue('second', { parent: 'epic' }),
      issue('epic', { epic: true }),
      issue('urgent', { priority: 'priority-high' }),
    ],
    bodies: { epic: EPIC_BODY }, other: [live(7)], repo: { labels: ['bug'] },
  });
  const { status, out } = s.apply();
  assert.equal(status, 0, out);
  assert.deepEqual(s.state().repos['o/r'].issues.map((one) => one.title), ['urgent', 'epic', 'second', 'third'].map((key) => `Title of ${key}`));
  assert.deepEqual([...s.state().repos['o/r'].labels].sort(), [...STANDARD, 'epic'].sort());
  assert.ok(s.find(2).labels.includes('epic'));
  assert.match(s.find(2).body, /nothing\.\n>\n> \*\*Epic:\*\* the work is in the sub-issues/);
  const [second, third] = [s.find(3), s.find(4)];
  assert.deepEqual(third.blockedBy, [3000, 7000]);
  assert.deepEqual(third.labels, ['feature', 'priority-medium', 'risk-low', 'blocked']);
  assert.match(third.body, /^<!-- plan-issues:order -->\n> \[!IMPORTANT\]\n.*\n>\n> - #3: uses its table\n> - o\/other#7: fixed there\n>\n> \*\*Part of:\*\* #2\n/);
  assert.match(second.body, /\*\*Blocked by:\*\* nothing[\s\S]*\*\*Blocks:\*\* #4\n/);
  assert.ok(!second.labels.includes('blocked'));
  assert.deepEqual(s.find(2).children, [3000, 4000]);
  assert.equal(s.find(7, 'o/other').body, 'Reported text');

  const { log } = s.state();
  assert.equal(s.apply().status, 0);
  assert.equal(s.state().repos['o/r'].issues.length, 4);
  assert.deepEqual(s.state().log, log, 'a second run writes nothing');
});

test('apply refuses a plan that changed after the approval', (t) => {
  const s = setup(t, { issues: [issue('a')] });
  const id = s.check().out.match(/--approve (\w+)/)[1];
  writeFileSync(join(s.folder, 'a.md'), `${BODY}\nOne more sentence.\n`);
  const { status, out } = s.run('apply', s.folder, '--approve', id);
  assert.equal(status, 1);
  assert.match(out, /ask again/);
  assert.deepEqual(s.state().log, []);
});

test('an interrupted run continues without creating an issue twice', (t) => {
  const s = setup(t, { issues: [issue('a'), issue('b', { blockedBy: [{ on: 'a', why: 'x' }] })] });
  s.write({ ...s.state(), repos: { ...s.state().repos, 'o/r': { labels: STANDARD, issues: [{ ...live(1, { title: 'Title of a', body: BODY }) }] } } });
  writeFileSync(join(s.folder, 'created.json'), JSON.stringify({ a: { number: 1, id: 1000 } }));
  const { status, out } = s.apply();
  assert.equal(status, 0, out);
  assert.equal(s.state().repos['o/r'].issues.length, 2);
  assert.deepEqual(s.find(2).blockedBy, [1000]);
});

test('when linking fails the text and the label still name the blocker, and the run says so', (t) => {
  const s = setup(t, { issues: [issue('a'), issue('b', { blockedBy: [{ on: 'a', why: 'x' }] })], fail: ['^POST .*blocked_by'] });
  const { status, out } = s.apply();
  assert.equal(status, 1);
  assert.match(out, /Error: #2 blocked by/);
  assert.match(s.find(2).body, /> - #1: x/);
  assert.ok(s.find(2).labels.includes('blocked'));
  assert.match(s.run('sync', '--repo', 'o/r').out, /GitHub has no link/);
  assert.match(s.find(2).body, /> - #1: x/);
});

test('an existing issue keeps its text, and its priority is replaced instead of doubled', (t) => {
  const s = setup(t, {
    issues: [{ ...issue('old'), title: undefined, file: undefined, number: 5, blockedBy: [{ on: '#4', why: 'needs it' }] }],
    repo: { issues: [live(4), live(5, { labels: ['priority-low', 'seo'], body: 'Line\r\nother' })] },
  });
  assert.match(s.check().out, /now: priority-low, seo/);
  assert.equal(s.apply().status, 0);
  assert.deepEqual(s.find(5).labels.sort(), ['blocked', 'feature', 'priority-medium', 'risk-low', 'seo']);
  assert.match(s.find(5).body, /> - #4: needs it[\s\S]*-->\n\nLine\nother$/);
  assert.equal(s.find(4).body, 'Reported text');
});

test('audit reports, sync lifts the block when the blocker closes and keeps the reasons', (t) => {
  const s = setup(t, { issues: [issue('a'), issue('b', { blockedBy: [{ on: 'a', why: 'x' }] })] });
  s.apply();
  assert.equal(s.run('audit', '--repo', 'o/r').status, 0);
  const state = s.state();
  state.repos['o/r'].issues[0].state = 'closed';
  state.repos['o/r'].issues.push(live(3, { labels: ['blocked', 'bug'] }));
  s.write(state);

  const audit = s.run('audit', '--repo', 'o/r');
  assert.equal(audit.status, 1);
  assert.match(audit.out, /#2 .*\n {2}- every blocker is closed/);
  assert.match(audit.out, /#3 .*\n {2}- no priority, no risk label\n {2}- "blocked" without a linked blocker/);
  assert.deepEqual(s.state().log, state.log, 'audit writes nothing');

  s.run('sync', '--repo', 'o/r');
  assert.ok(!s.find(2).labels.includes('blocked'));
  assert.match(s.find(2).body, /> - #1: x/);
  assert.ok(s.find(3).labels.includes('blocked'), 'a block set by hand stays');
});

test('sync picks up a blocker linked by hand on GitHub', (t) => {
  const s = setup(t, { issues: [issue('a'), issue('b')] });
  s.apply();
  const state = s.state();
  state.repos['o/r'].issues[1].blockedBy = [1000];
  s.write(state);
  assert.equal(s.run('sync', '--repo', 'o/r').status, 0);
  assert.ok(s.find(2).labels.includes('blocked'));
  assert.match(s.find(2).body, /> - #1\n/);
  assert.match(s.find(1).body, /\*\*Blocks:\*\* #2/);
});

test('four issues that depend on each other ask for an epic, three do not', (t) => {
  const chain = ['a', 'b', 'c', 'd'].map((key, n, keys) => issue(key, n ? { blockedBy: [{ on: keys[n - 1], why: 'x' }] } : {}));
  assert.match(setup(t, { issues: chain }).check().out, /Note: a, b, c, d depend on each other: a large change/);
  assert.doesNotMatch(setup(t, { issues: chain.slice(0, 3) }).check().out, /Note:/);
  assert.doesNotMatch(setup(t, { issues: ['a', 'b', 'c', 'd'].map((key) => issue(key)) }).check().out, /Note:/);
  const whole = [issue('big', { epic: true }), ...chain.map((one) => ({ ...one, parent: 'big' }))];
  const { status, out } = setup(t, { issues: whole, bodies: { big: EPIC_BODY } }).check();
  assert.equal(status, 0, out);
  assert.doesNotMatch(out, /Note:/);
  assert.match(out, /\| epic \| big/);
});

test('a small epic is questioned, a parent that is no epic is an error', (t) => {
  const child = issue('a', { parent: 'big' });
  assert.match(setup(t, { issues: [issue('big', { epic: true }), child], bodies: { big: EPIC_BODY } }).check().out, /really large\?/);
  rejects(t, { issues: [issue('big'), child] }, /needs "epic": true/);
});

test('an existing issue that turned out large becomes an epic, and audit says when its parts are done', (t) => {
  const s = setup(t, {
    issues: [{ ...issue('big', { epic: true }), title: undefined, file: undefined, number: 1 }, issue('a', { parent: 'big' })],
    repo: { issues: [live(1)] },
  });
  const { status, out } = s.apply();
  assert.equal(status, 0, out);
  assert.ok(s.find(1).labels.includes('epic'));
  assert.match(s.find(1).body, /\*\*Epic:\*\*[\s\S]*Reported text$/);
  assert.equal(s.run('audit', '--repo', 'o/r').status, 0);
  const state = s.state();
  state.repos['o/r'].issues[1].state = 'closed';
  s.write(state);
  assert.match(s.run('audit', '--repo', 'o/r').out, /#1 .*\n {2}- every sub-issue is closed/);
});

test('a wrong call exits with 2', (t) => {
  assert.equal(setup(t, {}).run('apply').status, 2);
});
