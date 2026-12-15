// Run: node --test "skills/**/*.test.mjs"
// evidence.sh with a stand-in for git that records which files were about to be committed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), 'evidence.sh');
// "git add ." lists the folder it runs in; the other calls evidence.sh makes succeed without doing anything.
const GIT = `#!/bin/sh
case "$1" in
  add) ls > "$FAKE_GIT_ADDED" ;;
  config) echo tester@example.test ;;
  rev-parse) echo 0123456789abcdef ;;
esac
exit 0
`;

// Windows needs a privilege to create a file link, and its sh does not run a stand-in named "git".
test('links in the output directory are not published, regular files are', { skip: process.platform === 'win32' && 'needs file links and a stand-in git' }, () => {
  const root = mkdtempSync(join(tmpdir(), 'evidence-'));
  try {
    const out = join(root, 'out');
    mkdirSync(out);
    mkdirSync(join(root, 'bin'));
    writeFileSync(join(root, 'bin/git'), GIT);
    chmodSync(join(root, 'bin/git'), 0o755);
    for (const file of ['after-home-1440.png', 'after-axe.json', 'after-meta.json', 'qa-diff-before-after.md']) writeFileSync(join(out, file), 'x');
    writeFileSync(join(root, 'admin.json'), '{"cookies": [{"name": "session", "value": "secret"}]}');
    symlinkSync(join(root, 'admin.json'), join(out, 'admin.json'));
    symlinkSync(join(out, 'after-home-1440.png'), join(out, 'linked.png'));
    const run = spawnSync('sh', [script, 'owner/repo', '7', out], {
      encoding: 'utf8',
      env: { ...process.env, PATH: join(root, 'bin') + delimiter + process.env.PATH, QA_EVIDENCE_DRY: '1', FAKE_GIT_ADDED: join(root, 'added.txt') },
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /## Screenshots/);
    assert.deepEqual(readFileSync(join(root, 'added.txt'), 'utf8').trim().split('\n').sort(), ['after-axe.json', 'after-home-1440.png', 'after-meta.json', 'qa-diff-before-after.md']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the PR section has a row for every width taken on both sides, narrowest first', { skip: process.platform === 'win32' && 'needs a stand-in git' }, () => {
  const root = mkdtempSync(join(tmpdir(), 'evidence-'));
  try {
    const out = join(root, 'out');
    mkdirSync(out);
    mkdirSync(join(root, 'bin'));
    writeFileSync(join(root, 'bin/git'), GIT);
    chmodSync(join(root, 'bin/git'), 0o755);
    // 320 on both sides, 375 only before (an older run), FOCUS crops at 1440 only.
    for (const file of ['before-home-320.png', 'after-home-320.png', 'before-home-375.png', 'before-home-1440.png', 'after-home-1440.png',
      'before-home-1440-focus.png', 'after-home-1440-focus.png', 'before-home-1440-fold.png']) writeFileSync(join(out, file), 'x');
    const run = spawnSync('sh', [script, 'owner/repo', '7', out], {
      encoding: 'utf8',
      env: { ...process.env, PATH: join(root, 'bin') + delimiter + process.env.PATH, QA_EVIDENCE_DRY: '1', FAKE_GIT_ADDED: join(root, 'added.txt') },
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const rows = run.stdout.split('\n').filter((line) => / px \|/.test(line));
    assert.deepEqual(rows.map((row) => row.split(' px')[0].replace('| ', '')), ['320', '1440']);
    assert.match(rows[1], /before-home-1440-focus\.png/);
    assert.match(rows[0], /before-home-320\.png/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
