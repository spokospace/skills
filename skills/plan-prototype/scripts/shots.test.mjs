// Run: node --test skills/plan-prototype/scripts/
// shots.mjs against a stand-in for qa-screenshots that writes the files the real one writes, without a browser.
// When qa-screenshots changes its file names or its JSON, this is the test to update together with shots.mjs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { shotNames } from './revision.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), 'shots.mjs');
// qa.sh shots <out> <tag> <url>...: a picture per url and width (and its first screen with QA_FOLD), meta and axe.
const STAND_IN = `
import { writeFileSync } from 'node:fs';
const [, , , out, tag, ...urls] = process.argv;
if (process.env.QA_WIDTHS !== '375,768,1440') { console.error('QA_WIDTHS is ' + process.env.QA_WIDTHS); process.exit(3); }
const pages = {}, axe = {};
urls.forEach((url, index) => {
  const slug = 'page' + index;
  pages[url] = index >= Number(process.env.FAKE_BROKEN_FROM ?? Infinity) ? {} : { slug, widths: { 375: { height: 900 + index }, 768: { height: 800 }, 1440: { height: 700 } } };
  axe[url] = index ? [] : ['color-contrast: 2'];
  for (const width of [375, 768, 1440]) {
    writeFileSync(out + '/' + tag + '-' + slug + '-' + width + '.png', url);
    if (process.env.QA_FOLD) writeFileSync(out + '/' + tag + '-' + slug + '-' + width + '-fold.png', url);
  }
});
writeFileSync(out + '/' + tag + '-meta.json', JSON.stringify({ pages }));
writeFileSync(out + '/' + tag + '-axe.json', JSON.stringify(axe));
`;

/** Runs shots.mjs on a revision with two variants and one extra screen (states "on" and "off"). */
function shots(environment = {}, { states = 'typical, empty', extra = 'other-screen' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'shots-'));
  const dir = join(root, 'revision-001');
  mkdirSync(join(dir, 'shots'), { recursive: true });
  for (const name of ['variant-a.html', 'variant-b.html']) writeFileSync(join(dir, name), '<html></html>');
  writeFileSync(join(dir, `${extra}.html`), '<a href="?state=on">on</a><a href="?state=off">off</a>');
  writeFileSync(join(dir, 'README.md'), `States: ${states}\n`);
  writeFileSync(join(dir, 'shots/variant-z-gone-1440.png'), 'from an earlier run');
  writeFileSync(join(root, 'stand-in.mjs'), STAND_IN);
  writeFileSync(join(root, 'qa.sh'), 'exec node "$(dirname "$0")/stand-in.mjs" "$@"\n');
  const run = spawnSync(process.execPath, [script, dir], { encoding: 'utf8', env: { ...process.env, QA_SCREENSHOTS: join(root, 'qa.sh'), ...environment } });
  const files = readdirSync(join(dir, 'shots')).sort();
  const report = existsSync(join(dir, 'shots/report.json')) ? JSON.parse(readFileSync(join(dir, 'shots/report.json'), 'utf8')) : null;
  rmSync(root, { recursive: true, force: true });
  return { code: run.status, out: run.stdout + run.stderr, files, report };
}

test('the pictures get readable names, the report has heights and axe, old pictures go', () => {
  const { code, out, files, report } = shots();
  assert.equal(code, 0, out);
  const extra = [{ name: 'other-screen', states: ['on', 'off'] }];
  assert.deepEqual(files, ['report.json', ...shotNames(['variant-a', 'variant-b'], ['typical', 'empty'], extra)].sort());
  assert.ok(files.includes('other-screen-on-1440-fold.png') && files.includes('other-screen-off-1440.png'), files.join(' '));
  assert.deepEqual(report['variant-a'].typical, { height: { 375: 900, 768: 800, 1440: 700 }, axe: ['color-contrast: 2'] });
  assert.deepEqual(report['variant-b'].empty, { height: { 375: 903, 768: 800, 1440: 700 }, axe: [] });
  assert.deepEqual(Object.keys(report['other-screen']), ['on', 'off']);
});

test('a changed qa-screenshots output is named, and shots/ stays as it was', () => {
  const { code, out, files } = shots({ FAKE_BROKEN_FROM: '0' });
  assert.equal(code, 1, out);
  assert.match(out, /qa-screenshots wrote no entry for variant-a, state typical/);
  assert.deepEqual(files, ['variant-z-gone-1440.png']);
  // The last of the six pages fails: the five before it are not written either.
  const late = shots({ FAKE_BROKEN_FROM: '5' });
  assert.equal(late.code, 1, late.out);
  assert.match(late.out, /qa-screenshots wrote no entry for other-screen, state off/);
  assert.deepEqual(late.files, ['variant-z-gone-1440.png']);
});

test('a name that cannot be a file of its own stops the run before the browser', () => {
  const path = shots({}, { states: 'typical, ../../victim' });
  assert.equal(path.code, 2, path.out);
  assert.match(path.out, /the state "\.\.\/\.\.\/victim" is not a kebab-case word/);
  assert.deepEqual(path.files, ['variant-z-gone-1440.png']);
  const shared = shots({}, { states: 'typical, other-on', extra: 'variant-a-other' });
  assert.equal(shared.code, 2, shared.out);
  assert.match(shared.out, /two pages share the screenshot shots\/variant-a-other-on-1440\.png/);
});

test('without qa-screenshots it says where it looked', () => {
  const { code, out } = shots({ QA_SCREENSHOTS: join(tmpdir(), 'no-such-qa.sh') });
  assert.equal(code, 2, out);
  assert.match(out, /qa-screenshots is not at .*no-such-qa\.sh/);
});
