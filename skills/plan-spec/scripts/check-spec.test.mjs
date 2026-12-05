// Run: node --test skills/plan-spec/scripts/
// Builds a spec and a research file from the templates in a temporary directory and checks that
// check-spec.mjs accepts them (in English and in Polish) and reports each kind of mistake.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'check-spec.mjs');
const template = (name) => readFileSync(join(here, '..', 'assets', name), 'utf8').replace(/\r\n/g, '\n');
const vocabulary = JSON.parse(spawnSync(process.execPath, [script, '--vocabulary'], { encoding: 'utf8' }).stdout);

// As a finished spec: placeholders filled in, the optional header lines left out.
const SPEC = template('spec-template.md')
  .replaceAll('<YYYY-MM-DD>-<slug>', '2026-01-02-demo')
  .replaceAll('yes | no', 'yes')
  .replace(/^(Prototype|Extends|Supersedes): .*\n/gm, '');
const RESEARCH = template('research-template.md')
  .replaceAll('<YYYY-MM-DD>-<slug>', '2026-01-02-demo')
  .replace('<short sha of the branch that was read>', 'abc1234')
  .replace('`path/to/file.php:120-134`', '`src/app.php:2-4`')
  .replace('`path/to/other.ts:18`', '`Makefile:1`')
  .replace('`AGENTS.md:42`', '`src/app.php:5`');

/**
 * Writes the pair into a fresh directory and runs the check from a subdirectory of it. `prepare` gets the
 * directory (a git checkout without commits) and a function that runs git in it, and may change both.
 */
function check(spec = SPEC, research = RESEARCH, argumentsForScript = ['../.ai/specs/2026-01-02-demo.md'], prepare = () => {}) {
  const root = mkdtempSync(join(tmpdir(), 'check-spec-'));
  mkdirSync(join(root, '.ai/specs/research'), { recursive: true });
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src/app.php'), 'a\nb\nc\nd\ne\n');
  writeFileSync(join(root, 'Makefile'), 'all:\n');
  writeFileSync(join(root, '.ai/specs/2026-01-02-demo.md'), spec);
  writeFileSync(join(root, '.ai/specs/research/2026-01-02-demo.md'), research);
  const git = (...command) => spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...command], { cwd: root, encoding: 'utf8' }).stdout.trim();
  git('init', '-q');
  prepare(root, git);
  const run = spawnSync(process.execPath, [script, ...argumentsForScript], { cwd: join(root, 'src'), encoding: 'utf8' });
  rmSync(root, { recursive: true, force: true });
  return { code: run.status, out: run.stdout + run.stderr };
}

/** The spec with every English heading and phase field replaced by its Polish name. */
function inPolish(spec) {
  const capital = (text) => text[0].toUpperCase() + text.slice(1);
  for (const [english, polish = english] of Object.values(vocabulary.sections)) {
    spec = spec.replace(new RegExp(`^## ${english}$`, 'im'), `## ${capital(polish)}`);
  }
  for (const [english, polish] of Object.values(vocabulary.phaseFields)) {
    spec = spec.replace(new RegExp(`^- ${english}:`, 'gim'), `- ${capital(polish)}:`);
  }
  return spec.replaceAll('### Phase', '### Faza').replaceAll(': yes', ': tak').replaceAll('Depends on: Phase', 'Zależy od: Faza');
}

test('the templates pass as they are', () => {
  const { code, out } = check();
  assert.equal(code, 0, out);
  assert.match(out, /Decisions: 1 decided, 1 assumed, 1 owner/);
  assert.match(out, /Phases: 2 \(2 user-visible\)/);
  assert.match(out, /3 acceptance criteria covered, 2 sequence diagrams, 3 code references point at existing lines/);
});

test('a spec with Polish headings and fields passes', () => {
  const { code, out } = check(inPolish(SPEC));
  assert.equal(code, 0, out);
  assert.match(out, /Phases: 2 \(2 user-visible\)/);
});

test('the template comment lists every Polish name the script accepts', () => {
  const comment = SPEC.slice(SPEC.indexOf('<!--')).toLowerCase();
  const names = [...Object.values(vocabulary.sections), ...Object.values(vocabulary.phaseFields)].flatMap((aliases) => aliases.slice(1));
  for (const name of names) assert.ok(comment.includes(name), `"${name}" is missing from the comment in spec-template.md`);
});

const mistakes = {
  'a decorated heading still counts': [(s) => s.replace('## Scope', '## 📝 Scope'), null],
  'a heading that only starts like a required one': [(s) => s.replace('## Risks', '## Risks we ignore'), /no section with the heading "risks"/],
  'a line reference in the spec': [(s) => s.replace('<One sentence: what changed.>', 'See `src/app.php:3`.'), /line reference `src\/app\.php:3`/],
  'a host with a port is not a reference': [(s) => s.replace('<One sentence: what changed.>', 'Served at `localhost:8080`.'), null],
  'an unknown decision status': [(s) => s.replace('| decided |', '| done |'), /decision D1 has "done"/],
  'a pipe inside a decision cell': [(s) => s.replace('| D1 | <…> |', '| D1 | tabs | or one page |'), /decision D1 has 5 columns instead of 4/],
  'an owner decision that blocks nothing': [(s) => s.replace('; blocks Phase 2>', '>'), /decision D3 waits for the owner but does not name the phases/],
  'an owner decision that blocks a phase the spec does not have': [(s) => s.replace('; blocks Phase 2>', '; blocks Phase 9>'), /decision D3 names phase 9, which this spec does not have/],
  'an owner decision that blocks phases named in Polish': [(s) => s.replace('; blocks Phase 2>', '; blokuje fazy 1 i 2>'), null],
  'a Polish list of blocked phases with a missing one': [(s) => s.replace('; blocks Phase 2>', '; blokuje fazy 1 i 3>'), /decision D3 names phase 3/],
  'a range of blocked phases is checked at both ends': [(s) => s.replace('; blocks Phase 2>', '; blocks Phases 1 to 4>'), /decision D3 names phase 4/],
  'a phase depending on a list of phases': [(s) => s.replace('- Depends on: Phase 1', '- Depends on: Phases 1 and 2'), /phase 2 \(.*\) depends on phase 2, which is not an earlier phase/],
  'a phase field without a value': [(s) => s.replace('- User-visible: yes', '- User-visible:'), /phase 1 \(.*\): "user-visible" is empty/],
  'phases that wait for each other': [(s) => s.replace('- Depends on: none', '- Depends on: Phase 2'), /phase 1 \(.*\) depends on phase 2, which is not an earlier phase/],
  'an accepted mockup that does not exist': [(s) => s.replace('\nResearch:', '\nPrototype: .ai/prototypes/2026-01-02-demo/revision-001/variant-b.html\nResearch:'), /Prototype: \.ai\/prototypes\/2026-01-02-demo\/revision-001\/variant-b\.html does not exist/],
  'an earlier spec that does not exist': [(s) => s.replace('\nResearch:', '\nExtends: .ai/specs/2025-01-01-gone.md\nResearch:'), /Extends: \.ai\/specs\/2025-01-01-gone\.md does not exist/],
  'a criterion no phase covers': [(s) => s.replace('- Covers: AC3', '- Covers: AC2'), /AC3 is not covered by any phase/],
  'a phase covering an unknown criterion': [(s) => s.replace('- Covers: AC3', '- Covers: AC3, AC9'), /covers AC9/],
  'a phase depending on a missing phase': [(s) => s.replace('- Depends on: Phase 1', '- Depends on: Phase 7'), /depends on phase 7/],
  'a phase without a field': [(s) => s.replace('- Done when: <what can be shown or run>\n', ''), /has no "- done when: …" line/],
  'a single sequence diagram': [(s) => s.replace(/\*\*After\*\*\n\n```mermaid[\s\S]*?```\n/, ''), /1 sequence diagram\(s\) found/],
  'a spec without the research line': [(s) => s.replace(/^Research: .*\n/m, ''), /no "Research: <path>" line/],
};
for (const [name, [change, expected]] of Object.entries(mistakes)) {
  test(name, () => {
    const { code, out } = check(change(SPEC));
    if (expected === null) return assert.equal(code, 0, out);
    assert.equal(code, 1, out);
    assert.match(out, expected);
  });
}

test('the research can be checked alone, before the spec exists', () => {
  const research = ['--research', '../.ai/specs/research/2026-01-02-demo.md'];
  const good = check('a skeleton, not a spec yet', RESEARCH, research);
  assert.equal(good.code, 0, good.out);
  assert.match(good.out, /3 code references point at existing lines/);
  const bad = check('a skeleton, not a spec yet', RESEARCH.replace('`Makefile:1`', '`Makefile:7`'), research);
  assert.equal(bad.code, 1, bad.out);
  assert.match(bad.out, /Makefile:7 is outside the file \(1 lines\)/);
});

test('research references must resolve', () => {
  const broken = RESEARCH.replace('`src/app.php:5`', '`src/app.php:9` and `src/gone.php:1`').replace('Commit: abc1234', 'Commit: unknown');
  const { code, out } = check(SPEC, broken);
  assert.equal(code, 1, out);
  assert.match(out, /src\/app\.php:9 is outside the file \(5 lines\)/);
  assert.match(out, /src\/gone\.php:1 points at a file that does not exist/);
  assert.match(out, /no "Commit: <sha>"/);
});

test('a reference to a deleted file without an extension is still checked', () => {
  const { code, out } = check(SPEC, RESEARCH, undefined, (root) => rmSync(join(root, 'Makefile')));
  assert.equal(code, 1, out);
  assert.match(out, /Makefile:1 points at a file that does not exist/);
});

test('references are checked against the commit the research names, not the files as they are now', () => {
  const researchFile = '.ai/specs/research/2026-01-02-demo.md';
  // The research is written at a commit; afterwards one file gets shorter and another is deleted.
  const moveOn = (research) => (root, git) => {
    git('add', '-A');
    git('commit', '-q', '-m', 'as the research read it');
    writeFileSync(join(root, researchFile), research.replace('abc1234', git('rev-parse', '--short', 'HEAD')));
    writeFileSync(join(root, 'src/app.php'), 'a\n');
    rmSync(join(root, 'Makefile'));
  };
  const good = check(SPEC, RESEARCH, undefined, moveOn(RESEARCH));
  assert.equal(good.code, 0, good.out);
  assert.match(good.out, /3 code references point at existing lines/);
  assert.doesNotMatch(good.out, /git does not have commit/);
  // A commit git does not have (here: the placeholder sha) is said out loud, and the files are read as they are.
  assert.match(check().out, /Note: git does not have commit abc1234; the code references were checked against the files as they are now/);
  const bad = check(SPEC, RESEARCH, undefined, moveOn(RESEARCH.replace('`src/app.php:5`', '`src/app.php:9` and `src/new.php:1`')));
  assert.equal(bad.code, 1, bad.out);
  assert.match(bad.out, /src\/app\.php:9 is outside the file \(5 lines\)/);
  assert.match(bad.out, /src\/new\.php:1 points at a file that does not exist/);
});
