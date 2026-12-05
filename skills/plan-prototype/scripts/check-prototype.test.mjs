// Run: node --test skills/plan-prototype/scripts/
// Builds a revision from the templates in a temporary directory and checks that check-prototype.mjs accepts it
// and reports each kind of mistake.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PLACEHOLDER, read, shotNames } from './revision.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'check-prototype.mjs');
const template = (name) => read(join(here, '..', 'assets', name));
const filled = (text) => text.replace(new RegExp(PLACEHOLDER, 'g'), 'words');

const VARIANT_A = filled(template('variant-template.html'));
// B and C are A with the letters swapped in the title, the heading of the bar and its links.
const variant = (letter) => VARIANT_A
  .replaceAll('Variant A', `Variant ${letter.toUpperCase()}`)
  .replaceAll('variant A of', `variant ${letter.toUpperCase()} of`)
  .replace(`<a href="variant-${letter}.html">${letter.toUpperCase()}</a>`, '<a href="variant-a.html">A</a>');
const README = filled(template('context-template.md').replace(/^(Previous|Chosen): .*\n/gm, ''))
  .replace(/^Spec: .*$/m, 'Spec: none')
  .replace(/^Date: .*$/m, 'Date: 2026-01-02')
  .replace(/^Verification: .*$/m, 'Verification: passed');
const SHOTS = shotNames(['variant-a', 'variant-b', 'variant-c'], ['typical', 'empty']);
const FILES = {
  'index.html': filled(template('index-template.html')),
  'variant-a.html': VARIANT_A,
  'variant-b.html': variant('b'),
  'variant-c.html': variant('c'),
  'README.md': README,
  'shots/report.json': '{}',
  ...Object.fromEntries(SHOTS.map((name) => [`shots/${name}`, 'png'])),
};
const FIRST = '.ai/prototypes/2026-01-02-demo/revision-001';
const put = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

/**
 * Writes the files as one revision and runs the check on it. `change` gets a copy of the files (name → text; a
 * deleted name is not written). `prepare` gets the root and a function that runs git in it; the root becomes a
 * git checkout with the first git command.
 */
function check(change = () => {}, { revision = 'revision-001', prepare } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'check-prototype-'));
  const files = { ...FILES };
  change(files);
  for (const [name, text] of Object.entries(files)) put(root, `.ai/prototypes/2026-01-02-demo/${revision}/${name}`, text);
  if (prepare) {
    const run = (...command) => spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...command], { cwd: root, encoding: 'utf8' }).stdout.trim();
    let checkout = false;
    prepare(root, (...command) => {
      if (!checkout) run('init', '-q');
      checkout = true;
      return run(...command);
    });
  }
  const run = spawnSync(process.execPath, [script, `.ai/prototypes/2026-01-02-demo/${revision}`], { cwd: root, encoding: 'utf8' });
  rmSync(root, { recursive: true, force: true });
  return { code: run.status, out: run.stdout + run.stderr };
}
const edit = (name, from, to) => (files) => {
  assert.ok(files[name].includes(from), `the fixture ${name} has no "${from}"`);
  files[name] = files[name].replace(from, to);
};
const withoutCard = (files, letters) => {
  files['index.html'] = files['index.html'].replace(new RegExp(`\\s*<article class="variant">\\s*<a href="variant-[${letters}][\\s\\S]*?</article>`, 'g'), '');
};

test('a revision built from the templates passes', () => {
  const { code, out } = check();
  assert.equal(code, 0, out);
  assert.match(out, /Variants: 3 \(variant-a, variant-b, variant-c\)/);
  assert.match(out, /States: 2 \(typical, empty\)/);
  assert.match(out, /nothing loads from the network, 15 screenshots, no other revision/);
});

const mistakes = {
  'a placeholder left from the template': [(files) => { files['variant-b.html'] = template('variant-template.html'); }, /variant-b\.html still has a \{\{placeholder\}\}/],
  'a placeholder left inside a script': [edit('variant-a.html', 'document.addEventListener(', "const count = '{{count}}';\ndocument.addEventListener("), /variant-a\.html still has a \{\{placeholder\}\}/],
  'a variant without any link': [(files) => { files['variant-b.html'] = files['variant-b.html'].replace(/<a\b[^>]*>[\s\S]*?<\/a>/g, ''); }, /variant-b\.html has no link back to index\.html[\s\S]*variant-b\.html has no link to its state "typical"/],
  'a page and a state that give one picture name': [(files) => {
    files['variant-a-list.html'] = files['variant-a.html'];
    files['README.md'] = files['README.md'].replace('States: typical, empty', 'States: typical, empty, list-empty');
  }, /two pages share the screenshot shots\/variant-a-list-empty-1440\.png/],
  'a placeholder left in the README': [edit('README.md', '## The question', '## The question\n\n{{What has to be decided}}'), /README\.md still has a \{\{placeholder\}\}/],
  'a script from a CDN': [edit('variant-a.html', '<script>', '<script src="https://cdn.example.com/lib.js"></script><script>'), /variant-a\.html loads https:\/\/cdn\.example\.com\/lib\.js/],
  'a picture from another host in the styles': [edit('variant-a.html', 'body { margin: 0;', 'body { background: url(//static.example.com/bg.png); margin: 0;'), /variant-a\.html loads \/\/static\.example\.com\/bg\.png/],
  'a stylesheet link': [edit('index.html', '<style>', '<link rel="stylesheet" href="https://example.com/admin.css"><style>'), /index\.html loads https:\/\/example\.com\/admin\.css/],
  'an image set from another host': [edit('variant-a.html', '<h1>', '<img srcset="shots/report.json 1x, https://img.example.com/shot@2x.png 2x" alt=""><h1>'), /variant-a\.html loads https:\/\/img\.example\.com\/shot@2x\.png/],
  'script that calls a server': [edit('variant-c.html', 'document.addEventListener(', "fetch('/wp-json/save');\ndocument.addEventListener("), /variant-c\.html has script that talks to a server/],
  'an ordinary link to another site is allowed': [edit('variant-a.html', '<h1>', '<a href="https://example.com/docs">Docs</a><h1>'), null],
  'a link written inside a script is not a link': [edit('variant-a.html', 'document.addEventListener(', "const hint = '<a href=\"missing.html\">x</a>';\ndocument.addEventListener("), null],
  'a link to a file that is not there': [(files) => { delete files['variant-c.html']; }, /variant-a\.html links to variant-c\.html, which does not exist/],
  'a link out of the revision': [edit('index.html', '<h1>', '<img src="../../other/logo.png" alt=""><h1>'), /index\.html links to \.\.\/\.\.\/other\/logo\.png, outside this revision/],
  'a link that cannot be decoded': [edit('variant-a.html', '<h1>', '<a href="100%.html">x</a><h1>'), /variant-a\.html has a malformed link 100%\.html/],
  'a state without a link': [edit('variant-b.html', '<a href="?state=empty">empty</a>', ''), /variant-b\.html has no link to its state "empty"/],
  'a variant the index does not list': [(files) => withoutCard(files, 'c'), /index\.html has no link to variant-c\.html/],
  'a variant without a way back': [edit('variant-a.html', '<a href="index.html">All variants</a>', ''), /variant-a\.html has no link back to index\.html/],
  'a variant that does not link to another': [edit('variant-a.html', '<a href="variant-c.html">C</a>', ''), /variant-a\.html has no link to variant-c\.html/],
  'an extra screen follows the same rules': [(files) => { files['other-screen.html'] = '<html><head><title>x</title></head><body><img src="https://example.com/a.png"></body></html>'; }, /other-screen\.html loads https:\/\/example\.com\/a\.png[\s\S]*other-screen\.html has no state links/],
  'a page with the browser default look': [(files) => { files['index.html'] = files['index.html'].replace(/<style>[\s\S]*?<\/style>/, ''); }, /index\.html has no styles/],
  'a page without a language': [edit('variant-a.html', '<html lang="en">', '<html>'), /variant-a\.html: <html> has no lang/],
  'a page without the viewport tag': [edit('index.html', '<meta name="viewport" content="width=device-width, initial-scale=1">', ''), /index\.html has no viewport meta tag/],
  'a path from the laptop': [edit('variant-a.html', '<h1>', '<p>C:\\Users\\someone\\site\\shot.png</p><h1>'), /variant-a\.html contains a path from somebody's computer/],
  'one variant in the first revision': [(files) => { for (const name of ['variant-b.html', 'variant-c.html']) delete files[name]; }, /1 variant file\(s\).*the first revision compares two or three/],
  'a missing screenshot after "passed"': [(files) => { delete files['shots/variant-b-typical-1440-fold.png']; }, /Verification: passed, but shots\/variant-b-typical-1440-fold\.png is missing/],
  'no screenshots without "passed"': [(files) => {
    for (const name of Object.keys(files)) if (name.startsWith('shots/')) delete files[name];
    files['README.md'] = files['README.md'].replace('Verification: passed', 'Verification: not-run').replace(/^.*\]\(shots\/.*$/gm, 'Not taken.');
    files['index.html'] = files['index.html'].replace(/^.*<img src="shots\/.*\n/gm, '');
  }, null],
  'a spec that does not exist': [edit('README.md', 'Spec: none', 'Spec: .ai/specs/2026-01-02-demo.md'), /Spec: \.ai\/specs\/2026-01-02-demo\.md does not exist/],
  'a header line left as a placeholder': [edit('README.md', 'Decision: words', 'Decision: {{D3, or the question in words}}'), /README\.md has no "Decision: …" line/],
  'an unknown verification result': [edit('README.md', 'Verification: passed', 'Verification: looks fine'), /Verification: "looks fine" is not one of/],
  'a state that cannot be an address': [edit('README.md', 'States: typical, empty', 'States: typical, empty, No permission'), /the state "No permission" is not a kebab-case word/],
  'a chosen variant that exists': [edit('README.md', 'Verification: passed', 'Verification: passed\nChosen: variant-b (owner, 2026-01-03)'), null],
  'a chosen variant that does not exist': [edit('README.md', 'Verification: passed', 'Verification: passed\nChosen: variant-d (owner, 2026-01-03)'), /Chosen: "variant-d \(owner, 2026-01-03\)" does not start with one of/],
};
for (const [name, [change, expected]] of Object.entries(mistakes)) {
  test(name, () => {
    const { code, out } = check(change);
    if (expected === null) return assert.equal(code, 0, out);
    assert.equal(code, 1, out);
    assert.match(out, expected);
  });
}

const named = edit('README.md', 'Verification: passed', `Previous: ${FIRST}\nVerification: passed`);
/** Commits one file on main and moves to a branch, as when the next revision is made after a merge. */
const onMain = (path, text) => (root, git) => {
  put(root, path, text);
  git('add', path);
  git('commit', '-q', '-m', 'on main');
  git('branch', '-M', 'main');
  git('checkout', '-q', '-b', 'mockups');
};

test('a later revision names the one it replaces and may keep one variant', () => {
  const onlyA = (files) => {
    for (const name of Object.keys(files)) if (/variant-[bc]/.test(name)) delete files[name];
    files['variant-a.html'] = files['variant-a.html'].replace(/\s*<a href="variant-[bc]\.html">[BC]<\/a>/g, '');
    withoutCard(files, 'bc');
    files['README.md'] = files['README.md'].replace(/^\| \[[BC]\].*\n/gm, '').replace(/ \| \[!\[B\][^|]*\| \[!\[C\][^|]*\|/, ' |');
  };
  const missing = check(onlyA, { revision: 'revision-002' });
  assert.equal(missing.code, 1, missing.out);
  assert.match(missing.out, /no "Previous: …" line/);
  const oneVariant = (files) => {
    onlyA(files);
    named(files);
  };
  const gone = check(oneVariant, { revision: 'revision-002' });
  assert.match(gone.out, /Previous: \.ai\/prototypes\/2026-01-02-demo\/revision-001 does not exist/);
  const good = check(oneVariant, { revision: 'revision-002', prepare: (root) => put(root, `${FIRST}/README.md`, 'the first\n') });
  assert.equal(good.code, 0, good.out);
  assert.match(good.out, /Variants: 1 \(variant-a\)/);
  assert.match(good.out, /the other revisions were not compared \(no git history here\)/);
  const elsewhere = check((files) => {
    onlyA(files);
    edit('README.md', 'Verification: passed', 'Previous: .ai/prototypes\nVerification: passed')(files);
  }, { revision: 'revision-002' });
  assert.match(elsewhere.out, /Previous: \.ai\/prototypes is not a revision-<three digits> folder next to this one/);
});

test('the README and the index may show the earlier revision, a mockup page may not', () => {
  const picture = '../revision-001/shots/variant-a-typical-1440-fold.png';
  const withPicture = (name, from, to) => check((files) => {
    named(files);
    edit(name, from, to)(files);
  }, { revision: 'revision-002', prepare: (root) => put(root, `${FIRST}/shots/variant-a-typical-1440-fold.png`, 'png') });
  const readme = withPicture('README.md', '## The question', `## The question\n\n![Before](${picture})`);
  assert.equal(readme.code, 0, readme.out);
  const index = withPicture('index.html', '<h1>', `<img src="${picture}" alt="Before"><h1>`);
  assert.equal(index.code, 0, index.out);
  const page = withPicture('variant-a.html', '<h1>', `<img src="${picture}" alt="Before"><h1>`);
  assert.equal(page.code, 1, page.out);
  assert.match(page.out, /variant-a\.html links to \.\.\/revision-001\/shots\/variant-a-typical-1440-fold\.png, outside this revision/);
  // A revision that "Previous:" does not name is outside for the README too.
  const unnamed = check(edit('README.md', '## The question', '## The question\n\n![Other](../revision-002/shot.png)'), {
    prepare: (root) => put(root, '.ai/prototypes/2026-01-02-demo/revision-002/shot.png', 'png'),
  });
  assert.equal(unnamed.code, 1, unnamed.out);
  assert.match(unnamed.out, /README\.md links to \.\.\/revision-002\/shot\.png, outside this revision/);
});

test('an earlier revision takes the owner\'s pick and nothing else', () => {
  const earlier = `${FIRST}/README.md`;
  const pick = (text) => (root, git) => {
    onMain(earlier, 'Verification: passed\n\nAs the owner saw it.\n')(root, git);
    put(root, earlier, text);
  };
  const chosen = check(named, { revision: 'revision-002', prepare: pick('Verification: passed\nChosen: variant-b (owner, 2026-01-03)\n\nAs the owner saw it.\n') });
  assert.equal(chosen.code, 0, chosen.out);
  const reworded = check(named, { revision: 'revision-002', prepare: pick('Verification: passed\nChosen: variant-b (owner, 2026-01-03)\n\nAs the owner should have seen it.\n') });
  assert.equal(reworded.code, 1, reworded.out);
  assert.match(reworded.out, /revision-001\/README\.md belongs to another revision and was changed/);
});

test('an earlier revision that is not committed is reported as not compared', () => {
  const { code, out } = check(named, {
    revision: 'revision-002',
    prepare: (root, git) => {
      put(root, 'file.txt', 'something committed\n');
      git('add', 'file.txt');
      git('commit', '-q', '-m', 'first');
      put(root, `${FIRST}/README.md`, 'not committed\n');
    },
  });
  assert.equal(code, 0, out);
  assert.match(out, /not compared with revision-001 \(not committed yet\)/);
});

test('an edit to an earlier revision that was first committed on this branch is an error too', () => {
  const earlier = `${FIRST}/variant-a.html`;
  // Both revisions are new on the branch, so against the branch point every file of the first is only "added".
  const onBranch = ({ second, edit: text, commit }) => (root, git) => {
    onMain('file.txt', 'something else\n')(root, git);
    put(root, earlier, 'as the owner saw it\n');
    git('add', earlier);
    git('commit', '-q', '-m', 'revision-001');
    if (text && commit === 'with the second') put(root, earlier, text);
    if (second) {
      git('add', '-A');
      git('commit', '-q', '-m', 'revision-002');
    }
    if (text && commit !== 'with the second') put(root, earlier, text);
    if (commit === true) git('commit', '-q', '-a', '-m', 'tidy revision-001');
  };
  const untouched = check(named, { revision: 'revision-002', prepare: onBranch({ second: true }) });
  assert.equal(untouched.code, 0, untouched.out);
  assert.match(untouched.out, /the other revisions are unchanged/);
  // Nothing of it committed yet; the edit committed after the second revision; the edit in the same commit.
  for (const [second, commit] of [[false, false], [true, true], [true, 'with the second']]) {
    const edited = check(named, { revision: 'revision-002', prepare: onBranch({ second, edit: 'improved afterwards\n', commit }) });
    assert.equal(edited.code, 1, `second ${second}, commit ${commit}: ${edited.out}`);
    assert.match(edited.out, /revision-001\/variant-a\.html belongs to another revision and was changed/);
  }
});

test('changing a file of an earlier revision is an error, also once it is committed', () => {
  const earlier = `${FIRST}/variant-a.html`;
  const untouched = check(named, { revision: 'revision-002', prepare: onMain(earlier, 'as the owner saw it\n') });
  assert.equal(untouched.code, 0, untouched.out);
  assert.match(untouched.out, /the other revisions are unchanged/);
  const improve = (commit) => (root, git) => {
    onMain(earlier, 'as the owner saw it\n')(root, git);
    put(root, earlier, 'improved afterwards\n');
    if (commit) git('commit', '-q', '-a', '-m', 'tidy revision-001');
  };
  for (const commit of [false, true]) {
    const edited = check(named, { revision: 'revision-002', prepare: improve(commit) });
    assert.equal(edited.code, 1, edited.out);
    assert.match(edited.out, /revision-001\/variant-a\.html belongs to another revision and was changed/);
  }
});
