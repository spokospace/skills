// A stand-in for `gh api` used by the tests: keeps repositories in the JSON file named by FAKE_GH_STATE.
// Shape: { fail: [regex], log: ["POST path"], repos: { "o/r": { labels: [name], issues: [{ number, title, ... }] } } }
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.env.FAKE_GH_STATE;
const state = JSON.parse(readFileSync(file, 'utf8'));
const [, , method, rawPath] = process.argv.slice(2);
const [path, query = ''] = rawPath.split('?');
const data = process.argv.includes('--input') ? JSON.parse(readFileSync(0, 'utf8')) : null;

const finish = (value) => {
  writeFileSync(file, JSON.stringify(state));
  if (value !== undefined) console.log(JSON.stringify(value));
  process.exit(0);
};
const fail = (status) => {
  writeFileSync(file, JSON.stringify(state));
  console.error(`gh: HTTP ${status}`);
  process.exit(1);
};

if (method !== 'GET') state.log.push(`${method} ${path}`);
if (state.fail?.some((pattern) => new RegExp(pattern).test(`${method} ${path} ${data?.issue_id ?? ''}`))) fail(403);
const [, home, rest] = path.match(/^repos\/([^/]+\/[^/]+)\/(.*)$/);
const repo = state.repos[home];
if (!repo) fail(404);

const all = Object.entries(state.repos).flatMap(([name, { issues }]) => issues.map((issue) => ({ name, issue })));
const byId = (id) => all.find(({ issue }) => issue.id === id);
const view = ({ name, issue }) => ({
  ...issue,
  body: issue.body ?? null,
  labels: issue.labels.map((label) => ({ name: label })),
  html_url: `https://github.com/${name}/issues/${issue.number}`,
  sub_issues_summary: {
    total: issue.children?.length ?? 0,
    completed: (issue.children ?? []).filter((id) => byId(id).issue.state === 'closed').length,
  },
  issue_dependencies_summary: {
    total_blocked_by: issue.blockedBy?.length ?? 0,
    total_blocking: all.filter((other) => other.issue.blockedBy?.includes(issue.id)).length,
  },
});
const page = (items) => {
  const number = Number(new URLSearchParams(query).get('page') ?? 1);
  return items.slice((number - 1) * 100, number * 100);
};

if (rest === 'labels') {
  if (method === 'GET') finish(page(repo.labels.map((name) => ({ name }))));
  repo.labels.push(data.name);
  finish(data);
}
if (rest === 'issues') {
  if (method === 'GET') finish(page(repo.issues.filter((issue) => issue.state === 'open').map((issue) => view({ name: home, issue }))));
  const number = 1 + Math.max(0, ...repo.issues.map((issue) => issue.number));
  // state.noLabels: an account without triage access, GitHub drops the labels without an error.
  const issue = { number, id: number * 1000, state: 'open', ...data, labels: state.noLabels ? [] : data.labels };
  repo.issues.push(issue);
  finish(view({ name: home, issue }));
}
const [, number, sub = ''] = rest.match(/^issues\/(\d+)\/?(.*)$/);
const issue = repo.issues.find((one) => one.number === Number(number));
if (!issue) fail(404);
if (!sub) {
  if (method === 'PATCH') Object.assign(issue, data);
  finish(view({ name: home, issue }));
}
if (sub === 'labels') {
  issue.labels = [...new Set([...issue.labels, ...data.labels])];
  finish(issue.labels.map((name) => ({ name })));
}
if (sub.startsWith('labels/')) {
  issue.labels = issue.labels.filter((label) => label !== decodeURIComponent(sub.slice(7)));
  finish([]);
}
if (sub === 'dependencies/blocking') finish(page(all.filter((other) => other.issue.blockedBy?.includes(issue.id)).map(view)));
const [field, key] = sub === 'sub_issues' ? ['children', 'sub_issue_id'] : ['blockedBy', 'issue_id'];
issue[field] ??= [];
if (method === 'GET') finish(page(issue[field].map(byId).map(view)));
if (!byId(data[key])) fail(422);
issue[field].push(data[key]);
finish({});
