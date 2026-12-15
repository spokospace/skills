// Run: node --test "skills/**/*.test.mjs"
// diff.mjs on prepared runs: identical pictures, so only the axe and layout comparison decides. Needs the
// qa-screenshots runtime (pngjs and pixelmatch; `sh qa.sh shots` installs it on first use) in $QA_HOME or
// $HOME/.cache/qa-screenshots. Without it the tests are skipped and say so.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const runtime = join(process.env.QA_HOME ?? join(homedir(), '.cache/qa-screenshots'), 'node_modules');
const skip = existsSync(join(runtime, 'pngjs')) ? false : `qa-screenshots runtime is not installed in ${dirname(runtime)}`;

let root;
let png;
before(() => {
  if (skip) return;
  root = mkdtempSync(join(tmpdir(), 'qa-diff-'));
  copyFileSync(join(here, 'diff.mjs'), join(root, 'diff.mjs'));
  symlinkSync(runtime, join(root, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const { PNG } = createRequire(join(runtime, 'x.js'))('pngjs');
  const image = new PNG({ width: 8, height: 8 });
  image.data.fill(200);
  png = PNG.sync.write(image);
});
after(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

const URL_OF = (host) => `http://${host}/prices/`;
const finding = (check, key, extra = {}) => ({ check, key, where: 'table.prices', detail: `${check} detail`, severity: 'medium', ...extra });

/** Writes one run: pictures at the widths, axe and meta files, and -checks.json unless `checks` is null. */
function run(dir, tag, { checks, host = 'localhost:4321' }) {
  for (const width of [320, 1440]) writeFileSync(join(dir, `${tag}-prices-${width}.png`), png);
  writeFileSync(join(dir, `${tag}-meta.json`), JSON.stringify({ pages: { [URL_OF(host)]: { slug: 'prices', widths: { 320: { focus: null }, 1440: { focus: null } } } } }));
  writeFileSync(join(dir, `${tag}-axe.json`), JSON.stringify({ [URL_OF(host)]: [] }));
  if (checks) writeFileSync(join(dir, `${tag}-checks.json`), JSON.stringify({ version: 1, pages: { [URL_OF(host)]: { slug: 'prices', widths: checks } } }));
}
function diff(name, beforeChecks, afterChecks) {
  const dir = join(root, name);
  mkdirSync(dir);
  run(dir, 'before', { checks: beforeChecks });
  run(dir, 'after', { checks: afterChecks, host: 'example.test' }); // pages pair by path, never by host
  const result = spawnSync(process.execPath, [join(root, 'diff.mjs'), dir], { encoding: 'utf8' });
  return { code: result.status, report: readFileSync(join(dir, 'qa-diff-before-after.md'), 'utf8'), output: result.stdout + result.stderr };
}
const width = (findings, axe = []) => ({ findings, axe, contrast: { undecided: 0, measured: 0, failed: 0, decorative: 0, unmeasured: 0, skipped: 0 } });
const row = (report, status, check) => report.split('\n').find((line) => line.startsWith(`| ${status} |`) && line.includes(`| ${check} |`));

test('new and worse layout findings count; ones already there and fixed ones are listed only', { skip }, () => {
  const { code, report, output } = diff('mixed', {
    320: width([finding('table-wide', 'Prices', { metric: 2.5, worse: 'up' }), finding('small-text', 'page', { metric: 3, worse: 'up' }), finding('text-cut', 'Old footer')]),
    1440: width([]),
  }, {
    320: width([finding('table-wide', 'Prices', { metric: 3.2, worse: 'up' }), finding('text-cut', 'Old footer'), finding('table-headers-hidden', 'Prices', { severity: 'high' })], ['target-size: 2']),
    1440: width([finding('table-headers-hidden', 'Prices', { severity: 'high' })]),
  });
  assert.equal(code, 1, output);
  assert.match(row(report, 'new', 'table-headers-hidden'), /\| 320, 1440 \|$/, report); // folded over the widths
  assert.match(row(report, 'worse', 'table-wide'), /\(before: 2\.5\)/, report);
  assert.ok(row(report, 'already there', 'text-cut'), report);
  assert.ok(row(report, 'fixed', 'small-text'), report);
  assert.match(report, /\| \/prices\/ \| 320 \| 0 \| 1 \| target-size: 0 → 2 \|/);
  // 2 layout rows (new, worse) and 1 axe row; the pictures are identical.
  assert.match(report, /Result: 3 finding\(s\)/);
});

test('the same findings before and after: nothing to report', { skip }, () => {
  const same = { 320: width([finding('table-wide', 'Prices', { metric: 2.5, worse: 'up' })]), 1440: width([]) };
  const { code, report, output } = diff('same', same, same);
  assert.equal(code, 0, output);
  assert.match(report, /Result: no change outside FOCUS, no new axe violations, no new layout findings\./);
});

test('evidence from before the layout checks: compared as before, and the report says what was not', { skip }, () => {
  const { code, report, output } = diff('legacy', null, { 320: width([finding('table-wide', 'Prices', { metric: 9, worse: 'up' })]), 1440: width([]) });
  assert.equal(code, 0, output);
  assert.match(report, /Not compared: before-checks\.json missing/);
  assert.match(report, /axe: WCAG 2\.0\/2\.1 A\+AA at 1440 px\./);
});

test('a key that repeats on a page is paired one to one: a second copy is new, a removed copy is fixed', { skip }, () => {
  const two = (where, metric) => finding('table-wide', 'Plan', { where, metric, worse: 'up' });
  const { code, report, output } = diff('repeated', {
    320: width([two('table.a', 2.5)]),
    1440: width([two('table.a', 2), two('table.b', 2)]),
  }, {
    320: width([two('table.a', 2.5), two('table.b', 3)]),
    1440: width([two('table.a', 2)]),
  });
  assert.equal(code, 1, output);
  assert.match(row(report, 'new', 'table-wide'), /table\.b .*\| 320 \|$/, report);
  assert.match(row(report, 'already there', 'table-wide'), /\| 320, 1440 \|$/, report); // each width once
  assert.match(row(report, 'fixed', 'table-wide'), /table\.b .*\| 1440 \|$/, report);
  assert.match(report, /Result: 1 finding\(s\)/);
});

test('old findings are capped in the report, new ones never are', { skip }, () => {
  const many = (n, prefix) => Array.from({ length: n }, (_, i) => finding('text-cut', `${prefix} ${i}`));
  const { code, report, output } = diff('capped', { 320: width(many(45, 'Old')), 1440: width([]) }, { 320: width([...many(45, 'Old'), ...many(45, 'New')]), 1440: width([]) });
  assert.equal(code, 1, output);
  const lines = report.split('\n');
  assert.equal(lines.filter((l) => l.startsWith('| new |')).length, 45);
  assert.equal(lines.filter((l) => l.startsWith('| already there |')).length, 40);
  assert.match(report, /And 5 more "already there" row\(s\)/);
});
