import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const ago = (hours) => new Date(Date.now() - hours * 3.6e6).toISOString();
const claimed = (run, over = {}) => ({
  id: 5, user: { login: 'me' }, author_association: 'OWNER', updated_at: ago(1),
  body: `🤖 Claiming this issue — starting \`x\` run.\n\nClaim-Run: ${run}\nClaim-Actor: me\nClaim-State: active`, ...over,
});

function setup(t, { item, ...over } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'claim-issue-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, 'state.json');
  writeFileSync(file, JSON.stringify({
    labels: [], refs: [], comments: [], blockers: [], timeline: [],
    item: { number: 7, title: 'Seven', state: 'open', labels: [], assignees: [], ...item }, ...over,
  }));
  return {
    state: () => JSON.parse(readFileSync(file, 'utf8')),
    set: (change) => writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...change })),
    call: (...args) => {
      const { status, stdout, stderr } = spawnSync(process.execPath, [here('claim.mjs'), ...args, '--repo', 'o/r'], {
        encoding: 'utf8', env: { ...process.env, CLAIM_ISSUE_GH: here('fake-gh.mjs'), FAKE_GH_STATE: file },
      });
      return { status, text: stdout + stderr, run: stdout.match(/^Run: (.+)$/m)?.[1] };
    },
  };
}
const refused = (gh, pattern, ...args) => {
  const result = gh.call('claim', '7', ...args);
  assert.equal(result.status, 3, result.text);
  assert.match(result.text, pattern);
};

test('a claim sets the label, stops a second run of the same account, and ends with the release', (t) => {
  const gh = setup(t);
  const { status, run } = gh.call('claim', '7', '--agent', 'Claude\nCode', '--branch', 'fix/7');
  assert.equal(status, 0);
  assert.deepEqual([gh.state().labels, gh.state().item.labels], [['in-progress'], ['in-progress']]);
  refused(gh, /Claude Code, branch fix\/7/);
  assert.equal(gh.call('check', '7').status, 3);
  assert.match(gh.call('list').text, /#7 Seven\n.*Claude Code/);
  assert.equal(gh.call('beat', '7', '--run', run).status, 0);
  assert.equal(gh.call('beat', '7', '--run', run).status, 0);
  assert.equal(gh.state().comments[0].body.match(/sign of life/g).length, 1);
  assert.equal(gh.call('release', '7', '--run', 'other', '--outcome', 'x').status, 3);
  assert.equal(gh.call('release', '7', '--run', run, '--outcome', 'PR #8').status, 0);
  assert.deepEqual(gh.state().item.labels, []);
  assert.match(gh.state().comments[0].body, /Claim-State: released/);
  assert.match(gh.state().comments[1].body, /PR #8/);
  assert.equal(gh.call('check', '7').status, 0);
  assert.equal(gh.call('beat', '7', '--run', run).status, 3);
});

test('a question for a person ends the claim and stops every run until it is answered', (t) => {
  const gh = setup(t);
  const { run } = gh.call('claim', '7');
  const question = ['--kind', 'decision', '--text', '301 or 410?\n\nA) 301\nB) 410'];
  assert.equal(gh.call('ask', '7', '--run', run, '--kind', 'other', '--text', 'x').status, 2);
  assert.equal(gh.call('ask', '7', '--run', 'other', ...question).status, 3);
  assert.deepEqual(gh.state().item.labels, ['in-progress']);
  assert.equal(gh.call('ask', '7', '--run', run, ...question).status, 0);
  assert.deepEqual(gh.state().item.labels, ['needs-human']);
  assert.match(gh.state().comments[1].body, /Needs a human: decision\.\*\* 301 or 410\?\n\nA\) 301/);
  refused(gh, /waits for a person/, '--force');
  assert.match(gh.call('list').text, /Waiting for a person:\n#7 Seven/);
  assert.equal(gh.call('answer', '7', '--text', 'A').status, 0);
  assert.match(gh.state().comments.at(-1).body, /Answered by a person:\*\* A/);
  assert.equal(gh.call('answer', '7', '--text', 'A').status, 3);
  assert.equal(gh.call('claim', '7').status, 0);
  refused(setup(t, { item: { labels: ['needs-human'], pull_request: {} } }), /waits for a person/);
});

test('a question that arrives during a claim or during the work stops the run', (t) => {
  const starting = setup(t, { asked: true });
  refused(starting, /waits for a person/);
  assert.deepEqual([starting.state().comments.length, starting.state().item.labels], [0, ['needs-human']]);
  const working = setup(t, { item: { labels: ['needs-human'] }, comments: [claimed('old')] });
  const beat = working.call('beat', '7', '--run', 'old');
  assert.deepEqual([beat.status, working.state().item.labels], [3, ['needs-human']]);
  assert.match(beat.text, /release your claim/);
  assert.equal(working.call('release', '7', '--run', 'old', '--outcome', 'x').status, 0);
});

test('without the question there is no label', (t) => {
  const gh = setup(t, { comments: [claimed('old')], fail: 'POST .*comments' });
  const { status, text } = gh.call('ask', '7', '--run', 'old', '--kind', 'access', '--text', 'x');
  assert.equal(status, 1);
  assert.match(text, /repeat the same call/);
  assert.deepEqual(gh.state().item.labels, []);
});

test('repeating a question or an answer that failed halfway does not post it twice', (t) => {
  const count = (gh, start) => gh.state().comments.filter(({ body }) => body.startsWith(start)).length;
  const gh = setup(t, { item: { labels: ['in-progress'] }, comments: [claimed('old')], fail: 'DELETE .*labels' });
  const ask = ['ask', '7', '--run', 'old', '--kind', 'access', '--text', 'Which server?'];
  assert.equal(gh.call(...ask).status, 1);
  gh.set({ fail: null });
  assert.equal(gh.call(...ask).status, 0);
  assert.equal(count(gh, '🙋 **Needs'), 1);
  gh.set({ fail: 'DELETE .*labels' });
  assert.equal(gh.call('answer', '7', '--text', 'The new one').status, 1);
  gh.set({ fail: null });
  assert.equal(gh.call('answer', '7', '--text', 'The new one').status, 0);
  assert.equal(count(gh, '🙋 **Answered'), 1);
  const { item, comments } = gh.state();
  gh.set({ item: { ...item, labels: ['needs-human'] }, comments: [...comments, { ...comments[0], id: 2000, body: 'And for the backup?' }] });
  assert.equal(gh.call('answer', '7', '--text', 'The new one').status, 0);
  assert.equal(count(gh, '🙋 **Answered'), 2, 'the same words answer a later question');
});

test('of two runs in the same second the older comment wins and the loser leaves nothing', (t) => {
  const loser = setup(t, { rival: claimed('rival', { id: 1 }) });
  refused(loser, /another run was faster: run rival/);
  assert.deepEqual([loser.state().comments.length, loser.state().item.labels], [1, []]);
  assert.equal(setup(t, { rival: claimed('rival', { id: 1e6 }) }).call('claim', '7').status, 0);
});

test('an abandoned claim can be taken over, a live one only with --force', (t) => {
  const old = setup(t, { item: { labels: ['in-progress'] }, comments: [claimed('old', { updated_at: ago(30) })] });
  refused(old, /looks abandoned/);
  assert.equal(old.call('claim', '7', '--take-over', 'old').status, 0);
  assert.match(old.state().comments[0].body, /Claim-State: withdrawn/);
  assert.equal(old.call('beat', '7', '--run', 'old').status, 3);

  const live = setup(t, { comments: [claimed('live')] });
  refused(live, /only a person/, '--take-over', 'live');
  refused(live, /no live claim of run gone/, '--take-over', 'gone');
  assert.equal(live.call('claim', '7', '--take-over', 'live', '--force').status, 0);
});

test('a sign of life that crosses a takeover does not bring the old claim back', (t) => {
  const fresh = claimed('new', { id: 9 });
  fresh.body += '\nClaim-Replaces: old';
  const gh = setup(t, { comments: [claimed('old')], takeover: fresh });
  const { status, text } = gh.call('beat', '7', '--run', 'old');
  assert.equal(status, 3, text);
  assert.match(gh.state().comments[0].body, /Claim-State: active/);
  assert.equal(gh.call('beat', '7', '--run', 'new').status, 0);
});

test('a sign of life that crosses the release does not bring the claim back', (t) => {
  const ended = claimed('x', { id: 9, body: '🤖 Released this claim: done\n\nClaim-Ended: old' });
  const gh = setup(t, { comments: [claimed('old')], takeover: ended });
  assert.equal(gh.call('beat', '7', '--run', 'old').status, 3);
  assert.match(gh.state().comments[0].body, /Claim-State: active/);
  assert.deepEqual(gh.state().item.labels, []);
  assert.equal(gh.call('check', '7').status, 0);
});

test('a sign of life that sets the label after the release takes it off again', (t) => {
  const ended = claimed('x', { id: 9, body: '🤖 Released this claim: done\n\nClaim-Ended: old' });
  const gh = setup(t, { comments: [claimed('old')], late: ended });
  assert.equal(gh.call('beat', '7', '--run', 'old').status, 3);
  assert.deepEqual(gh.state().item.labels, []);
  assert.equal(gh.call('check', '7').status, 0);
});

test('a release that crosses a takeover leaves the label of the new run', (t) => {
  const fresh = claimed('new', { id: 9 });
  fresh.body += '\nClaim-Replaces: old';
  const gh = setup(t, { item: { labels: ['in-progress'] }, comments: [claimed('old')], takeover: fresh });
  assert.equal(gh.call('release', '7', '--run', 'old', '--outcome', 'x').status, 0);
  assert.deepEqual(gh.state().item.labels, ['in-progress']);
  assert.equal(gh.call('beat', '7', '--run', 'new').status, 0);
});

test('a takeover that fails leaves the old claim, so it can be repeated', (t) => {
  const gh = setup(t, { comments: [claimed('old', { updated_at: ago(30) })], dropLabels: true });
  for (let attempt = 0; attempt < 2; attempt += 1) assert.equal(gh.call('claim', '7', '--take-over', 'old').status, 1);
  assert.deepEqual(gh.state().comments.map(({ body }) => /Claim-Run: old[\s\S]*active/.test(body)), [true]);
});

test('a claim whose answer got lost is removed by its run id', (t) => {
  const gh = setup(t, { lose: true });
  assert.equal(gh.call('claim', '7').status, 1);
  assert.equal(gh.state().comments.length, 0);
});

test('claims without a run id, a bare label and the lock of the om-* skills count', (t) => {
  refused(setup(t, { comments: [claimed('', { body: '🤖 Claiming this issue — starting `om-fix` run.' })] }), /comment-5/);
  const label = setup(t, { item: { labels: ['in-progress'] } });
  refused(label, /without a claim comment/);
  assert.equal(label.call('claim', '7', '--take-over', 'label').status, 0);
  refused(setup(t, { refs: ['refs/om-locks/issue-7'] }), /claim-reset/, '--force');
  assert.equal(setup(t, { refs: ['refs/om-locks/issue-70', 'refs/om-locks/pr-7'] }).call('claim', '7').status, 0);
});

test('a comment of an outsider reserves nothing', (t) => {
  const outside = { author_association: 'NONE' };
  const bot = { ...outside, user: { login: 'app[bot]', type: 'Bot' } };
  assert.equal(setup(t, { comments: [claimed('fake', outside)] }).call('claim', '7').status, 0);
  assert.equal(setup(t, { comments: [claimed('quote', { ...bot, body: `Review:\n\n${claimed('quote').body}` })] }).call('claim', '7').status, 0);
  refused(setup(t, { comments: [claimed('app', bot)] }), /run app/);
});

test('closed, epic, blocked, assigned and already solved issues are refused', (t) => {
  refused(setup(t, { item: { state: 'closed' } }), /closed/, '--force');
  refused(setup(t, { item: { sub_issues_summary: { total: 2 } } }), /epic/, '--force');
  const blockers = [{ state: 'open', html_url: 'url/6' }, { state: 'closed', html_url: 'url/5' }];
  refused(setup(t, { blockers }), /waits for url\/6$/m);
  assert.equal(setup(t, { blockers }).call('claim', '7', '--force').status, 0);
  refused(setup(t, { item: { labels: ['blocked'] } }), /"blocked" label/);
  refused(setup(t, { item: { assignees: [{ login: 'ann' }] } }), /assigned to ann/);
  assert.equal(setup(t, { item: { assignees: [{ login: 'me' }] } }).call('claim', '7').status, 0);
  const pull = (body, state = 'open', repo = 'o/r') => [{ event: 'cross-referenced', source: { issue: { pull_request: {}, state, body, html_url: `https://github.com/${repo}/pull/9` } } }];
  for (const body of ['Fixes #7', 'closes o/r#7', 'Resolves https://github.com/o/r/issues/7.']) refused(setup(t, { timeline: pull(body) }), /o\/r\/pull\/9/);
  refused(setup(t, { timeline: pull('Fixes o/r#7', 'open', 'a/b') }), /a\/b\/pull\/9/);
  for (const timeline of [pull('Fixes #70'), pull('See #7'), pull('Fixes #7', 'closed'), pull('Fixes #7, see o/r#7', 'open', 'a/b')]) assert.equal(setup(t, { timeline }).call('claim', '7').status, 0);
});

test('a claim that cannot be completed is withdrawn and reported as an error', (t) => {
  for (const problem of [{ dropLabels: true }, { fail: 'POST .*issues/7/labels' }]) {
    const gh = setup(t, problem);
    const { status, text } = gh.call('claim', '7');
    assert.equal(status, 1, text);
    assert.match(text, /not a claim/);
    assert.equal(gh.state().comments.length, 0);
  }
  assert.equal(setup(t, { fail: 'GET .*comments' }).call('claim', '7').status, 1);
});

test('a wrong call exits with 2', (t) => {
  const gh = setup(t);
  for (const args of [['claim'], ['claim', 'x'], ['beat', '7'], ['release', '7', '--run', 'a'], ['list', '7'], ['claim', '7', '--what']]) {
    assert.equal(gh.call(...args).status, 2, args.join(' '));
  }
});
