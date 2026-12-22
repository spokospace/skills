#!/usr/bin/env node
// Reserves a GitHub issue or pull request for one agent run, so that parallel sessions do not do the same work.
// Usage: node claim.mjs claim <number> --repo <owner/name> [--agent <name>] [--branch <name>] [--take-over <run id>] [--force]
//        node claim.mjs check <number> --repo <owner/name>
//        node claim.mjs beat <number> --repo <owner/name> --run <run id>
//        node claim.mjs release <number> --repo <owner/name> --run <run id> --outcome <text>
//        node claim.mjs ask <number> --repo <owner/name> --run <run id> --kind decision|access|payment|approval|information --text <question>
//        node claim.mjs answer <number> --repo <owner/name> --text <what the person said>
//        node claim.mjs list --repo <owner/name>
// Exit 0 = yours, free or done; 1 = GitHub error, the claim failed; 2 = wrong call; 3 = do not start or stop working.
// Talks to GitHub only through `gh api` (REST), which also works where GraphQL is refused.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';

const LABEL = 'in-progress';
const HUMAN = 'needs-human';
const LABELS = {
  [LABEL]: { color: 'c5def5', description: 'An agent is working on this' },
  [HUMAN]: { color: 'd93f0b', description: 'Waits for a person: a decision, access, payment or approval' },
};
const WAITS = `it waits for a person ("${HUMAN}"): the question is in its comments or under "Open questions"`;
const KINDS = ['decision', 'access', 'payment', 'approval', 'information'];
const STALE_HOURS = 24;
// Outsiders can comment on a public repository; only these can reserve work in it.
const TRUSTED = ['OWNER', 'MEMBER', 'COLLABORATOR'];
/** The tests put a stand-in for gh in CLAIM_ISSUE_GH. */
const FAKE = process.env.CLAIM_ISSUE_GH;

class GitHubError extends Error {}
class Taken extends Error {}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, FAKE ? 1 : ms);

function api(method, path, data) {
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

const hasLabel = (item, name) => item.labels.some((label) => label.name.toLowerCase() === name);
const field = (body, name) => body.match(new RegExp(`^${name}: (.+?)\\r?$`, 'm'))?.[1];
const hoursSince = (date) => (Date.now() - Date.parse(date)) / 3.6e6;
const oneLine = (text) => text.replace(/[\s`]+/g, ' ').trim();

// ---------------------------------------------------------------- Claims

/**
 * The live claims, oldest first. The fields are those of the om-* skills, so both sides see each other;
 * a claim comment from before those fields existed counts too, under the name "comment-<id>".
 * Apps count although GitHub gives them no association: only the owner can install one. The first line has to be
 * that of a claim, so a review bot that quotes one reserves nothing.
 * The end of a claim is stated in another comment: that of the run that took over, or that of the release. What the
 * claim comment says is not enough, a late sign of life may write "active" into it again.
 */
function claims(repo, number) {
  const trusted = list(`repos/${repo}/issues/${number}/comments`)
    .filter(({ body, user, author_association: role }) => body && (TRUSTED.includes(role) || user?.type === 'Bot'));
  const ended = new Set(trusted.map(({ body }) => (/^🤖 (?:Claiming|Released) this /.test(body) ? field(body, 'Claim-Replaces') ?? field(body, 'Claim-Ended') : null)));
  return trusted.filter(({ body }) => /^🤖 Claiming this /.test(body))
    .map(({ id, body, user, updated_at: seen }) => ({
      id, body, seen,
      state: field(body, 'Claim-State') ?? 'active',
      run: field(body, 'Claim-Run') ?? `comment-${id}`,
      agent: field(body, 'Claim-Agent') ?? user.login,
      branch: field(body, 'Claim-Branch'),
      stale: hoursSince(seen) > STALE_HOURS,
    }))
    .filter(({ state, run }) => state === 'active' && !ended.has(run))
    .sort((a, b) => a.id - b.id);
}

const describe = (claim) => `run ${claim.run} (${claim.agent}${claim.branch ? `, branch ${claim.branch}` : ''}), `
  + `last sign of life ${Math.floor(hoursSince(claim.seen))} h ago${claim.stale ? ', looks abandoned' : ''}`;

/** The atomic lock of the om-* skills. It belongs to them: seen here, never created or removed. */
function omLock(repo, number, isPull) {
  const ref = `refs/om-locks/${isPull ? 'pr' : 'issue'}-${number}`;
  return api('GET', `repos/${repo}/git/matching-refs/${ref.slice(5)}`).some((one) => one.ref === ref) ? ref : null;
}

/** Reasons not to start that have nothing to do with a claim comment. `soft` ones give way to --force. */
function obstacles(repo, number, item) {
  const found = [];
  const me = api('GET', 'user').login;
  if (item.state !== 'open') found.push({ text: 'it is closed' });
  if (hasLabel(item, HUMAN)) found.push({ text: WAITS });
  const lock = omLock(repo, number, Boolean(item.pull_request));
  if (lock) found.push({ text: `an om-* skill holds ${lock}; a stalled one is retired by a person with the "claim-reset" label` });
  const others = item.assignees.filter(({ login }) => login !== me).map(({ login }) => login);
  if (others.length) found.push({ soft: true, text: `it is assigned to ${others.join(', ')}` });
  if (item.pull_request) return found;

  if (item.sub_issues_summary?.total || hasLabel(item, 'epic')) found.push({ text: 'it is an epic: take one of its open sub-issues' });
  const open = list(`repos/${repo}/issues/${number}/dependencies/blocked_by`).filter(({ state }) => state === 'open');
  if (open.length) found.push({ soft: true, text: `it waits for ${open.map((one) => one.html_url).join(', ')}` });
  else if (hasLabel(item, 'blocked')) found.push({ soft: true, text: 'it has the "blocked" label' });

  // A bare "#7" means the repository of the pull request, which can be another one.
  const closes = (pull) => new RegExp(`\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\\s+(?:${repo}#|https://github\\.com/${repo}/issues/${
    pull.html_url.toLowerCase().startsWith(`https://github.com/${repo}/pull/`.toLowerCase()) ? '|#' : ''})${number}\\b`, 'i').test(pull.body ?? '');
  const pulls = list(`repos/${repo}/issues/${number}/timeline`)
    .filter(({ event }) => event === 'cross-referenced')
    .map(({ source }) => source?.issue)
    .filter((one) => one?.pull_request && one.state === 'open' && closes(one));
  const urls = [...new Set(pulls.map((one) => one.html_url))];
  if (urls.length) found.push({ soft: true, text: `an open pull request already closes it: ${urls.join(', ')} (to continue that work, claim the pull request)` });
  return found;
}

// ---------------------------------------------------------------- Commands

function setLabel(repo, number, name = LABEL) {
  try {
    api('GET', `repos/${repo}/labels/${name}`);
  } catch {
    try {
      api('POST', `repos/${repo}/labels`, { name, ...LABELS[name] });
    } catch { /* Another run created it a moment ago, or there is no right to: the next call tells. */ }
  }
  const labels = api('POST', `repos/${repo}/issues/${number}/labels`, { labels: [name] });
  // Without triage access GitHub drops labels and reports success.
  if (!hasLabel({ labels }, name)) throw new GitHubError(`GitHub did not set the "${name}" label`);
}

function dropLabel(repo, number, name = LABEL) {
  if (hasLabel(api('GET', `repos/${repo}/issues/${number}`), name)) api('DELETE', `repos/${repo}/issues/${number}/labels/${name}`);
}

/** Rewrites the state of a claim comment and says why below it. */
function close(repo, claim, state, note) {
  const body = field(claim.body, 'Claim-State')
    ? claim.body.replace(/^Claim-State: .*$/m, `Claim-State: ${state}`)
    : `${claim.body}\n\nClaim-State: ${state}`;
  api('PATCH', `repos/${repo}/issues/comments/${claim.id}`, { body: `${body}\n\n${note}` });
}

function claim(repo, number, { agent = 'an agent', branch, 'take-over': target, force }) {
  const path = `repos/${repo}/issues/${number}`;
  const item = api('GET', path);
  const stop = obstacles(repo, number, item).filter(({ soft }) => !(soft && force));
  if (stop.length) throw new Taken(stop.map(({ text }) => text).join('\n'));

  const before = claims(repo, number);
  const old = before.find(({ run }) => run === target);
  if (target && target !== 'label' && !old) throw new Taken(`there is no live claim of run ${target} any more; run check again`);
  if (old && !old.stale && !force) throw new Taken(`${describe(old)}\nIt is younger than ${STALE_HOURS} h: only a person can decide to take it over (--force)`);
  const rival = before.find((one) => one !== old);
  if (rival) throw new Taken(describe(rival));
  if (!before.length && hasLabel(item, LABEL) && target !== 'label') {
    throw new Taken(`it has the "${LABEL}" label without a claim comment: a person or an older tool works on it.\nWhen somebody confirms that nobody does: --take-over label`);
  }

  const run = randomUUID();
  const actor = api('GET', 'user').login;
  const body = [
    `🤖 Claiming this ${item.pull_request ? 'PR' : 'issue'} — starting \`claim-issue\` run. Started: ${new Date().toISOString()}.`,
    '',
    `Claim-Run: ${run}`,
    `Claim-Actor: ${actor}`,
    `Claim-Agent: ${oneLine(agent)}`,
    ...(branch ? [`Claim-Branch: ${oneLine(branch)}`] : []),
    ...(old ? [`Claim-Replaces: ${old.run}`] : []),
    'Claim-State: active',
  ].join('\n');
  let mine;
  try {
    mine = api('POST', `${path}/comments`, { body });
    // Two runs can pass the checks above in the same second. Each has posted by now, and the older comment wins.
    // The second look covers a comment or a lock that GitHub showed late.
    for (let look = 0; look < 2; look += 1) {
      sleep(2000);
      const live = claims(repo, number);
      if (!live.some(({ id }) => id === mine.id)) throw new GitHubError('GitHub does not show the claim comment yet, try again in a minute');
      if (live[0].id !== mine.id) throw new Taken(`another run was faster: ${describe(live[0])}`);
      const lock = omLock(repo, number, Boolean(item.pull_request));
      if (lock) throw new Taken(`an om-* skill was faster and holds ${lock}`);
      if (hasLabel(api('GET', path), HUMAN)) throw new Taken(WAITS); // the run before asked in between
    }
    setLabel(repo, number);
  } catch (error) {
    // GitHub may have saved the comment although its answer got lost, so the run id decides. Without the comment
    // the claim it was to replace is live again, and the same takeover can be repeated.
    try {
      mine ??= claims(repo, number).find((one) => one.run === run);
      if (mine) api('DELETE', `repos/${repo}/issues/comments/${mine.id}`);
    } catch (failed) {
      error.message += `\nA comment with "Claim-Run: ${run}" may still be on ${repo}#${number}; remove it before you try again: ${failed.message}`;
    }
    throw error;
  }
  if (old) {
    try {
      close(repo, old, 'withdrawn', `Taken over by run ${run}.`);
    } catch { /* Only for people and the om-* skills: the new comment already ends the old claim. */ }
  }
  console.log(`Claimed ${repo}#${number}\nRun: ${run}`);
}

/** The claim of this run, as long as it is the oldest live one. */
function own(repo, number, run) {
  const [first] = claims(repo, number);
  if (first?.run === run) return first;
  throw new Taken(`run ${run} no longer holds it. ${first ? `Now: ${describe(first)}` : 'Nobody does: claim it again before going on'}`);
}

function beat(repo, number, run) {
  const mine = own(repo, number, run);
  const now = `Last sign of life: ${new Date().toISOString()}`;
  const body = /^Last sign of life: .*$/m.test(mine.body) ? mine.body.replace(/^Last sign of life: .*$/m, now) : `${mine.body}\n\n${now}`;
  api('PATCH', `repos/${repo}/issues/comments/${mine.id}`, { body });
  own(repo, number, run); // somebody may have taken it over in between
  if (hasLabel(api('GET', `repos/${repo}/issues/${number}`), HUMAN)) throw new Taken(`${WAITS}\nStop, and release your claim`);
  setLabel(repo, number);
  // Or it was released in between: then the label just set belongs to nobody, unless a new run claims it right now.
  if (!claims(repo, number).length) {
    dropLabel(repo, number);
    if (claims(repo, number).length) setLabel(repo, number);
  }
  own(repo, number, run);
  console.log(`Still yours: ${repo}#${number}`);
}

function release(repo, number, run, outcome) {
  const mine = own(repo, number, run);
  // The comments go last: a run that dies in between still holds the claim instead of leaving a label nobody owns.
  dropLabel(repo, number);
  api('POST', `repos/${repo}/issues/${number}/comments`, { body: `🤖 Released this claim: ${oneLine(outcome)}\n\nClaim-Ended: ${run}` });
  close(repo, mine, 'released', `Released ${new Date().toISOString()}.`);
  if (claims(repo, number).length) setLabel(repo, number); // of a run that took over in the same moment
  console.log(`Released ${repo}#${number}`);
}

/** Hands the work to a person. The claim ends last: a run that dies in between still holds it and can repeat the call. */
function ask(repo, number, run, kind, text) {
  own(repo, number, run);
  const mark = `<!-- claim-issue:ask ${run} -->`;
  if (!list(`repos/${repo}/issues/${number}/comments`).some(({ body }) => body?.endsWith(mark))) {
    api('POST', `repos/${repo}/issues/${number}/comments`, { body: `🙋 **Needs a human: ${kind}.** ${text.trim()}\n\n${mark}` });
  }
  setLabel(repo, number, HUMAN); // after the question: the label alone would stop everybody without saying why
  release(repo, number, run, `waits for a person (${kind})`);
}

/** The answer goes first: without it the next run would find neither the label nor what was decided. */
function answer(repo, number, text) {
  if (!hasLabel(api('GET', `repos/${repo}/issues/${number}`), HUMAN)) throw new Taken(`it has no "${HUMAN}" label: nothing waits for an answer`);
  const body = `🙋 **Answered by a person:** ${text.trim()}`;
  // The same answer as the last comment means a call that failed before it could remove the label. Anything written
  // after it, also a new question typed by hand, makes this a new answer.
  const last = list(`repos/${repo}/issues/${number}/comments`).at(-1);
  if (last?.body !== body) api('POST', `repos/${repo}/issues/${number}/comments`, { body });
  dropLabel(repo, number, HUMAN);
  console.log(`Answered: ${repo}#${number}`);
}

function check(repo, number) {
  const item = api('GET', `repos/${repo}/issues/${number}`);
  const live = claims(repo, number);
  const reasons = [...obstacles(repo, number, item).map(({ text }) => text), ...live.map(describe)];
  if (!live.length && hasLabel(item, LABEL)) reasons.push(`it has the "${LABEL}" label without a claim comment`);
  if (reasons.length) throw new Taken(reasons.join('\n'));
  console.log(`Free: ${repo}#${number} ${item.title}`);
}

function listClaims(repo) {
  const items = list(`repos/${repo}/issues?state=open&labels=${LABEL}`);
  for (const item of items) {
    const [first] = claims(repo, item.number);
    const lock = first ? null : omLock(repo, item.number, Boolean(item.pull_request));
    console.log(`#${item.number} ${item.title}\n  ${first ? describe(first) : lock ?? 'label without a claim'}`);
  }
  if (!items.length) console.log('Nobody is working on anything');
  const waiting = list(`repos/${repo}/issues?state=open&labels=${HUMAN}`);
  if (waiting.length) console.log(`\nWaiting for a person:\n${waiting.map((item) => `#${item.number} ${item.title}`).join('\n')}`);
}

// ---------------------------------------------------------------- Call

const usage = (message) => {
  console.error(`${message}\nUsage: claim.mjs claim|check|beat|release <number> --repo <owner/name> [--run <run id>] [--outcome <text>] | ask <number> … --run <run id> --kind ${KINDS.join('|')} --text <question> | answer <number> … --text <answer> | list --repo <owner/name>`);
  process.exit(2);
};
let call;
try {
  call = parseArgs({
    allowPositionals: true,
    options: {
      ...Object.fromEntries(['repo', 'agent', 'branch', 'run', 'outcome', 'kind', 'text', 'take-over'].map((name) => [name, { type: 'string' }])),
      force: { type: 'boolean' },
    },
  });
} catch (error) {
  usage(error.message);
}
const { values, positionals: [command, number, ...extra] } = call;
const { repo, run, outcome, kind, text } = values;
if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) usage('--repo <owner/name> is missing');
if (extra.length || (command === 'list' ? number : !/^\d+$/.test(number ?? ''))) usage('Wrong call');
try {
  if (command === 'claim') claim(repo, number, values);
  else if (command === 'check') check(repo, number);
  else if (command === 'beat' && run) beat(repo, number, run);
  else if (command === 'release' && run && outcome) release(repo, number, run, outcome);
  else if (command === 'ask' && run && KINDS.includes(kind) && text?.trim()) ask(repo, number, run, kind, text);
  else if (command === 'answer' && text?.trim()) answer(repo, number, text);
  else if (command === 'list') listClaims(repo);
  else usage('Wrong call');
} catch (error) {
  if (error instanceof Taken) console.log(`Do not work on ${repo}#${number}:\n${error.message.replace(/^/gm, '  - ')}`);
  else if (error instanceof GitHubError) console.error(`Error: ${error.message}\n${['ask', 'answer', 'release'].includes(command) ? 'Not finished: repeat the same call.' : 'This is not a claim: do not start.'}`);
  else throw error;
  process.exit(error instanceof Taken ? 3 : 1);
}
