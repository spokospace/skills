// Run from a project that has parse5 installed: node --test '<skills>/skills/page-quality-review/scripts/*.test.mjs'
// (in a checkout without parse5 these tests are skipped, not failed).
// Serves an old and a new version of a small site and checks what the comparison reports.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { keptShare } from './page-facts.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), 'page-facts.mjs');
const root = mkdtempSync(join(tmpdir(), 'page-facts-'));
let hasParse5 = true;
try {
  createRequire(join(process.cwd(), 'package.json')).resolve('parse5');
} catch {
  hasParse5 = false;
}
const skip = hasParse5 ? false : 'parse5 is not installed in the working directory';

const BODY = 'We drove the car for two winters and measured the heater every week, with the results in the table below. '.repeat(5);
const page = ({ title = 'Heater test', body = BODY, author = 'Jan Żółty', byline = author, modified = '2024-02-01', h2 = 'Results', table = true, footer = '<a href="/o-nas/">O nas</a> <a href="/zwroty">Zwroty i reklamacje</a> <a href="mailto:a@example.com">mail</a>' } = {}) =>
  `<!doctype html><title>${title}</title><header><nav>Menu words that are not content</nav></header>
  <main><h1>${title}</h1><p>${byline}</p><h2>${h2}</h2><p>${body}</p>${table ? '<table><tr><td>1</td></tr></table>' : ''}</main><footer>${footer}</footer>
  <script type="application/ld+json">${JSON.stringify({ '@graph': [
    { '@type': 'Person', '@id': '#p', name: author },
    { '@type': 'Article', author: { '@id': '#p' }, datePublished: '2024-01-01', dateModified: modified },
  ] })}</script>`;

let pages = {};
let redirects = {};
let requests = 0;
const server = createServer((request, response) => {
  requests++;
  if (redirects[request.url]) return response.writeHead(301, { location: redirects[request.url] }).end();
  const html = pages[request.url];
  response.writeHead(html ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(html ?? 'gone');
});
let origin;
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  rmSync(root, { recursive: true, force: true });
});

const run = (...args) => new Promise((resolve) => {
  const child = spawn(process.execPath, [script, ...args]);
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stderr += chunk));
  child.on('close', (status) => resolve({ status, stdout, stderr }));
});
const write = (name, content) => {
  writeFileSync(join(root, name), content);
  return join(root, name);
};
async function snapshot(name, paths) {
  const out = join(root, name);
  const result = await run('snapshot', write(`${name}.txt`, paths.map((path) => origin + path).join('\n')), '--out', out);
  assert.equal(result.status, 0, result.stderr);
  return out;
}

test('keptShare counts repeated words and ignores case and diacritics', () => {
  assert.equal(keptShare('a a b c', 'A b'), 0.5);
  assert.equal(keptShare('Żółty', 'zolty'), 1);
  assert.equal(keptShare('', 'x'), 1);
});

test('show reports the facts of a file, without the menu in the main text', { skip }, async () => {
  const result = await run('show', write('page.html', page()));
  assert.equal(result.status, 0, result.stderr);
  const [facts] = JSON.parse(result.stdout);
  assert.equal(facts.region, 'main');
  assert.equal(facts.h1.length, 1);
  assert.equal(facts.words, 5 * 20 + 2 + 2 + 1 + 1);
  assert.deepEqual(facts.authors, ['Jan Żółty']);
  assert.equal(facts.authorVisible, true);
  assert.equal(facts.dateModified, '2024-02-01');
  assert.deepEqual(facts.trustLinks, { about: '/o-nas/', returns: '/zwroty', mailto: 'mailto:a@example.com' });
  assert.equal(facts.media.tables, 1);
  assert.equal(facts.text, undefined);
});

test('an unchanged page moved by a 301 has no findings; a removed page is skipped', { skip }, async () => {
  pages = { '/old': page(), '/gone': page() };
  const file = await snapshot('same.json', ['/old', '/gone']);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).pages[`${origin}/old`].html, page());
  pages = { '/new': page() };
  const map = write('map.csv', `old,status,target\n${origin}/old,301,${origin}/new\n${origin}/gone,410,\n`);
  const result = await run('compare', file, '--map', map);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /1 page\(s\) compared, 1 removed on purpose, 0 with findings/);
});

test('everything a redesign lost is reported', { skip }, async () => {
  pages = { '/a': page(), '/b': page(), '/c': page(), '/d': page() };
  const file = await snapshot('lost.json', ['/a', '/b', '/c', '/d']);
  pages = {
    '/a': page({ title: 'Heaters', body: 'Buy our heaters.', author: 'admin', h2: 'Offer', table: false, footer: '' }),
    '/b': page({ modified: '2026-12-01' }),
    '/c': page({ byline: '' }),
  };
  const { status, stdout } = await run('compare', file);
  assert.equal(status, 1);
  for (const rule of ['main-text', 'title', 'h1', 'sections', 'author', 'trust-links', 'media']) assert.match(stdout, new RegExp(`/a\t${rule}\t`));
  assert.match(stdout, /\/b\tdate-modified\t2024-02-01 -> 2026-12-01, but the text is the same/);
  assert.match(stdout, /\/c\tauthor\tonly in the markup, not visible: Jan Żółty/);
  assert.match(stdout, /\/d\tunreadable\tstatus 404/);
  assert.match(stdout, /4 page\(s\) compared, 0 removed on purpose, 4 with findings/);
});

test('a redesign that adds <main> compares the same content; two old pages may share a target', { skip }, async () => {
  const body = `<h1>t</h1><p>${BODY}</p>`;
  const old = `<!doctype html><title>t</title><header>Shop name</header><div>${body}</div><aside>Advert</aside><footer>Impressum</footer>`;
  pages = { '/a': old, '/b': old };
  const file = await snapshot('region.json', ['/a', '/b']);
  pages = { '/new': `<!doctype html><title>t</title><header>Shop name</header><main>${body}</main><footer>Impressum</footer>` };
  const map = write('shared.csv', `old,status,target\n${origin}/a,301,${origin}/new\n${origin}/b,301,${origin}/new\n`);
  requests = 0;
  const result = await run('compare', file, '--map', map);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(requests, 1);
  assert.match(result.stdout, /2 old page\(s\) had no recognised/);
  assert.match(result.stdout, /2 page\(s\) compared/);
});

test('a lost image is reported when images have only srcset or share a placeholder', { skip }, async () => {
  const withImages = (...tags) => page().replace('</main>', `${tags.join('')}</main>`);
  const lazy = '<img src="data:image/gif;base64,R0lGOD" data-src="/x.webp">';
  pages = { '/srcset': withImages('<img srcset="/a.webp 1x">', '<img srcset="/b.webp 1x">'), '/lazy': withImages(lazy, lazy) };
  const file = await snapshot('images.json', ['/srcset', '/lazy']);
  pages = { '/srcset': withImages('<img srcset="/a.webp 1x">'), '/lazy': withImages(lazy) };
  const { stdout } = await run('compare', file);
  assert.match(stdout, /\/srcset\tmedia\timages: 2 -> 1/);
  assert.match(stdout, /\/lazy\tmedia\timages: 2 -> 1/);
});

test('a wrong map row stops the comparison; a URL list may have other columns', { skip }, async () => {
  pages = { '/a': page(), '/b': page() };
  const file = await snapshot('rows.json', ['/a', '/b']);
  for (const row of [`${origin}/a,500,`, `${origin}/a,30l,${origin}/b`, `${origin}/a,,`, `${origin}/a,301,`]) {
    const { status, stderr } = await run('compare', file, '--map', write('wrong.csv', `old,status,target\n${row}\n`));
    assert.equal(status, 2, row);
    assert.match(stderr, /wrong\.csv, line 2/);
  }
  const clicks = write('clicks.csv', `url,clicks\n${origin}/a,512\n`);
  assert.equal((await run('snapshot', clicks, '--out', join(root, 'clicks.json'))).status, 0);
});

test('a real update may move the date', { skip }, async () => {
  pages = { '/a': page() };
  const file = await snapshot('update.json', ['/a']);
  pages = { '/a': page({ modified: '2026-12-01', body: `${BODY} In the third winter the heater failed and we replaced it with a newer one from another maker.` }) };
  const result = await run('compare', file);
  assert.equal(result.status, 0, result.stdout);
});

test('the dates and author of comments and related items do not stand in for the page', { skip }, async () => {
  const withComment = (published, commenter) => page().replace('</main>', `</main><script type="application/ld+json">${JSON.stringify({
    '@type': 'BlogPosting', author: 'Jan Żółty', datePublished: published,
    comment: [{ '@type': 'Comment', author: { name: commenter }, datePublished: '2026-12-10' }],
  })}</script>`).replace(/"datePublished":"2024-01-01",/, '');
  pages = { '/moved': withComment('2018-12-05', 'Guest'), '/same': withComment('2018-12-06T00:30:00+01:00', 'Guest') };
  const file = await snapshot('comments.json', ['/moved', '/same']);
  pages = { '/moved': withComment('2026-12-01', 'Guest'), '/same': withComment('2018-12-05T23:30:00Z', 'Other') };
  const { stdout } = await run('compare', file);
  assert.match(stdout, /\/moved\tdate-published\t2018-12-05 -> 2026-12-01/);
  assert.match(stdout, /1 with findings, 1 finding\(s\)/);
});

test('a visible date, a redirect and an old charset are handled', { skip }, async () => {
  const dated = (day) => page().replace('</h1>', `</h1><time datetime="${day}">x</time>`);
  const iso = '<!doctype html><meta charset="iso-8859-2"><title>Za\xBF\xF3\xB3\xE6</title><main><h1>Za\xBF\xF3\xB3\xE6</h1></main>';
  const write8 = join(root, 'iso.html');
  writeFileSync(write8, Buffer.from(iso, 'latin1'));
  assert.equal(JSON.parse((await run('show', write8)).stdout)[0].title, 'Zażółć');
  pages = { '/date': dated('2018-12-05'), '/a': page() };
  const file = await snapshot('visible.json', ['/date', '/a']);
  pages = { '/date': dated('2026-12-16'), '/b': page() };
  redirects = { '/a': '/b' };
  const { stdout } = await run('compare', file);
  redirects = {};
  assert.match(stdout, /\/date\tdate-visible\t2018-12-05 -> 2026-12-16/);
  assert.match(stdout, /\/a\tredirected\tto http:\S+\/b/);
  assert.match(stdout, /2 finding\(s\)/);
});

test('trust links, consent banners, asides and one related article are told apart', { skip }, async () => {
  const links = '<a href="/pl/tag/zwrotnice/">Zwrotnice</a><a href="/glossary/">All terms</a><a href="/terms/">Terms</a><a href="/o-stronie/">O stronie</a><a href="/x/"><span>Worldwide shipping</span><span>Parts from Allegro</span></a>';
  const file = write('links.html', `<!doctype html><title>t</title><main><div id="consent-banner">Cookies and analytics</div><h1>t</h1><aside>Danger: hot coolant</aside></main>${links}`);
  const related = write('related.html', `<!doctype html><title>t</title><body><h1>t</h1><p>${BODY}</p><article>Related post</article></body>`);
  const [facts, other] = JSON.parse((await run('show', file, related)).stdout);
  assert.deepEqual(facts.trustLinks, { terms: '/terms/', about: '/o-stronie/' });
  assert.equal(facts.words, 4);
  assert.equal(other.region, 'body');
  assert.deepEqual(other.h1, ['t']);
});

test('wrong calls and empty inventories exit with 2', { skip }, async () => {
  assert.equal((await run()).status, 2);
  for (const timeout of ['1000.5', 'Infinity', '2147483648', '999']) {
    const { status, stderr } = await run('show', '--timeout', timeout, join(root, 'none.html'));
    assert.equal(status, 2);
    assert.match(stderr, /--timeout must be/);
  }
  assert.equal((await run('snapshot', write('bad.txt', 'example.com/first/\nhttps://example.com/'), '--out', join(root, 'x.json'))).status, 2);
  assert.equal((await run('snapshot', write('empty.txt', ''), '--out', join(root, 'x.json'))).status, 2);
  assert.equal((await run('compare', write('none.json', '{"pages":{}}'))).status, 2);
  pages = {};
  const missing = await run('show', `${origin}/missing`);
  assert.equal(JSON.parse(missing.stdout)[0].status, 404);
  assert.equal((await run('show', 'http://127.0.0.1:1/')).status, 2);
});
