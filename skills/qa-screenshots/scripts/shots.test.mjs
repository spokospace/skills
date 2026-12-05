// Run: node --test "skills/**/*.test.mjs"
// shots.mjs with a real browser against a small site that shows /account only to a signed-in visitor.
// Needs the qa-screenshots runtime (playwright-core and axe; `sh qa.sh shots` installs it on first use) in
// $QA_HOME or $HOME/.cache/qa-screenshots, and a browser (CHROME_PATH, or an installed Chrome). Without the
// runtime the tests are skipped and say so.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const runtime = join(process.env.QA_HOME ?? join(homedir(), '.cache/qa-screenshots'), 'node_modules');
const skip = existsSync(join(runtime, 'playwright-core')) ? false : `qa-screenshots runtime is not installed in ${dirname(runtime)}`;

let root;
let site;
let base;
const seen = []; // "<path> <signed in?>" for every request the site answered

before(async () => {
  if (skip) return;
  // The scripts import their packages from the folder they run in, as in the cache copy qa.sh makes.
  root = mkdtempSync(join(tmpdir(), 'qa-shots-'));
  for (const file of ['shots.mjs', 'storage-state.mjs']) copyFileSync(join(here, file), join(root, file));
  symlinkSync(runtime, join(root, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  site = createServer((request, response) => {
    const path = new URL(request.url, 'http://site').pathname;
    const signedIn = /(?:^|;\s*)session=tester-session-1(?:;|$)/.test(request.headers.cookie ?? '');
    seen.push(`${path} ${signedIn}`);
    if (path === '/account' && !signedIn) {
      response.writeHead(302, { location: '/login?redirect_to=%2Faccount' }).end();
      return;
    }
    // /app answers at its own address and sends a visitor without a session to the sign-in page from a script.
    const late = path === '/app' && !signedIn ? '<script>setTimeout(() => location.replace("/login"), 300)</script>' : '';
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html><html lang="en"><title>Test site</title><main><h1>${path === '/login' ? 'Sign in' : 'Signed in as tester'}</h1></main>${late}</html>`);
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${site.address().port}`;
});

after(async () => {
  if (skip) return;
  await new Promise((resolve) => site.close(resolve));
  rmSync(root, { recursive: true, force: true });
});

const session = (value) => JSON.stringify({
  cookies: [{ name: 'session', value, domain: '127.0.0.1', path: '/', expires: -1, httpOnly: true, secure: false, sameSite: 'Lax' }],
  origins: [],
});

/** What an earlier run with the tag "shot" left behind: this page's files, and one picture of another page. */
const LEFTOVER = ['shot-axe.json', 'shot-meta.json', 'shot-account-375.png', 'shot-account-1440-focus.png', 'shot-account-768-fold.png', 'shot-account-b-375.png'];

/** Runs shots.mjs on one page. The site lives in this process, so the run must not block it (no spawnSync). */
async function shots(name, { state, stateInOut = false, leftover = false, page = '/account' } = {}) {
  const out = join(root, name, 'out');
  mkdirSync(out, { recursive: true });
  const environment = { ...process.env };
  for (const variable of ['QA_STORAGE_STATE', 'FOCUS', 'QA_FOLD', 'QA_MASK']) delete environment[variable];
  if (state !== undefined) {
    environment.QA_STORAGE_STATE = join(stateInOut ? out : join(root, name), 'state.json');
    writeFileSync(environment.QA_STORAGE_STATE, state);
  }
  if (leftover) for (const file of LEFTOVER) writeFileSync(join(out, file), 'from an earlier run');
  seen.length = 0;
  const child = spawn(process.execPath, [join(root, 'shots.mjs'), out, 'shot', `${base}${page}`], { env: environment });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output += chunk; });
  const code = await new Promise((resolve) => child.on('close', resolve));
  const files = readdirSync(out).sort();
  const meta = files.includes('shot-meta.json') ? JSON.parse(readFileSync(join(out, 'shot-meta.json'), 'utf8')) : null;
  return { code, output, files, meta, requests: [...seen] };
}

test('with a session the page is opened signed in at every width', { skip }, async () => {
  const { code, output, files, meta, requests } = await shots('signed-in', { state: session('tester-session-1') });
  assert.equal(code, 0, output);
  assert.deepEqual(files, ['shot-account-1440.png', 'shot-account-375.png', 'shot-account-768.png', 'shot-axe.json', 'shot-meta.json']);
  assert.deepEqual(requests.filter((line) => line.startsWith('/account')), ['/account true', '/account true', '/account true']);
  assert.ok(!requests.some((line) => line.startsWith('/login')), requests.join(', '));
  assert.equal(meta.signedIn, true);
  assert.match(output, /signed in/);
  // The session itself is in no file of the output directory.
  for (const file of files.filter((name) => name.endsWith('.json'))) assert.doesNotMatch(readFileSync(join(root, 'signed-in/out', file), 'utf8'), /tester-session-1|state\.json/);
});

test('a session the site does not accept stops the run instead of picturing the sign-in page', { skip }, async () => {
  const { code, output, files } = await shots('refused', { state: session('expired'), leftover: true });
  assert.equal(code, 1, output);
  assert.match(output, /the browser ended on http:\/\/127\.0\.0\.1:\d+\/login\?redirect_to=%2Faccount, so the session in QA_STORAGE_STATE was not accepted/);
  assert.doesNotMatch(output, /\n\s+at /, 'no stack trace');
  assert.deepEqual(files, ['shot-account-b-375.png'], 'the earlier run\'s files for this page are gone, another page\'s picture stays');
});

test('a page that sends the browser to the sign-in page from a script is refused too', { skip }, async () => {
  const { code, output, files, requests } = await shots('late', { state: session('expired'), page: '/app' });
  assert.equal(code, 1, output);
  assert.match(output, /\/app: the browser ended on http:\/\/127\.0\.0\.1:\d+\/login, so the session in QA_STORAGE_STATE was not accepted/);
  assert.deepEqual(files, []);
  assert.ok(requests.includes('/app false') && requests.includes('/login false'), requests.join(', '));
  // With the session the same page stays where it is and is pictured.
  const signedIn = await shots('late-signed-in', { state: session('tester-session-1'), page: '/app' });
  assert.equal(signedIn.code, 0, signedIn.output);
  assert.ok(signedIn.files.includes('shot-app-1440.png'), signedIn.files.join(' '));
});

test('without a session nothing changes: the page the site answers with is pictured', { skip }, async () => {
  const { code, output, files, meta, requests } = await shots('anonymous');
  assert.equal(code, 0, output);
  assert.ok(files.includes('shot-account-1440.png'), files.join(' '));
  assert.ok(requests.includes('/account false') && requests.some((line) => line.startsWith('/login')), requests.join(', '));
  assert.equal(meta.signedIn, false);
});

test('a session file inside the output directory is refused before the browser starts', { skip }, async () => {
  const { code, output, files, requests } = await shots('inside', { state: session('tester-session-1'), stateInOut: true });
  assert.equal(code, 2, output);
  assert.match(output, /is inside the output directory/);
  assert.deepEqual(files, ['state.json']);
  assert.deepEqual(requests, []);
});
