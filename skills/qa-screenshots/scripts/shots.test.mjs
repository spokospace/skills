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
  for (const file of ['shots.mjs', 'storage-state.mjs', 'layout.mjs', 'contrast.mjs']) copyFileSync(join(here, file), join(root, file));
  symlinkSync(runtime, join(root, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  site = createServer((request, response) => {
    const path = new URL(request.url, 'http://site').pathname;
    const signedIn = /(?:^|;\s*)session=tester-session-1(?:;|$)/.test(request.headers.cookie ?? '');
    seen.push(`${path} ${signedIn}`);
    if (path === '/account' && !signedIn) {
      response.writeHead(302, { location: '/login?redirect_to=%2Faccount' }).end();
      return;
    }
    // These answer at their own address and send a visitor without a session to the sign-in page from a script:
    // /app-early while the page is being scrolled, /app in the wait after that.
    const delay = { '/app-early': 100, '/app': 800 }[path];
    const late = delay && !signedIn ? `<script>setTimeout(() => location.replace("/login"), ${delay})</script>` : '';
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    if (path === '/layout') {
      response.end(LAYOUT_PAGE);
      return;
    }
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

// A page with a table three screens wide on a phone, and white text over two gradients (axe leaves text over a
// gradient undecided): one too light behind the text, one dark enough. Below them a footer fixed behind the page and
// revealed at its end, with grey text too faint for its dark gradient: at the top of the page it is hidden behind
// the content, so only a capture at the end of the page can judge it. And a dock stuck to the bottom of the window,
// a tall chip with a blurred backdrop over the banners at the top of the page: hidden while they are judged, and its
// own text judged where it shows. A banner with a white highlight in it: only the banner's own letters are hidden,
// so the highlight does not count as its background. A heading with a span of its own colour holding a blue price:
// while the heading is hidden, the span keeps its letters and the price keeps its own colour. And a faded card whose opacity blends its background with its
// letters: not measurable from pixels, so not a finding.
const cells = (tag) => `<tr>${[1, 2, 3, 4, 5, 6].map((n) => `<${tag}>Column ${n}</${tag}>`).join('')}</tr>`;
const LAYOUT_PAGE = `<!doctype html><html lang="en"><title>Layout</title><body style="margin:0;font:16px sans-serif"><main style="position:relative;background:#fff;margin-bottom:80px;padding-bottom:1200px">
  <h1>Layout</h1>
  <div style="overflow-x:auto" tabindex="0" role="region" aria-label="Sizes"><table style="min-width:1200px"><thead>${cells('th')}</thead><tbody>${cells('td')}</tbody></table></div>
  <p style="color:#fff;background:linear-gradient(90deg,#ddd,#eee);padding:8px">Light banner text</p>
  <p style="color:#fff;background:linear-gradient(90deg,#123,#234);padding:8px">Dark banner text</p>
  <p style="color:#fff;background:linear-gradient(90deg,#123,#234);padding:8px">Banner with <mark style="background:#fff;color:#000;padding:4px">a long highlighted phrase in it, longer than the rest</mark></p>
  <div style="opacity:.6;background:linear-gradient(#000,#111);color:#fff;padding:8px">Faded card text</div>
  <h2 style="color:#fff;background:linear-gradient(90deg,#123,#234);padding:8px;margin:0">Managed site <span>from <span style="color:#4af">twenty-five euros a month, with hosting</span></span></h2>
  <div style="position:sticky;bottom:0;height:0;z-index:5"><div style="position:absolute;bottom:0;left:0;right:0;height:760px;backdrop-filter:blur(8px);background:rgba(0,0,0,.8)"><p style="color:#fff;margin:16px">Dock text</p></div></div>
</main><footer style="position:fixed;left:0;right:0;bottom:0;height:80px;z-index:-1;background:linear-gradient(90deg,#123,#234)"><p style="color:#777;margin:20px">Footer note</p></footer></body></html>`;

const session = (value) => JSON.stringify({
  cookies: [{ name: 'session', value, domain: '127.0.0.1', path: '/', expires: -1, httpOnly: true, secure: false, sameSite: 'Lax' }],
  origins: [],
});

/** What an earlier run with the tag "shot" left behind: this page's files, and one picture of another page. */
const LEFTOVER = ['shot-axe.json', 'shot-meta.json', 'shot-checks.json', 'shot-account-375.png', 'shot-account-1440-focus.png', 'shot-account-768-fold.png', 'shot-account-b-375.png'];

/** Runs shots.mjs on one page. The site lives in this process, so the run must not block it (no spawnSync). */
async function shots(name, { state, stateInOut = false, leftover = false, page = '/account', widths } = {}) {
  const out = join(root, name, 'out');
  mkdirSync(out, { recursive: true });
  const environment = { ...process.env };
  for (const variable of ['QA_STORAGE_STATE', 'FOCUS', 'QA_FOLD', 'QA_MASK', 'QA_WIDTHS']) delete environment[variable];
  if (widths) environment.QA_WIDTHS = widths;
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
  const json = (file) => (files.includes(file) ? JSON.parse(readFileSync(join(out, file), 'utf8')) : null);
  return { code, output, files, meta: json('shot-meta.json'), checks: json('shot-checks.json'), axe: json('shot-axe.json'), requests: [...seen] };
}

test('with a session the page is opened signed in at every width', { skip }, async () => {
  const { code, output, files, meta, requests } = await shots('signed-in', { state: session('tester-session-1') });
  assert.equal(code, 0, output);
  assert.deepEqual(files, ['shot-account-1440.png', 'shot-account-320.png', 'shot-account-375.png', 'shot-account-768.png', 'shot-axe.json', 'shot-checks.json', 'shot-meta.json']);
  assert.deepEqual(requests.filter((line) => line.startsWith('/account')), ['/account true', '/account true', '/account true', '/account true']);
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
  for (const page of ['/app', '/app-early']) {
    const { code, output, files, requests } = await shots(`late${page.slice(1)}`, { state: session('expired'), page });
    assert.equal(code, 1, output);
    assert.match(output, new RegExp(`${page}: the browser ended on http://127\\.0\\.0\\.1:\\d+/login, so the session in QA_STORAGE_STATE was not accepted`));
    assert.doesNotMatch(output, /\n\s+at /, 'no stack trace');
    assert.deepEqual(files, []);
    assert.ok(requests.includes(`${page} false`) && requests.includes('/login false'), requests.join(', '));
  }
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

test('layout checks and undecided contrast land in -checks.json, at every width', { skip }, async () => {
  const { code, output, checks, axe, meta } = await shots('layout', { page: '/layout' });
  assert.equal(code, 0, output);
  const page = Object.values(checks.pages)[0];
  assert.deepEqual(Object.keys(page.widths), ['320', '375', '768', '1440']);
  assert.deepEqual(Object.keys(Object.values(meta.pages)[0].widths), ['320', '375', '768', '1440']);
  const at = (width, check) => page.widths[width].findings.filter((f) => f.check === check);
  // The table is 1200 px: over three screens at 320 and 375, under two at 768, and it fits at 1440.
  assert.equal(at(320, 'table-wide')[0]?.severity, 'high', JSON.stringify(page.widths[320]));
  assert.equal(at(768, 'table-wide').length, 0);
  assert.equal(at(1440, 'table-wide').length, 0);
  // Contrast: the banners and the footer are undecided by axe; the light banner fails on its pixels, the dark one
  // passes, and the footer is judged where it shows, at the end of the page.
  const contrast = at(1440, 'contrast');
  assert.deepEqual(contrast.map((f) => f.key), ['Light banner text', 'Footer note'], JSON.stringify(page.widths[1440]));
  assert.ok(contrast[0].metric < 1.5, String(contrast[0].metric));
  assert.ok(contrast[1].metric > 2.5 && contrast[1].metric < 4.5, String(contrast[1].metric));
  assert.ok(page.widths[1440].contrast.measured >= 4, JSON.stringify(page.widths[1440].contrast));
  assert.ok(page.widths[1440].contrast.unmeasured >= 1, JSON.stringify(page.widths[1440].contrast)); // the faded card
  // The legacy axe file keeps WCAG 2.0/2.1 at 1440 px.
  assert.ok(Array.isArray(Object.values(axe)[0]));
  assert.match(output, /layout \d+/);
});

test('QA_WIDTHS picks the widths, and must keep 1440', { skip }, async () => {
  const two = await shots('widths', { page: '/login', widths: '375,1440' });
  assert.equal(two.code, 0, two.output);
  assert.deepEqual(two.files.filter((f) => f.endsWith('.png')), ['shot-login-1440.png', 'shot-login-375.png']);
  const without = await shots('widths-bad', { page: '/login', widths: '375,768' });
  assert.equal(without.code, 2, without.output);
  assert.match(without.output, /1440 among them/);
});
