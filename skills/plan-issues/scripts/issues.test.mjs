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
  'bug', 'feature', 'refactor', 'security', 'dependencies', 'documentation', 'blocked', 'needs-human',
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
  write({ fail, log: [], repos: { 'o/r': { labels: STANDARD, issues: [], ...repo }, 'o/other': { labels: [], issues: other.map((one) => ({ ...one, id: one.id + 1 })) } } });
  const plan = (list) => writeFileSync(join(folder, 'plan.json'), JSON.stringify({ repo: 'o/r', newLabels, issues: list }));
  plan(issues);
  for (const { key, file } of issues) if (file) writeFileSync(join(folder, file), Object.hasOwn(bodies, key) ? bodies[key] : BODY);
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

const planId = (s) => {
  // The id does not depend on GitHub, so an empty repository gives it.
  const state = s.state();
  s.write({ ...state, repos: { ...state.repos, 'o/r': { labels: STANDARD, issues: [] } } });
  const id = s.check().out.match(/--approve (\w+)/)[1];
  s.write(state);
  return id;
};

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

test('an issue that waits for a person has the label and the question', (t) => {
  const asked = issue('a', { needsHuman: true });
  const none = BODY.replace(/(## Open questions\n\n)[\s\S]*/, '$1None.\n');
  rejects(t, { issues: [asked], bodies: { a: none } }, /without a question/);
  rejects(t, { issues: [{ ...asked, title: undefined, file: undefined, number: 5 }], repo: { issues: [live(5)] } }, /is for new issues/);
  rejects(t, { issues: [issue('a', { labels: ['needs-human'] })] }, /use type, .*needsHuman/);
  const s = setup(t, { issues: [asked], bodies: { a: none.replace('None.', 'The owner decides: 301 or 410?') } });
  assert.equal(s.apply().status, 0);
  assert.ok(s.find(1).labels.includes('needs-human'));
  const answered = s.state();
  answered.repos['o/r'].issues[0].labels = answered.repos['o/r'].issues[0].labels.filter((label) => label !== 'needs-human');
  s.write(answered);
  assert.equal(s.apply().status, 0);
  assert.ok(!s.find(1).labels.includes('needs-human'), 'the answer survives a repeated run');
  rmSync(join(s.folder, 'created.json'));
  assert.equal(s.apply().status, 0);
  assert.ok(!s.find(1).labels.includes('needs-human'), 'and a run that stopped before it wrote anything down');

  const dropped = setup(t, { issues: [asked], bodies: { a: none.replace('None.', '301 or 410?') } });
  dropped.write({ ...dropped.state(), noLabels: true, fail: ['^POST .*/labels'] });
  assert.equal(dropped.apply().status, 1);
  dropped.write({ ...dropped.state(), noLabels: false, fail: [] });
  assert.equal(dropped.apply().status, 0);
  assert.ok(dropped.find(1).labels.includes('needs-human'), 'a label GitHub dropped is set by the next run');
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
  assert.deepEqual(third.blockedBy, [3000, 7001]);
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

test('a run that stopped before noting its issue finds it again, another issue with that title is refused', (t) => {
  const s = setup(t, { issues: [issue('a'), issue('b', { blockedBy: [{ on: 'a', why: 'x' }] })] });
  s.write({ ...s.state(), repos: { ...s.state().repos, 'o/r': { labels: STANDARD, issues: [{ ...live(1, { title: 'Title of a', body: BODY }) }] } } });
  assert.match(s.check().out, /#1 is open under the same title/);
  const id = planId(s);
  const state = s.state();
  state.repos['o/r'].issues[0].body += `<!-- plan-issues:${id}/a -->`;
  s.write(state);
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
  assert.match(s.find(2).body, /> - #1: x \(not linked on GitHub\)\n/);
  assert.ok(s.find(2).labels.includes('blocked'));
  assert.match(s.run('sync', '--repo', 'o/r').out, /GitHub has no link/);
  assert.match(s.find(2).body, /> - #1: x/);
});

test('an existing issue keeps its text, and its priority is replaced instead of doubled', (t) => {
  const s = setup(t, {
    issues: [{ ...issue('old'), title: undefined, file: undefined, number: 5, blockedBy: [{ on: '#4', why: 'needs it' }] }],
    repo: { issues: [live(4), live(5, { labels: ['Priority-Low', 'bug', 'seo'], body: 'Line\r\nother' })] },
  });
  assert.match(s.check().out, /now: Priority-Low, bug, seo/);
  assert.equal(s.apply().status, 0);
  assert.deepEqual(s.find(5).labels.sort(), ['blocked', 'feature', 'priority-medium', 'risk-low', 'seo']);
  assert.match(s.find(5).body, /> - #4: needs it[\s\S]*-->\n\nLine\nother$/);
  assert.equal(s.find(4).body, 'Reported text');
});

test('a blocker that could not be linked survives sync after the linked one closes', (t) => {
  const s = setup(t, {
    issues: [issue('a'), issue('b'), issue('c', { blockedBy: [{ on: 'a', why: 'x' }, { on: 'b', why: 'y' }] })],
    fail: ['^POST .*blocked_by 2000'],
  });
  assert.equal(s.apply().status, 1);
  assert.deepEqual(s.find(3).blockedBy, [1000]);
  const close = (number) => {
    const state = s.state();
    state.repos['o/r'].issues[number - 1].state = 'closed';
    s.write(state);
    return s.run('sync', '--repo', 'o/r').out;
  };
  assert.match(close(1), /#2 as blocker, GitHub has no link/);
  assert.match(s.find(3).body, /> - #2: y \(not linked on GitHub\)/);
  assert.ok(s.find(3).labels.includes('blocked'));
  close(2);
  assert.ok(!s.find(3).labels.includes('blocked'));
});

test('sync clears both texts when the only link is removed on GitHub', (t) => {
  const s = setup(t, { issues: [issue('a'), issue('b', { blockedBy: [{ on: 'a', why: 'x' }] })] });
  s.apply();
  const state = s.state();
  state.repos['o/r'].issues[1].blockedBy = [];
  s.write(state);
  assert.match(s.run('sync', '--repo', 'o/r').out, /#2 .*\n {2}- "blocked" without a linked blocker/);
  assert.doesNotMatch(s.find(1).body, /Blocks:/);
  assert.match(s.find(2).body, /Blocked by:\*\* nothing/);
});

test('one failed repair does not stop sync', (t) => {
  const s = setup(t, { issues: [issue('a'), issue('b', { blockedBy: [{ on: 'a', why: 'x' }] }), issue('c', { blockedBy: [{ on: 'a', why: 'x' }] })] });
  s.apply();
  const state = s.state();
  state.repos['o/r'].issues[0].state = 'closed';
  s.write({ ...state, fail: ['^DELETE .*issues/2/'] });
  const { status, out } = s.run('sync', '--repo', 'o/r');
  assert.equal(status, 1);
  assert.match(out, /the repair failed/);
  assert.ok(!s.find(3).labels.includes('blocked'));
});

test('labels GitHub dropped are set by the next run', (t) => {
  const s = setup(t, { issues: [issue('a')] });
  s.write({ ...s.state(), noLabels: true, fail: ['^POST .*/labels'] });
  assert.match(s.apply().out, /Error: #1 labels/);
  s.write({ ...s.state(), noLabels: false, fail: [] });
  assert.equal(s.apply().status, 0);
  assert.deepEqual(s.find(1).labels, ['feature', 'priority-medium', 'risk-low']);
});

test('a folder that already created issues refuses a changed plan', (t) => {
  const s = setup(t, { issues: [issue('a')] });
  s.apply();
  writeFileSync(join(s.folder, 'a.md'), `${BODY}\nMore.\n`);
  assert.match(s.check().out, /already created #1/);
});

test('a foreign blocker with the number of the issue itself, and a key every object has', (t) => {
  const s = setup(t, { issues: [issue('constructor', { blockedBy: [{ on: 'o/other#1', why: 'x' }] })], other: [live(1)] });
  const { status, out } = s.apply();
  assert.equal(status, 0, out);
  assert.match(s.find(1).body, /> - o\/other#1: x\n/);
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
