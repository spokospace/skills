// Run: node --test "skills/**/*.test.mjs"
// layout.mjs in a real browser on small pages, each made to have one problem, or to look like one without having
// it (deliberate patterns that must stay quiet). Needs the qa-screenshots runtime (playwright-core; `sh qa.sh shots`
// installs it on first use) in $QA_HOME or $HOME/.cache/qa-screenshots, and a browser (CHROME_PATH, or an installed
// Chrome). Without the runtime the tests are skipped and say so.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { layoutChecks } from './layout.mjs';

const runtime = join(process.env.QA_HOME ?? join(homedir(), '.cache/qa-screenshots'), 'node_modules');
const skip = existsSync(join(runtime, 'playwright-core')) ? false : `qa-screenshots runtime is not installed in ${dirname(runtime)}`;

let browser;
before(async () => {
  if (skip) return;
  const { chromium } = await import(pathToFileURL(join(runtime, 'playwright-core/index.mjs')).href);
  if (process.env.CHROME_PATH) browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  else browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
});
after(async () => {
  await browser?.close();
});

/** Findings of layoutChecks on a page made of `body` (and `css`) at `width` px. */
async function check(body, { width = 375, css = '' } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 700 } });
  await page.setContent(`<!doctype html><html lang="en"><head><style>body{margin:0;font:16px/1.4 sans-serif}${css}</style></head><body>${body}</body></html>`);
  const { findings } = await page.evaluate(layoutChecks, { minFont: 12 });
  await page.close();
  return findings;
}
const checks = (findings) => findings.map((f) => f.check).sort();
const one = (findings, name) => {
  const hits = findings.filter((f) => f.check === name);
  assert.equal(hits.length, 1, `${name}: ${JSON.stringify(findings, null, 1)}`);
  return hits[0];
};
const LONG = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore.';

test('a plain page with a table that fits has nothing to report', { skip }, async () => {
  const findings = await check(`<main><h1>Title</h1><p>${LONG}</p>
    <table><thead><tr><th>Name</th><th>Size</th></tr></thead><tbody><tr><td>Alpha</td><td>12</td></tr></tbody></table></main>`);
  assert.deepEqual(findings, []);
});

test('the page scrolls sideways: one finding naming what sticks out', { skip }, async () => {
  const f = one(await check('<main><div class="wide" style="width:600px">wide block</div><p>text</p></main>'), 'page-scroll');
  assert.equal(f.severity, 'high');
  assert.match(f.where, /div\.wide/);
  assert.match(f.detail, /600px wide in a 375px window/);
});

test('overflow-x hidden on body: a control cut in half is reported, decoration and off-canvas panels are not', { skip }, async () => {
  const findings = await check(`<main>
      <button style="position:relative;left:300px;width:150px">Buy now</button>
      <div aria-hidden="true" style="position:absolute;left:250px;top:0;width:300px;height:300px;background:pink"></div>
      <nav style="position:absolute;left:400px;top:0;width:250px"><a href="/a">Menu link</a></nav>
    </main>`, { css: 'html,body{overflow-x:hidden}' });
  assert.deepEqual(checks(findings), ['cut-off']);
  assert.equal(findings[0].key, 'Buy now');
});

test('text cut by a box of fixed height is high, an ellipsis is low, hidden text is not cut', { skip }, async () => {
  const findings = await check(`<main>
      <button style="height:22px;overflow:hidden;width:120px">${LONG}</button>
      <p style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:100px">A title that is too long to fit</p>
      <div style="overflow:hidden;width:300px"><div style="display:flex;width:900px"><p style="width:300px">Slide one</p><p style="width:300px">Slide two, off to the side</p></div></div>
      <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">${LONG}</span>
    </main>`);
  const cut = findings.filter((f) => f.check === 'text-cut');
  assert.deepEqual(cut.map((f) => [f.severity, f.detail]).sort(), [['high', 'cut by button at the bottom'], ['low', 'cut by p with an ellipsis']], JSON.stringify(findings));
});

test('text under an opaque box is covered; a stretched link and a sticky header mid-page are not', { skip }, async () => {
  const filler = `<p>${LONG}</p>`.repeat(30);
  const findings = await check(`
    <header style="position:sticky;top:0;background:#fff;height:60px">Site</header>
    <main>
      <div style="position:relative"><p>Price list for this week</p><span style="position:absolute;top:0;left:0;width:300px;height:30px;background:#c00">SALE</span></div>
      <article style="position:relative"><h2>Card title</h2><p>Card text under a stretched link</p><a href="/x" class="stretched">Read</a></article>
      ${filler}
    </main>`, { css: '.stretched::after{content:"";position:absolute;inset:0}' });
  const covered = findings.filter((f) => f.check === 'text-covered');
  assert.deepEqual(covered.map((f) => f.key), ['Price list for this week'], JSON.stringify(findings));
  assert.match(covered[0].detail, /covered by span/);
});

test('a fixed header over the top of the content counts, as nothing can scroll it away', { skip }, async () => {
  const findings = await check(`<header style="position:fixed;top:0;left:0;right:0;height:80px;background:#fff">Site</header>
    <main><h1>Hidden headline</h1>${`<p>${LONG}</p>`.repeat(20)}</main>`);
  const f = one(findings, 'text-covered');
  assert.equal(f.key, 'Hidden headline');
  assert.match(f.detail, /fixed or sticky; no scroll position shows the text/);
});

test('a bar fixed at the bottom covers only what cannot scroll out from under it, smooth scrolling or not', { skip }, async () => {
  const bar = '<div style="position:fixed;left:0;right:0;bottom:0;height:120px;background:#123"><p style="color:#fff">We use cookies</p></div>';
  // Text at the bottom of the first screen scrolls up and out from under the bar, and the page leaves room for the
  // bar at its end: nothing to report.
  const scrolls = await check(`<main>${`<p>${LONG}</p>`.repeat(20)}</main>${bar}`, { css: 'html{scroll-behavior:smooth}body{padding-bottom:120px}' });
  assert.deepEqual(scrolls.filter((f) => f.check === 'text-covered'), []);
  // Without that room the end of the page stays under it: covered for good.
  const stuck = await check(`<main>${`<p>${LONG}</p>`.repeat(20)}</main><footer><p>Last line of the footer</p></footer>${bar}`, { css: 'html{scroll-behavior:smooth}' });
  const covered = stuck.filter((f) => f.check === 'text-covered');
  assert.ok(covered.some((f) => f.key === 'Last line of the footer'), JSON.stringify(covered));
  assert.ok(covered.length <= 2, JSON.stringify(covered)); // the footer and the paragraph above it, not the page
});

test('an icon box, an arrow faded out and letters in overflow: hidden spans do not count as covering or cutting text', { skip }, async () => {
  const findings = await check(`<main>
      <ul style="position:relative;list-style:none;padding:0">
        <li>Tag that sits under an arrow</li>
        <button style="position:absolute;left:0;top:0;width:40px;height:30px;opacity:0;background:#fff"><svg width="20" height="20"><path d="M0 0h20v20H0z"/></svg></button>
      </ul>
      <p style="position:relative">Text under an outline icon<svg style="position:absolute;left:0;top:0" width="200" height="40"><circle cx="190" cy="30" r="4" fill="none" stroke="#000"/></svg></p>
      <h1 aria-label="Hello world" style="line-height:.9"><span aria-hidden="true">${[...'Hello world'].map((c) => `<span style="display:inline-block;overflow:hidden"><span>${c === ' ' ? '&nbsp;' : c}</span></span>`).join('')}</span></h1>
    </main>`);
  assert.deepEqual(findings, []);
});

test('text left at opacity 0 in the content is invisible; a closed menu and gradient text are not', { skip }, async () => {
  const findings = await check(`
    <nav><ul style="opacity:0"><li><a href="/a">Menu item</a></li></ul></nav>
    <main>
      <p style="opacity:0">Faded in never</p>
      <h1 style="background:linear-gradient(90deg,#c00,#00c);-webkit-background-clip:text;background-clip:text;color:transparent">Gradient title</h1>
    </main>`);
  const f = one(findings, 'text-invisible');
  assert.equal(f.key, 'Faded in never');
});

test('small text counts after scaling; text in tables is left to the table checks', { skip }, async () => {
  const findings = await check(`<main>
      <p style="font-size:10px">Tiny print</p>
      <div style="transform:scale(.5);transform-origin:0 0"><p>Scaled down to eight pixels</p></div>
      <table><tr><td style="font-size:10px">cell</td><td>b</td></tr></table>
    </main>`);
  const f = one(findings, 'small-text');
  assert.equal(f.metric, 2);
  assert.match(f.detail, /smallest 8px/);
  assert.equal(one(findings, 'table-small-text').metric, 10);
});

test('a table wider than the window with nothing to scroll it', { skip }, async () => {
  const findings = await check(`<main><table style="width:640px"><caption>Prices</caption><tr><td>a</td><td>b</td></tr></table></main>`);
  const f = one(findings, 'table-overflow');
  assert.equal(f.key, 'Prices');
  assert.equal(f.severity, 'high');
});

test('a table three screens wide in its scroll box, with a first column that scrolls away', { skip }, async () => {
  const row = (cell) => `<tr>${[1, 2, 3, 4, 5, 6].map((n) => `<${cell}>Column ${n}</${cell}>`).join('')}</tr>`;
  const findings = await check(`<main><div style="overflow-x:auto"><table style="min-width:1200px"><thead>${row('th')}</thead><tbody>${row('td')}${row('td')}</tbody></table></div></main>`);
  assert.deepEqual(checks(findings), ['table-first-column', 'table-wide']);
  const wide = one(findings, 'table-wide');
  assert.equal(wide.severity, 'high');
  assert.ok(wide.metric > 3, String(wide.metric));
  assert.equal(wide.key, 'Column 1 | Column 2 | Column 3');
  // The same table with a sticky first column and a narrower width: only the ratio would be reported, and it is
  // under two screens, so nothing is.
  const fine = await check(`<main><div style="overflow-x:auto"><table style="min-width:600px"><thead>${row('th')}</thead><tbody>${row('td')}</tbody></table></div></main>`, { css: 'td:first-child,th:first-child{position:sticky;left:0;background:#fff}' });
  assert.deepEqual(fine, []);
});

test('cells that break words in the middle and cells that stand text in a tower', { skip }, async () => {
  const broken = await check(`<main><table style="width:100%;word-break:break-all"><tr>${'<td>Specification</td>'.repeat(8)}</tr></table></main>`, { width: 320 });
  const f = one(broken, 'table-broken-words');
  assert.equal(f.metric, 8);
  assert.equal(f.severity, 'high'); // one word over three lines or more
  assert.match(f.detail, /"Specification" over \d+ lines/);
  // A break after a hyphen or a slash is where a line may end: not a broken word.
  const hyphens = await check(`<main><table><tr><td style="width:90px">vercel-react-best-practices</td><td style="width:90px">read/write/delete</td><td>${LONG}</td></tr></table></main>`);
  assert.deepEqual(hyphens.filter((x) => x.check === 'table-broken-words'), []);
  const tower = await check(`<main><table><tr><td style="width:40px">Lorem ipsum dolor sit amet</td><td>${LONG}</td></tr></table></main>`);
  assert.equal(one(tower, 'table-narrow-column').metric, 1);
});

test('a header row hidden on phones needs a label in every cell', { skip }, async () => {
  const table = (cells) => `<main><table><thead style="display:none"><tr><th>Model</th><th>Price</th><th>Stock</th></tr></thead>
    <tbody><tr>${cells}</tr></tbody></table></main>`;
  assert.equal(one(await check(table('<td>X1</td><td>99</td><td>4</td>')), 'table-headers-hidden').severity, 'high');
  // Labels from data-label through ::before, or written in the cell, are enough.
  const viaBefore = await check(table('<td data-label="Model">X1</td><td data-label="Price">99</td><td data-label="Stock">4</td>'), { css: 'td::before{content:attr(data-label) ": "}' });
  assert.deepEqual(viaBefore, []);
  const inCell = await check(table('<td><b>Model</b> X1</td><td><b>Price</b> 99</td><td><b>Stock</b> 4</td>'));
  assert.deepEqual(inCell, []);
});

test('a small span inside a paragraph of normal text counts, and so does a line cut in a box that scrolls sideways', { skip }, async () => {
  const small = one(await check(`<main><p>${LONG} <span style="font-size:9px">Terms apply</span></p></main>`), 'small-text');
  assert.match(small.detail, /9px: "Lorem ipsum/);
  const cut = one(await check(`<main><div style="overflow-x:auto;overflow-y:hidden;height:22px;width:200px"><p style="margin:0">${LONG}</p></div></main>`), 'text-cut');
  assert.match(cut.detail, /at the bottom/);
});

test('body overflow reaches the window only while html leaves overflow visible', { skip }, async () => {
  // With overflow on html, body's own overflow-x: hidden clips body, not the window: a body wider than the window
  // still scrolls the page.
  const f = one(await check('<main><p>text</p></main>', { css: 'html{overflow-y:scroll} body{overflow-x:hidden;min-width:600px}' }), 'page-scroll');
  assert.match(f.detail, /in a 375px window/);
});

test('a ::before label that is not displayed is no label', { skip }, async () => {
  const table = `<main><table><thead style="display:none"><tr><th>Model</th><th>Price</th><th>Stock</th></tr></thead>
    <tbody><tr><td data-label="Model">X1</td><td data-label="Price">99</td><td data-label="Stock">4</td></tr></tbody></table></main>`;
  const findings = await check(table, { css: 'td::before{content:attr(data-label) ": ";display:none}' });
  assert.equal(one(findings, 'table-headers-hidden').severity, 'high');
});
