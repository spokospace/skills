// Screenshots, axe and layout checks for qa-screenshots. Run it through `qa.sh shots` (it installs the runtime and
// takes the lock).
//   node shots.mjs <out dir> <tag> <url>...   env FOCUS='<CSS selector>' (optional), QA_FOLD=1 (optional),
//                                             QA_STORAGE_STATE=<file> (optional: a signed-in session),
//                                             QA_WIDTHS=320,375,768,1440 (optional; 1440 must be one of them)
// Writes <tag>-<slug>-<width>.png (full page), <tag>-<slug>-<width>-focus.png (the FOCUS element, if found),
// <tag>-<slug>-<width>-fold.png (the first screen, 900 px high, with QA_FOLD),
// <tag>-axe.json (WCAG 2.0/2.1 A+AA violations at 1440 px, as it always was, so a run still compares with evidence
// taken by an older qa-screenshots), <tag>-meta.json (page heights and FOCUS boxes, read by qa-diff) and
// <tag>-checks.json (at every width: layout and readability findings from layout.mjs, axe violations with WCAG 2.2,
// and text contrast that axe left undecided, measured from pixels; read by qa-diff).
// Exit 0 = taken; 1 = a page did not accept the session in QA_STORAGE_STATE (no axe, meta or checks file is written
// and that page's pictures are removed);
// 2 = wrong call, unusable QA_STORAGE_STATE or QA_WIDTHS.
import { chromium } from 'playwright-core';
import { AxeBuilder } from '@axe-core/playwright';
import { PNG } from 'pngjs';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { QaError, movedAway, readStorageState } from './storage-state.mjs';
import { layoutChecks } from './layout.mjs';
import { backgroundContrast, glyphBackground, parseColor, required } from './contrast.mjs';

// 320 px is the width WCAG 1.4.10 (Reflow) names and where tables and long words break first; 1440 stays, the axe
// file and the PR's evidence section are taken there.
const WIDTHS = (process.env.QA_WIDTHS || '320,375,768,1440').split(',').map((w) => Number(w.trim()));
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const LEGACY_TAGS = new Set(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']); // what <tag>-axe.json has always held
const MIN_FONT = 12; // px, after transforms and zoom: smaller text is a finding
const CONTRAST_LIMIT = 400; // undecided texts measured from pixels, per page and width
const SCROLL_LIMIT = 30000; // px; a feed that keeps loading more content must not keep the browser (and the lock) forever
// The slug is built from path and query without the host, so shots of the same page from a dev server and from
// production pair up in qa-diff. A plain path (letters, digits, -, /) maps one to one: / becomes _ (/a-b/ -> a-b,
// /a/b/ -> a_b). Anything else (a query, %-encoded or other characters) gets a hash of path + query appended,
// e.g. /list?page=2 -> list-h1f2e3d4c.
const slugOf = (url) => {
  const { pathname, search } = new URL(url);
  const trim = (s) => s.replace(/^_+|_+$/g, '') || 'home';
  if (/^[a-z0-9/-]*$/i.test(pathname) && !search) return trim(pathname.replace(/\//g, '_'));
  return `${trim(pathname.replace(/[^a-z0-9-]+/gi, '_'))}-h${createHash('sha1').update(pathname + search).digest('hex').slice(0, 8)}`;
};

const [out, tag, ...urls] = process.argv.slice(2);
if (!out || !tag || !urls.length) {
  console.error('usage: qa-shots <out dir> <tag> <url>...');
  process.exit(2);
}
if (!WIDTHS.every((w) => Number.isInteger(w) && w >= 240 && w <= 3840) || !WIDTHS.includes(1440) || new Set(WIDTHS).size !== WIDTHS.length) {
  console.error(`QA_WIDTHS=${process.env.QA_WIDTHS}: give distinct widths from 240 to 3840 px, comma-separated, 1440 among them`);
  process.exit(2);
}
fs.mkdirSync(out, { recursive: true });
// QA_STORAGE_STATE: every page is opened with this session (cookies, localStorage). Checked before the browser
// starts; the file is only read, never copied or named in the output.
let storageState = null;
try {
  storageState = readStorageState(process.env.QA_STORAGE_STATE, out);
} catch (error) {
  if (!(error instanceof QaError)) throw error;
  console.error(error.message);
  process.exit(2);
}
// CHROME_PATH first (containers ship a system Chromium), then installed Chrome, then Playwright's own browser.
const launch = async () => {
  if (process.env.CHROME_PATH) return chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch {
    return chromium.launch();
  }
};
// Text axe could not judge (over an image, a gradient, a pseudo-element): captured with its letters shown and hidden;
// the pixels that differ are the letters, and the text colour is judged against what is behind them (contrast.mjs).
// Texts whose boxes overlap (a link inside a paragraph) are hidden in turns, so each capture shows the background of
// one text at a time; the page is captured in slices of CHUNK px, so a long page does not need one huge picture.
const CHUNK = 3000;
const MIN_GLYPH_PIXELS = 12; // fewer differing pixels: the text is covered or blends in, nothing to judge
const HIDE_TEXT = '[data-qa-hide] { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; caret-color: transparent !important; } text[data-qa-hide], tspan[data-qa-hide], textPath[data-qa-hide] { fill: transparent !important; stroke: transparent !important; }';
// In the page: find each text, read its colour and box, and put it in the first group where its box overlaps none.
function prepareContrast(selectors) {
  const clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const groups = [];
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const doc = document.documentElement;
  const range = document.createRange();
  const items = selectors.map((selector) => {
    let el = null;
    try {
      el = selector ? document.querySelector(selector) : null;
    } catch { /* not a plain CSS selector */ }
    if (!el) return { status: 'unmeasured' }; // in a frame or a shadow root
    // Decoration, which WCAG 1.4.3 exempts: aria-hidden text that no ancestor's aria-label repeats (as in layout.mjs).
    const hidden = el.closest('[aria-hidden="true"]');
    if (hidden) {
      const own = clean(hidden.textContent).toLowerCase();
      if (!own || !clean(hidden.parentElement?.closest('[aria-label]')?.getAttribute('aria-label')).toLowerCase().includes(own)) return { status: 'decorative' };
    }
    const s = getComputedStyle(el);
    if ((s.backgroundClip || s.webkitBackgroundClip) === 'text') return { status: 'unmeasured' }; // gradient text has no one colour
    let opacity = 1;
    for (let p = el; p; p = p.parentElement) opacity *= Number(getComputedStyle(p).opacity);
    let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      range.selectNodeContents(n);
      for (const q of range.getClientRects()) {
        if (q.width && q.height) [l, t, r, b] = [Math.min(l, q.left), Math.min(t, q.top), Math.max(r, q.right), Math.max(b, q.bottom)];
      }
    }
    const x = Math.max(0, Math.floor(l + scrollX));
    const y = Math.max(0, Math.floor(t + scrollY));
    const box = { x, y, width: Math.min(Math.ceil(r + scrollX), doc.scrollWidth) - x, height: Math.min(Math.ceil(b + scrollY), doc.scrollHeight) - y };
    if (!(box.width > 0 && box.height > 0)) return { status: 'unmeasured' };
    let group = groups.findIndex((boxes) => !boxes.some((other) => overlap(other, box)));
    if (group === -1) group = groups.push([]) - 1;
    groups[group].push(box);
    el.setAttribute('data-qa-contrast', String(group));
    return {
      status: 'ok', group, box, opacity, fontSize: s.fontSize, fontWeight: s.fontWeight, text: clean(el.textContent).slice(0, 60),
      color: el instanceof SVGElement ? s.fill : (s.webkitTextFillColor || s.color), // SVG text paints with fill
    };
  });
  return { items, height: doc.scrollHeight };
}
// In the page: hide the texts of one group (null: none, and with 'done' the marks go too). A text inside another
// group's text keeps its own letters.
function hideText(group) {
  for (const el of document.querySelectorAll('[data-qa-hide]')) el.removeAttribute('data-qa-hide');
  if (group === 'done') for (const el of document.querySelectorAll('[data-qa-contrast]')) el.removeAttribute('data-qa-contrast');
  if (typeof group !== 'number') return;
  const mark = (el) => {
    el.setAttribute('data-qa-hide', '');
    for (const child of el.children) if (!child.hasAttribute('data-qa-contrast')) mark(child);
  };
  document.querySelectorAll(`[data-qa-contrast="${group}"]`).forEach(mark);
}
async function undecidedContrast(page, nodes) {
  const summary = { undecided: nodes.length, measured: 0, failed: 0, decorative: 0, unmeasured: 0, skipped: Math.max(0, nodes.length - CONTRAST_LIMIT) };
  const findings = [];
  if (!nodes.length) return { summary, findings };
  const list = nodes.slice(0, CONTRAST_LIMIT);
  const style = await page.addStyleTag({ content: HIDE_TEXT });
  try {
    const { items, height } = await page.evaluate(prepareContrast, list.map((node) => (node.target?.length === 1 && typeof node.target[0] === 'string' ? node.target[0] : null)));
    const ready = [];
    items.forEach((item, i) => {
      if (item.status === 'decorative') summary.decorative += 1;
      else if (item.status !== 'ok') summary.unmeasured += 1;
      else ready.push({ ...item, selector: list[i].target[0], data: list[i].any?.find((c) => c.id === 'color-contrast')?.data ?? {} });
    });
    ready.sort((a, b) => a.box.y - b.box.y);
    const chunks = [];
    for (const item of ready) {
      const last = chunks.at(-1);
      if (last && item.box.y + Math.min(item.box.height, CHUNK) <= last.y + CHUNK) last.items.push(item);
      else chunks.push({ y: item.box.y, items: [item] });
    }
    for (const chunk of chunks) {
      const x0 = Math.min(...chunk.items.map((i) => i.box.x));
      const x1 = Math.max(...chunk.items.map((i) => i.box.x + i.box.width));
      const y1 = Math.min(height, Math.max(...chunk.items.map((i) => Math.min(i.box.y + i.box.height, chunk.y + CHUNK))));
      const clip = { x: x0, y: chunk.y, width: x1 - x0, height: y1 - chunk.y };
      const capture = async () => PNG.sync.read(await page.screenshot({ clip, fullPage: true, animations: 'disabled', caret: 'hide' }));
      try {
        await page.evaluate(hideText, null);
        const shown = await capture();
        for (const group of new Set(chunk.items.map((i) => i.group))) {
          await page.evaluate(hideText, group);
          const hidden = await capture();
          for (const item of chunk.items.filter((i) => i.group === group)) {
            item.done = true;
            const fg = parseColor(item.color);
            const box = { x: item.box.x - x0, y: item.box.y - chunk.y, width: item.box.width, height: Math.min(item.box.height, CHUNK) };
            const behind = glyphBackground(shown.data, hidden.data, shown.width, box);
            if (!fg || behind.length / 4 < MIN_GLYPH_PIXELS) {
              summary.unmeasured += 1;
              continue;
            }
            fg[3] *= item.opacity;
            const measured = backgroundContrast(fg, behind);
            const needs = required({ expected: item.data.expectedContrastRatio, fontSize: item.fontSize, fontWeight: item.fontWeight });
            summary.measured += 1;
            if (measured.worst >= needs) continue;
            summary.failed += 1;
            const worst = Math.round(measured.worst * 100) / 100;
            findings.push({
              check: 'contrast', key: item.text, where: item.selector, severity: 'high', metric: worst, worse: 'down',
              detail: `${worst}:1 against what is behind its letters (median ${Math.round(measured.median * 10) / 10}:1), needs ${needs}:1; axe could not decide (${item.data.messageKey ?? 'no reason given'})`,
            });
          }
        }
      } catch {
        summary.unmeasured += chunk.items.length - chunk.items.filter((i) => i.done).length; // the slice could not be captured
      }
    }
  } finally {
    await page.evaluate(hideText, 'done');
    await style.evaluate((el) => el.remove());
  }
  return { summary, findings };
}

const browser = await launch();
const axe = {};
const meta = {};
const checks = {};
let refused = null;
let refusedSlug = null;
// A site that does not accept the session answers with its sign-in page, at once or from a script a moment later;
// a picture of that page under the name of the page asked for would pass as evidence, so the run stops instead.
const stillThere = (url, page) => {
  if (storageState && movedAway(url, page.url())) {
    throw new QaError(`${tag} ${url}: the browser ended on ${page.url()}, so the session in QA_STORAGE_STATE was not accepted (expired, made for another host, or the account may not open this page). Nothing is kept for this page; if it always redirects there, pass the final address.`);
  }
};
try {
  for (const url of urls) {
    const slug = slugOf(url);
    refusedSlug = slug;
    meta[url] = { slug, widths: {} };
    checks[url] = { slug, widths: {} };
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', ...(storageState && { storageState }) });
      const page = await context.newPage();
      await page.goto(url, { waitUntil: 'load', timeout: 60000 });
      stillThere(url, page);
      const capped = await page.evaluate(async (limit) => { // reveals content loaded on scroll
        let y = 0;
        for (; y < document.body.scrollHeight && y < limit; y += 500) {
          window.scrollTo({ top: y, behavior: 'instant' }); // not animated by scroll-behavior: smooth
          await new Promise((r) => setTimeout(r, 150));
        }
        window.scrollTo({ top: 0, behavior: 'instant' });
        return y >= limit;
      }, SCROLL_LIMIT);
      if (capped) console.warn(`${tag} ${url} @${width}: page still growing at ${SCROLL_LIMIT} px, scrolled no further`);
      await page.waitForTimeout(1000);
      await page.evaluate(() => { // Google consent banner (production) covers the page: removed, no consent chosen
        document.querySelectorAll('.fc-consent-root').forEach((e) => e.remove());
        document.body.style.overflow = '';
      });
      stillThere(url, page); // again after the wait: a script on the page may have sent the browser to the sign-in page
      const focus = process.env.FOCUS ? page.locator(process.env.FOCUS).first() : null;
      const box = focus && (await focus.count())
        ? await focus.evaluate((e) => {
          const r = e.getBoundingClientRect();
          return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) };
        })
        : null;
      // QA_MASK: comma-separated selectors of parts that change on their own (animated canvas, rotating teasers);
      // Playwright paints them over with one colour in every screenshot, so they never count as a difference.
      const mask = (process.env.QA_MASK || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => page.locator(s));
      // QA_FOLD: the first screen alone, for pictures that are compared side by side (full pages differ in height).
      if (process.env.QA_FOLD === '1') await page.screenshot({ path: `${out}/${tag}-${slug}-${width}-fold.png`, mask });
      await page.screenshot({ path: `${out}/${tag}-${slug}-${width}.png`, fullPage: true, mask });
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      meta[url].widths[width] = { height, focus: box };
      const crop = `${out}/${tag}-${slug}-${width}-focus.png`;
      if (box) {
        await focus.scrollIntoViewIfNeeded();
        await focus.screenshot({ path: crop, mask });
      } else {
        fs.rmSync(crop, { force: true }); // a crop left by an earlier run must not stand in for this one
      }
      // After the pictures: the covered-text pass scrolls the page, and the contrast pass hides text for a moment.
      const { findings, stats } = await page.evaluate(layoutChecks, { minFont: MIN_FONT });
      const result = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      const counted = (list) => list.map((v) => `${v.id}: ${v.nodes.length}`);
      if (width === 1440) axe[url] = counted(result.violations.filter((v) => v.tags.some((t) => LEGACY_TAGS.has(t))));
      const contrast = await undecidedContrast(page, result.incomplete.find((v) => v.id === 'color-contrast')?.nodes ?? []);
      checks[url].widths[width] = {
        findings: [...findings, ...contrast.findings],
        axe: counted(result.violations),
        contrast: contrast.summary,
        ...(Object.keys(stats.dropped).length && { dropped: stats.dropped }),
      };
      await context.close();
    }
    const found = new Set(Object.values(checks[url].widths).flatMap((w) => w.findings.map((f) => `${f.check}|${f.key}`)));
    console.log(`${tag} ${url}: ${WIDTHS.join('/')} px${meta[url].widths[1440].focus ? ' + FOCUS' : process.env.FOCUS ? ' (FOCUS not found)' : ''}, axe ${axe[url].length}, layout ${found.size}${storageState ? ', signed in' : ''}`);
  }
} catch (error) {
  if (!(error instanceof QaError)) throw error;
  refused = error;
} finally {
  await browser.close();
}
if (refused) {
  // Nothing may stand in for the run that failed: not the axe and meta files of an earlier run with this tag,
  // and not the refused page's pictures, from an earlier run or from the widths taken before the refusal.
  for (const kind of ['axe', 'meta', 'checks']) fs.rmSync(`${out}/${tag}-${kind}.json`, { force: true });
  for (const width of WIDTHS) for (const part of ['', '-focus', '-fold']) fs.rmSync(`${out}/${tag}-${refusedSlug}-${width}${part}.png`, { force: true });
  console.error(refused.message);
  process.exit(1);
}
fs.writeFileSync(`${out}/${tag}-axe.json`, JSON.stringify(axe, null, 1));
fs.writeFileSync(`${out}/${tag}-meta.json`, JSON.stringify({ focusSelector: process.env.FOCUS || null, mask: process.env.QA_MASK || null, signedIn: Boolean(storageState), pages: meta }, null, 1));
fs.writeFileSync(`${out}/${tag}-checks.json`, JSON.stringify({ version: 1, minFont: MIN_FONT, axeTags: AXE_TAGS, pages: checks }, null, 1));
