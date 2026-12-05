// Run: node --test "skills/**/*.test.mjs"
// The checks shots.mjs makes on QA_STORAGE_STATE before it starts a browser.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { QaError, movedAway, readStorageState } from './storage-state.mjs';

/** A scratch folder with an output directory in it; removed after the callback. */
function scratch(run) {
  const root = mkdtempSync(join(tmpdir(), 'storage-state-'));
  mkdirSync(join(root, 'out'));
  try {
    return run(root, join(root, 'out'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('no QA_STORAGE_STATE means no session', () => {
  assert.equal(readStorageState(undefined, '/tmp/out'), null);
  assert.equal(readStorageState('', '/tmp/out'), null);
});

test('a storageState file is returned for the browser context', () => {
  scratch((root, out) => {
    const cookie = { name: 'session', value: 'abc', domain: '127.0.0.1', path: '/', expires: -1, httpOnly: true, secure: false, sameSite: 'Lax' };
    writeFileSync(join(root, 'admin.json'), JSON.stringify({ cookies: [cookie], origins: [] }));
    assert.deepEqual(readStorageState(join(root, 'admin.json'), out), { cookies: [cookie], origins: [] });
    // A file with only one of the two lists is complete enough for Playwright once the other is added.
    writeFileSync(join(root, 'local.json'), JSON.stringify({ origins: [{ origin: 'http://127.0.0.1', localStorage: [] }] }));
    assert.deepEqual(readStorageState(join(root, 'local.json'), out).cookies, []);
  });
});

test('a session file in the output directory is refused, also in a subfolder of it', () => {
  scratch((root, out) => {
    mkdirSync(join(out, 'auth'));
    for (const file of [join(out, 'admin.json'), join(out, 'auth', 'admin.json')]) {
      writeFileSync(file, JSON.stringify({ cookies: [], origins: [] }));
      assert.throws(() => readStorageState(file, out), (error) => error instanceof QaError && /is inside the output directory/.test(error.message));
    }
  });
});

// Windows needs a privilege to create a file link; the check itself is the same on every system.
test('a link in the output directory to a session kept elsewhere is refused', { skip: process.platform === 'win32' && 'file links need a privilege on Windows' }, () => {
  scratch((root, out) => {
    writeFileSync(join(root, 'admin.json'), JSON.stringify({ cookies: [], origins: [] }));
    symlinkSync(join(root, 'admin.json'), join(out, 'link.json'));
    assert.throws(() => readStorageState(join(out, 'link.json'), out), /is inside the output directory/);
    // The other way round: the output directory reached through a link, the session really inside it.
    symlinkSync(out, join(root, 'out-link'), 'dir');
    writeFileSync(join(out, 'real.json'), JSON.stringify({ cookies: [], origins: [] }));
    assert.throws(() => readStorageState(join(out, 'real.json'), join(root, 'out-link')), /is inside the output directory/);
  });
});

test('a missing file, broken JSON and JSON of another kind are named', () => {
  scratch((root, out) => {
    assert.throws(() => readStorageState(join(root, 'none.json'), out), (error) => error instanceof QaError && /cannot read .*none\.json as JSON \(ENOENT\)/.test(error.message));
    writeFileSync(join(root, 'broken.json'), '{"cookies": [');
    assert.throws(() => readStorageState(join(root, 'broken.json'), out), /cannot read .*broken\.json as JSON/);
    writeFileSync(join(root, 'other.json'), JSON.stringify({ user: 'admin', password: 'x' }));
    assert.throws(() => readStorageState(join(root, 'other.json'), out), /is not a Playwright storageState file/);
    writeFileSync(join(root, 'null.json'), 'null');
    assert.throws(() => readStorageState(join(root, 'null.json'), out), /is not a Playwright storageState file/);
  });
});

test('a redirect to another page or host counts as moved away, a trailing slash or query does not', () => {
  assert.equal(movedAway('http://127.0.0.1:8889/wp-admin/options-general.php?page=x', 'http://127.0.0.1:8889/wp-login.php?redirect_to=x'), true);
  assert.equal(movedAway('http://127.0.0.1:8889/account', 'http://sso.example.test/account'), true);
  assert.equal(movedAway('http://127.0.0.1:8889/wp-admin', 'http://127.0.0.1:8889/wp-admin/'), false);
  assert.equal(movedAway('http://127.0.0.1:8889/wp-admin/edit.php?page=a', 'http://127.0.0.1:8889/wp-admin/edit.php?page=a&paged=1'), false);
  assert.equal(movedAway('http://127.0.0.1:8889/', 'http://127.0.0.1:8889/'), false);
});
