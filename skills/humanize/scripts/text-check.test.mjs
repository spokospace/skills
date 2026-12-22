import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('text-check.mjs', import.meta.url));

function setup(t, config, files = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'humanize-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const git = (...args) => {
    const { status, stderr } = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: folder, encoding: 'utf8' });
    assert.equal(status, 0, stderr);
  };
  const write = (name, text) => {
    mkdirSync(join(folder, name, '..'), { recursive: true });
    writeFileSync(join(folder, name), text);
  };
  git('init', '-q', '-b', 'main');
  if (config) write('.humanize.json', JSON.stringify(config));
  for (const [name, text] of Object.entries(files)) write(name, text);
  git('add', '-A');
  git('commit', '-q', '--allow-empty', '-m', 'start');
  const call = (args, input) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], { cwd: folder, encoding: 'utf8', input });
    return { status, text: stdout + stderr };
  };
  return { git, write, call, check: (text, name = 'a.md') => { write(name, text); return call(['check', name]); } };
}
const pl = { texts: [{ files: 'pl/**/*.{md,mdx}', language: 'pl', dashes: 'none' }] };

test('errors stop, warnings do not, and Polish letters do not end a word', (t) => {
  const { check } = setup(t);
  assert.equal(check('To jest na prawdę dobre, więc żółw.').status, 1);
  const cliche = check('W dzisiejszych czasach każda firma ma stronę, więc źle.');
  assert.equal(cliche.status, 0);
  assert.match(cliche.text, /a\.md:1 warning: "W dzisiejszych czasach"/);
  assert.match(check('Zależało mi na pewności, że narażam się na śmieszność.').text, /0 errors/);
  assert.equal(check('The plugin and the theme: it should of worked in the shop.').status, 1);
  assert.match(check('Der Text ist dedykowany und seperate.').text, /No phrases for the language of a\.md[\s\S]*0 errors, 0 warnings/);
  assert.match(check('Badania pokazują, że żółty działa.').text, /Name the source/);
});

test('chatbot leftovers are errors in every language', (t) => {
  const { check } = setup(t);
  for (const text of ['Quelle :contentReference[oaicite:2]', 'https://example.com/?utm_source=chatgpt.com', 'Hi [Your Name],', 'I hope this helps!', 'Mam nadzieję, że to pomoże.']) {
    assert.equal(check(text).status, 1, text);
  }
  assert.equal(check('See [your name](/profile).').status, 0);
});

test('code, quotations, addresses and protected terms are not the author\'s prose', (t) => {
  const { check } = setup(t, { ...pl, terms: ['serwer dedykowany'] });
  const text = ['```', 'narazie — kod', '```', '- lista', '  ```', '  narazie — kod', '  ```', '`wogóle`', '~~Narazie — stare~~', '> narazie – cytat', 'Napisał „narazie — nie”.', 'https://example.com/a–b',
    'import x from "./narazie"', '<Sources items={[{ title: "A — B" }]} />', 'Serwer dedykowany działa.'].join('\n');
  const result = check(text, 'pl/a.mdx');
  assert.match(result.text, /0 errors, 0 warnings/);
  assert.match(check('~~x ~~ narazie ~~stare~~', 'pl/a.mdx').text, /1 errors/);
  assert.match(check('\\~~narazie~~', 'pl/a.mdx').text, /1 errors/);
  assert.match(check('~~narazie `kod`~~ i ~~`kod` narazie~~', 'pl/a.mdx').text, /0 errors/);
  assert.match(check('`a ~~b` narazie `c~~ d`', 'pl/a.mdx').text, /1 errors/);
  assert.match(check('~~stare~~ narazie ~~stare~~', 'pl/a.mdx').text, /1 errors/);
  assert.match(check('```\nx\n```\nnarazie', 'pl/a.mdx').text, /pl\/a\.mdx:4 error/);
});

test('dashes follow the project', (t) => {
  const { check } = setup(t, { texts: [{ files: 'none/*', dashes: 'none' }, { files: 'ranges/*', dashes: 'ranges' }, { files: 'any/*' }] });
  const errors = (name, text) => Number(check(text, name).text.match(/(\d+) errors/)[1]);
  assert.deepEqual(['none/a', 'ranges/a', 'any/a'].map((name) => errors(name, '2020–2024')), [1, 0, 0]);
  assert.deepEqual(['none/a', 'ranges/a', 'any/a'].map((name) => errors(name, 'one – two — three')), [2, 2, 0]);
});

test('a construction is reported when it repeats, not once', (t) => {
  const { check } = setup(t);
  const once = 'It is not just a tool, but the way of working. ';
  assert.match(check(once).text, /0 warnings/);
  assert.match(check(once.repeat(3)).text, /3 warnings/);
});

test('the project can ban phrases for one language', (t) => {
  const { check } = setup(t, { ...pl, banned: [{ pattern: 'nasz zespół', language: 'pl', instead: 'ja' }] });
  assert.match(check('Robi to nasz zespół.', 'pl/a.md').text, /error.*instead: ja/);
  assert.match(check('Robi to nasz zespółek.', 'pl/a.md').text, /0 errors/);
});

test('without files only changed lines of the project\'s texts count, committed or not', (t) => {
  const { git, write, call } = setup(t, pl, { 'pl/old.md': 'narazie\n\nkoniec\n', 'docs/x.md': 'x' });
  git('checkout', '-q', '-b', 'work');
  const check = () => call(['check', '--base', 'main']);
  assert.match(check().text, /^0 texts/);
  write('pl/old.md', 'narazie\n\nwogóle\n');
  write('docs/x.md', 'narazie');
  assert.match(check().text, /old\.md:3[\s\S]*1 texts, 1 errors/);
  git('commit', '-qam', 'change');
  write('pl/nowy tekst.md', 'narazie');
  assert.match(check().text, /2 texts, 2 errors/);
  assert.equal(call(['check', '--base', 'gone']).status, 2);
});

test('a renamed text is not new, and text that was only removed still needs the hook', (t) => {
  const old = `narazie\n${'linia\n'.repeat(9)}`;
  const { git, write, call } = setup(t, pl, { 'pl/old.md': old, 'pl/b.md': 'Raz.\n\nDwa.\n' });
  git('checkout', '-q', '-b', 'work');
  git('mv', 'pl/old.md', 'pl/[new].md');
  assert.match(call(['check', '--base', 'main']).text, /^0 texts/);
  write('pl/[new].md', `${old}wogóle\n`);
  assert.match(call(['check', '--base', 'main']).text, /\[new\]\.md:11[\s\S]*1 texts, 1 errors/);
  write('pl/[new].md', old);
  write('pl/b.md', 'Raz.\n');
  assert.match(call(['check', '--base', 'main']).text, /1 texts, 0 errors/);
  assert.match(call(['hook', '--base', 'main'], '{}').text, /- pl\/b\.md/);
});

test('--at checks what is in the commit, not in the working tree', (t) => {
  const { git, write, call } = setup(t, pl, { 'pl/a.md': 'Raz.\n' });
  git('checkout', '-q', '-b', 'work');
  write('pl/a.md', 'narazie\n');
  git('commit', '-qam', 'error');
  write('pl/a.md', 'na razie\n');
  write('pl/untracked.md', 'narazie\n');
  assert.match(call(['check', '--base', 'main', '--at', 'HEAD']).text, /pl\/a\.md:1[\s\S]*1 texts, 1 errors/);
  git('commit', '-qam', 'correction');
  assert.equal(call(['check', '--base', 'main', '--at', 'HEAD']).status, 0);
  assert.equal(call(['check', '--base', 'main', '--at', 'gone']).status, 2);
  assert.equal(call(['check', 'pl/a.md', '--at', 'HEAD']).status, 2);
});

test('the hook asks for texts not edited in their current version, once', (t) => {
  const { git, write, call } = setup(t, pl, { 'pl/a.md': 'Jeden.\n' });
  git('checkout', '-q', '-b', 'work');
  const hook = (input = '{}') => call(['hook', '--base', 'main'], input);
  assert.equal(hook().status, 0);
  write('pl/a.md', 'Dwa.\n');
  assert.match(hook().text, /- pl\/a\.md/);
  assert.equal(hook().status, 2);
  assert.equal(hook('{"stop_hook_active":true}').status, 0);
  assert.equal(call(['done', 'pl/a.md']).status, 0);
  assert.equal(hook().status, 0);
  write('pl/a.md', 'Trzy.\n');
  assert.equal(hook().status, 2);
  assert.equal(call(['hook', '--base', 'gone'], '{}').status, 0);
});

test('a repository without settings has no gate', (t) => {
  const { write, call } = setup(t);
  write('a.md', 'narazie');
  assert.equal(call(['hook', '--base', 'main'], '{}').status, 0);
  assert.equal(call(['check']).status, 2);
});

test('wrong calls and wrong settings exit with 2', (t) => {
  assert.equal(setup(t).call(['done']).status, 2);
  assert.equal(setup(t).call(['check', 'missing.md']).status, 2);
  assert.equal(setup(t, { texts: [{ files: 'a', dashes: 'some' }] }).call(['check']).status, 2);
});
