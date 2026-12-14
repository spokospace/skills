// Run from a project that has parse5 installed: node --test '<skills>/skills/seo-deploy-check/scripts/*.test.mjs'
// (in a checkout without parse5 these tests are skipped, not failed).
// Builds a small dist/ in a temporary directory and checks that check-seo.mjs passes the clean
// pages and reports each broken rule and each kind of bad exception.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'check-seo.mjs');
const root = mkdtempSync(join(tmpdir(), 'check-seo-'));
after(() => rmSync(root, { recursive: true, force: true }));

let hasParse5 = true;
try {
  createRequire(join(process.cwd(), 'package.json')).resolve('parse5');
} catch {
  hasParse5 = false;
}
const skip = hasParse5 ? false : 'parse5 is not installed in the working directory';

const page = ({ canonical = ['https://example.com/'], robots = null, jsonLd = ['{"@type":"WebSite"}'] } = {}) =>
  `<!doctype html><html><head><title>t</title>${robots ? `<meta name=robots content="${robots}">` : ''}` +
  canonical.map((href) => `<link rel=canonical href="${href}">`).join('') +
  jsonLd.map((json) => `<script type="application/ld+json">${json}</script>`).join('') +
  '</head><body><p>x</p></body></html>';

function site(name, files, exceptions) {
  const dist = join(root, name, 'dist');
  for (const [path, html] of Object.entries(files)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true });
    writeFileSync(join(dist, path), html);
  }
  const args = ['--dist', dist, '--origin', 'https://example.com'];
  if (exceptions) {
    const file = join(root, name, 'seo-exceptions.json');
    writeFileSync(file, typeof exceptions === 'string' ? exceptions : JSON.stringify(exceptions));
    args.push('--exceptions', file);
  }
  return args;
}

const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: process.cwd() });

test('clean pages and honoured exceptions pass', { skip }, () => {
  const args = site('clean', {
    'index.html': page(),
    'blog/post/index.html': page({ canonical: ['https://example.com/blog/post/'] }),
    '404.html': page({ canonical: [], robots: 'noindex' }),
    'syndicated/index.html': page({ canonical: ['https://partner.example.org/original/'] }),
    'tag/astro/index.html': page({ canonical: ['https://example.com/tag/astro/'], robots: 'noindex, follow' }),
    'tag/astro/page/2/index.html': page({ canonical: ['https://example.com/tag/astro/page/2/'], robots: 'noindex' }),
    'about/index.html': '<!doctype html><meta http-equiv="refresh" content="0;url=/about-me/">',
  }, {
    '404.html': { reason: 'Not found page.', reviewBy: '2999-01-01', expectNoindex: true, allowMissingCanonical: true },
    'syndicated/index.html': { reason: 'Republished with the original as canonical.', reviewBy: '2999-01-01', allowCrossOriginCanonical: true },
    'tag/**': { reason: 'Tag listings are thin.', reviewBy: '2999-01-01', expectNoindex: true },
  });
  const result = run(args);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /6 page\(s\), 1 redirect stub\(s\) skipped, 6 JSON-LD block\(s\), 3 exception\(s\), 0 error\(s\)/);
});

test('every broken rule is reported with the file and the value', { skip }, () => {
  const args = site('broken', {
    'index.html': page(),
    'a-noindex/index.html': page({ robots: 'noindex, follow' }),
    'b-googlebot/index.html': page({ robots: null }).replace('<title>', '<meta name="googlebot" content="none"><title>'),
    'c-staging/index.html': page({ canonical: ['https://staging.example.com/c/'] }),
    'd-two/index.html': page({ canonical: ['https://example.com/d/', 'https://example.com/d2/'] }),
    'e-relative/index.html': page({ canonical: ['/e/'] }),
    'f-none/index.html': page({ canonical: [] }),
    'g-jsonld/index.html': page({ jsonLd: ['{"@type": "WebSite",}'] }),
    'thanks/index.html': page(),
    'old/index.html': page({ robots: 'noindex' }),
    'tag/php/index.html': page({ canonical: ['https://example.com/tag/php/'] }),
  }, {
    'thanks/index.html': { reason: 'Form confirmation.', reviewBy: '2999-01-01', expectNoindex: true },
    'old/index.html': { reason: 'Archive.', reviewBy: '2020-01-01', expectNoindex: true },
    'gone/index.html': { reason: 'Removed campaign.', reviewBy: '2999-01-01', expectNoindex: true },
    'tag/*/index.html': { reason: 'Tag listings are thin.', reviewBy: '2999-01-01', expectNoindex: true },
    'campaign/**': { reason: 'Old campaign pages.', reviewBy: '2999-01-01', expectNoindex: true },
  });
  const result = run(args);
  assert.equal(result.status, 1, result.stdout);
  const expected = [
    /a-noindex\/index\.html: noindex on an indexable page/,
    /b-googlebot\/index\.html: noindex on an indexable page/,
    /c-staging\/index\.html: canonical leaves the production origin: https:\/\/staging\.example\.com\/c\//,
    /d-two\/index\.html: expected one canonical, found 2/,
    /e-relative\/index\.html: canonical must be an absolute http\(s\) URL, got "\/e\/"/,
    /f-none\/index\.html: expected one canonical, found 0/,
    /g-jsonld\/index\.html: JSON-LD does not parse/,
    /thanks\/index\.html: expected meta noindex \(Form confirmation\.\)/,
    /old\/index\.html: exception expired on 2020-01-01/,
    /gone\/index\.html: stale exception, the file is gone/,
    /tag\/php\/index\.html: expected meta noindex \(Tag listings are thin\.\)/,
    /campaign\/\*\*: stale rule, it matches no file/,
  ];
  for (const pattern of expected) assert.match(result.stderr, pattern);
  assert.match(result.stdout, /12 error\(s\)/);
});

test('wrong calls and an empty dist exit with 2', { skip }, () => {
  assert.equal(run(['--dist', root]).status, 2, 'no --origin');
  mkdirSync(join(root, 'empty', 'dist'), { recursive: true });
  const empty = run(['--dist', join(root, 'empty', 'dist'), '--origin', 'https://example.com']);
  assert.equal(empty.status, 2);
  assert.match(empty.stderr, /examined nothing is broken/);
  const badExceptions = run(site('bad-exceptions', { 'index.html': page() }, { 'x.html': { reviewBy: 'soon', skip: true } }));
  assert.equal(badExceptions.status, 2);
  assert.match(badExceptions.stderr, /unknown key "skip"/);
  assert.match(badExceptions.stderr, /needs a reason/);
  assert.match(badExceptions.stderr, /YYYY-MM-DD/);
});
