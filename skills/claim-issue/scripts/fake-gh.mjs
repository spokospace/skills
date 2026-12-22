// A stand-in for `gh api` used by the tests: keeps one repository, o/r, in the JSON file named by FAKE_GH_STATE.
// `asked` puts the needs-human label on together with the next posted comment. `late` is a comment that appears just before the label is set. `lose` saves a posted comment but fails the call. `takeover` is a comment that appears just before a comment is changed.
// `rival` is a comment of another run that appears together with the next posted one: id 1 is older, id 1e6 newer.
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.env.FAKE_GH_STATE;
const state = JSON.parse(readFileSync(file, 'utf8'));
const [, , method, rawPath] = process.argv.slice(2);
const [path, query = ''] = rawPath.split('?');
const data = process.argv.includes('--input') ? JSON.parse(readFileSync(0, 'utf8')) : null;
const end = (code, value) => {
  writeFileSync(file, JSON.stringify(state));
  if (code) console.error(`gh: HTTP ${value}`);
  else if (value !== undefined) console.log(JSON.stringify(value));
  process.exit(code);
};
if (state.fail && new RegExp(state.fail).test(`${method} ${path}`)) end(1, 403);
if (path === 'user') end(0, { login: 'me' });

const rest = path.replace('repos/o/r/', '');
const page = (items) => {
  const number = Number(new URLSearchParams(query).get('page') ?? 1);
  return items.slice((number - 1) * 100, number * 100);
};
const now = new Date().toISOString();
const { item } = state;
const view = () => ({ ...item, labels: item.labels.map((name) => ({ name })) });

if (rest.startsWith('git/matching-refs/')) end(0, state.refs.filter((ref) => ref.startsWith(`refs/${rest.slice(18)}`)).map((ref) => ({ ref })));
if (rest === 'labels') end(0, state.labels.push(data.name) && data);
if (rest.startsWith('labels/')) end(...(state.labels.includes(rest.slice(7)) ? [0, {}] : [1, 404]));
if (rest === 'issues') end(0, page(item.labels.includes(new URLSearchParams(query).get('labels')) ? [view()] : []));
const comment = rest.match(/^issues\/comments\/(\d+)$/);
if (comment) {
  const index = state.comments.findIndex(({ id }) => id === Number(comment[1]));
  if (method === 'PATCH' && state.takeover) state.comments.push(state.takeover);
  delete state.takeover;
  if (method === 'DELETE') state.comments.splice(index, 1);
  else Object.assign(state.comments[index], data, { updated_at: now });
  end(0, {});
}
const sub = rest.replace(/^issues\/\d+\/?/, '');
if (!sub) end(0, view());
if (sub === 'comments' && method === 'POST') {
  const mine = { id: 1000 + state.comments.length, user: { login: 'me' }, author_association: 'OWNER', updated_at: now, html_url: 'url', ...data };
  state.comments.push(mine, ...(state.rival ? [{ ...mine, ...state.rival }] : []));
  if (state.asked) item.labels.push('needs-human');
  end(...(state.lose ? [1, 502] : [0, mine]));
}
if (sub === 'comments') end(0, page(state.comments));
if (sub === 'labels') {
  if (state.late) state.comments.push(state.late);
  delete state.late;
  if (!state.dropLabels) item.labels = [...new Set([...item.labels, ...data.labels])];
  end(0, view().labels);
}
if (sub.startsWith('labels/')) end(0, (item.labels = item.labels.filter((name) => name !== sub.slice(7))));
if (sub === 'dependencies/blocked_by') end(0, page(state.blockers));
if (sub === 'timeline') end(0, page(state.timeline));
end(1, 404);
