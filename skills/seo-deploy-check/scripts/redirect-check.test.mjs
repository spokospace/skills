// Run: node --test 'skills/seo-deploy-check/scripts/*.test.mjs'
// Serves a small site from a local HTTP server and checks that redirect-check.mjs passes a
// correct map and reports each kind of mismatch: wrong code, wrong target, a chain, a target
// that is gone, `noindex` in X-Robots-Tag, an encoded Polish path, and `--base`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'redirect-check.mjs');
const dir = mkdtempSync(join(tmpdir(), 'redirect-check-'));

const ROUTES = {
  '/': [200],
  '/blog/new-post/': [200],
  '/old-post/': [301, '/blog/new-post/'],
  '/wrong-target/': [301, '/somewhere-else/'],
  '/temporary/': [302, '/blog/new-post/'],
  '/chain-start/': [301, '/old-post/'],
  '/to-gone/': [301, '/gone/'],
  '/gone/': [410],
  '/hidden/': [200, null, { 'X-Robots-Tag': 'noindex, nofollow' }],
  '/zaj%C4%99cia/': [301, '/blog/new-post/'],
};

let server;
let origin;
before(async () => {
  server = createServer((req, res) => {
    const [status, location, headers = {}] = ROUTES[req.url] ?? [404];
    res.writeHead(status, { ...(location ? { Location: location } : {}), ...headers });
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

function run(map, ...args) {
  const file = join(dir, `map-${Math.random().toString(36).slice(2)}.csv`);
  writeFileSync(file, map);
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, file, ...args]);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('a correct map passes, header row and comments included', async () => {
  const map = [
    'old,status,target',
    '# kept pages',
    `${origin}/,200,`,
    `${origin}/blog/new-post/,200,`,
    `${origin}/old-post/,301,${origin}/blog/new-post/`,
    `${origin}/gone/,410,`,
    `${origin}/zajęcia/,301,${origin}/blog/new-post/`,
  ].join('\n');
  const { code, stdout } = await run(map);
  assert.equal(code, 0, stdout);
  assert.match(stdout, /5 URL\(s\) checked, 0 mismatch\(es\)/);
});

test('each kind of mismatch is reported on its own line', async () => {
  const map = [
    `${origin}/wrong-target/,301,${origin}/blog/new-post/`,
    `${origin}/temporary/,301,${origin}/blog/new-post/`,
    `${origin}/chain-start/,301,${origin}/old-post/`,
    `${origin}/to-gone/,301,${origin}/gone/`,
    `${origin}/hidden/,200,`,
    `${origin}/missing/,301,${origin}/blog/new-post/`,
  ].join('\n');
  const { code, stdout } = await run(map);
  assert.equal(code, 1, stdout);
  const lines = stdout.trim().split('\n');
  assert.match(lines[0], /wrong-target.*got 301 to .*\/somewhere-else\//);
  assert.match(lines[1], /temporary.*expected 301.*got 302/);
  assert.match(lines[2], /chain-start.*got 301 to .*\/blog\/new-post\/ \(a chain\)/);
  assert.match(lines[3], /to-gone.*should answer 200\tgot 410/);
  assert.match(lines[4], /hidden.*X-Robots-Tag: noindex/);
  assert.match(lines[5], /missing.*got 404/);
  assert.match(lines[6], /6 URL\(s\) checked, 6 mismatch\(es\)/);
});

test('--base runs the same map against another origin', async () => {
  const map = [
    'https://www.example.com/old-post/,301,https://www.example.com/blog/new-post/',
    'https://www.example.com/gone/,410,',
  ].join('\n');
  const { code, stdout } = await run(map, '--base', origin);
  assert.equal(code, 0, stdout);
  assert.match(stdout, new RegExp(`2 URL\\(s\\) checked against ${origin.replace(/[.:/]/g, '\\$&')}, 0 mismatch`));
});

test('an empty map is a failure, not a pass', async () => {
  const { code, stderr } = await run('old,status,target\n\n');
  assert.equal(code, 2);
  assert.match(stderr, /empty inventory is a failure/);
});

test('bad rows stop the run before any request', async () => {
  const map = [
    `${origin}/old-post/,301,`,
    `not-a-url,200,`,
    `${origin}/x/,500,${origin}/`,
    `${origin}/y/,ok,`,
  ].join('\n');
  const { code, stderr } = await run(map);
  assert.equal(code, 2);
  assert.match(stderr, /4 bad row\(s\)/);
  assert.match(stderr, /line 1: a 301 row needs a target/);
  assert.match(stderr, /line 2: not an absolute URL: not-a-url/);
  assert.match(stderr, /line 3: status 500 is not one of/);
  assert.match(stderr, /line 4: status "ok" is not a number/);
});

test('a timeout that a timer cannot hold is a wrong call', async () => {
  for (const timeout of ['1000.5', 'Infinity', '2147483648']) {
    const { code, stderr } = await run(`${origin}/,200,`, '--timeout', timeout);
    assert.equal(code, 2);
    assert.match(stderr, /--timeout must be/);
  }
});
