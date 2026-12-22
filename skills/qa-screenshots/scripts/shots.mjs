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

// 320 px is the width WCAG 1.4.10 (Reflow) names and where tables and long words break first; 1440 stays: the axe
// file is taken there, and evidence.sh finds the pages by it.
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
// one text at a time. Text in the page is captured in slices of CHUNK px of a full-page picture, with the fixed and
// sticky bars that float over it hidden. Text in such a bar (a header, a dock, a footer revealed at the end) is
// captured in the window where the bar shows, with the other bars hidden: a full-page picture puts a fixed element
// where it sits at the top of the page, and a sticky one where it is stuck at that moment.
const CHUNK = 3000;
const MIN_GLYPH_PIXELS = 12; // fewer differing pixels: the text is covered or blends in, nothing to judge
const MAX_GLYPH_SHARE = 0.6; // letters cover a fraction of their box; more than this changed, and it was not them
const HIDE_TEXT = '[data-qa-hide] { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; caret-color: transparent !important; } text[data-qa-hide], tspan[data-qa-hide], textPath[data-qa-hide] { fill: transparent !important; stroke: transparent !important; } [data-qa-off], [data-qa-off] * { visibility: hidden !important; }';
// In the page: resolve each text, read its colour and mark it (data-qa-text). Marks the outermost fixed and sticky
// elements too (data-qa-fixed, data-qa-sticky): the ones that float over the page (data-qa-overlay; not a layer
// behind it, z-index under 0, nor one that fills the window with a background of its own) are hidden while other
// text is captured.
function prepareContrast(selectors) {
  const clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  let roots = 0;
  for (const el of document.body.querySelectorAll('*')) {
    const s = getComputedStyle(el);
    if (!['fixed', 'sticky'].includes(s.position) || el.parentElement.closest('[data-qa-fixed]')) continue;
    const r = el.getBoundingClientRect();
    el.setAttribute('data-qa-fixed', String(roots++));
    if (s.position === 'sticky') el.setAttribute('data-qa-sticky', '');
    const backdrop = r.width * r.height >= 0.9 * innerWidth * innerHeight && (s.backgroundImage !== 'none' || !/^rgba\([^)]*,\s*0\)$|^transparent$/.test(s.backgroundColor));
    if ((s.zIndex === 'auto' || Number(s.zIndex) >= 0) && !backdrop) el.setAttribute('data-qa-overlay', '');
  }
  return selectors.map((selector, i) => {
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
    // Opacity on the text or an ancestor fades its letters; it fades a background painted inside that ancestor too,
    // and then the letters and what is behind them are blended in one layer that the pixels cannot take apart.
    let opacity = 1;
    let painted = false;
    for (let p = el; p; p = p.parentElement) {
      const ps = getComputedStyle(p);
      painted ||= ps.backgroundImage !== 'none' || !/^rgba\([^)]*,\s*0\)$|^transparent$/.test(ps.backgroundColor);
      if (Number(ps.opacity) < 1 && painted) return { status: 'unmeasured' };
      opacity *= Number(ps.opacity);
    }
    el.setAttribute('data-qa-text', String(i));
    return {
      status: 'ok', index: i, fixed: el.closest('[data-qa-fixed]')?.getAttribute('data-qa-fixed') ?? null,
      opacity, fontSize: s.fontSize, fontWeight: s.fontWeight, text: clean(el.textContent).slice(0, 60),
      color: el instanceof SVGElement ? s.fill : (s.webkitTextFillColor || s.color), // SVG text paints with fill
    };
  });
}
// In the page: the boxes of the given texts where they are now, in page coordinates (or the window's, `inWindow`),
// each put in the first group where its box overlaps no other; marks each text with its group (data-qa-contrast).
function boxContrast({ indices, inWindow }) {
  const doc = document.documentElement;
  const [dx, dy] = inWindow ? [0, 0] : [scrollX, scrollY];
  const [maxX, maxY] = inWindow ? [doc.clientWidth, innerHeight] : [doc.scrollWidth, doc.scrollHeight];
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const range = document.createRange();
  const groups = [];
  const boxes = {};
  for (const i of indices) {
    const el = document.querySelector(`[data-qa-text="${i}"]`);
    let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      range.selectNodeContents(n);
      for (const q of range.getClientRects()) {
        if (q.width && q.height) [l, t, r, b] = [Math.min(l, q.left), Math.min(t, q.top), Math.max(r, q.right), Math.max(b, q.bottom)];
      }
    }
    const x = Math.max(0, Math.floor(l + dx));
    const y = Math.max(0, Math.floor(t + dy));
    const box = { x, y, width: Math.min(Math.ceil(r + dx), maxX) - x, height: Math.min(Math.ceil(b + dy), maxY) - y };
    if (!(box.width > 0 && box.height > 0)) continue; // no text on screen
    let group = groups.findIndex((list) => !list.some((other) => overlap(other, box)));
    if (group === -1) group = groups.push([]) - 1;
    groups[group].push(box);
    el.setAttribute('data-qa-contrast', String(group));
    boxes[i] = { box, group };
  }
  return boxes;
}
// In the page: hide the letters of one group (a number), or of none (null): each text with the descendants that
// share its colour. A descendant of another colour (a highlight, a badge) or of another group keeps its letters: its
// colour and shadow, which it may inherit from the hidden text, are pinned in its inline style while the group is
// hidden (the style it had is kept in data-qa-kept). 'reset' also drops the groups.
function hideText(group) {
  for (const el of document.querySelectorAll('[data-qa-hide]')) el.removeAttribute('data-qa-hide');
  for (const el of document.querySelectorAll('[data-qa-kept]')) {
    const kept = el.getAttribute('data-qa-kept');
    if (kept === 'none') el.removeAttribute('style');
    else el.setAttribute('style', kept.slice(2));
    el.removeAttribute('data-qa-kept');
  }
  if (group === 'reset') for (const el of document.querySelectorAll('[data-qa-contrast]')) el.removeAttribute('data-qa-contrast');
  if (typeof group !== 'number') return;
  const hide = [];
  const keep = [];
  const colorOf = (el) => {
    const s = getComputedStyle(el);
    return el instanceof SVGElement ? s.fill : (s.webkitTextFillColor || s.color);
  };
  const walk = (el, color) => {
    hide.push(el);
    for (const child of el.children) {
      const own = child.getAttribute('data-qa-contrast');
      if (own === String(group)) continue; // a text of this group itself, walked from its own colour
      if (own === null && colorOf(child) === color) walk(child, color);
      else keep.push(child);
    }
  };
  document.querySelectorAll(`[data-qa-contrast="${group}"]`).forEach((el) => walk(el, colorOf(el)));
  // Pinned values are inherited by the kept text's own descendants: the fill colour stays currentcolor where it was
  // the text colour (a link inside keeps its own colour), and fill and stroke are pinned on SVG text only.
  const pins = keep.map((el) => {
    const s = getComputedStyle(el);
    const values = { color: s.color, '-webkit-text-fill-color': s.webkitTextFillColor === s.color ? 'currentcolor' : s.webkitTextFillColor };
    if (s.textShadow !== 'none') values['text-shadow'] = s.textShadow;
    if (el instanceof SVGElement) Object.assign(values, { fill: s.fill, stroke: s.stroke });
    return [el, values];
  });
  for (const [el, values] of pins) {
    el.setAttribute('data-qa-kept', el.hasAttribute('style') ? `s:${el.getAttribute('style')}` : 'none');
    for (const [name, value] of Object.entries(values)) el.style.setProperty(name, value, 'important');
  }
  for (const el of hide) el.setAttribute('data-qa-hide', '');
}
// In the page: hide the floating bars except the one with id `keep` ('all' shows them again, 'done' clears every mark).
function setOverlays(keep) {
  for (const el of document.querySelectorAll('[data-qa-off]')) el.removeAttribute('data-qa-off');
  if (keep === 'done') {
    for (const name of ['data-qa-text', 'data-qa-contrast', 'data-qa-hide', 'data-qa-fixed', 'data-qa-sticky', 'data-qa-overlay']) {
      for (const el of document.querySelectorAll(`[${name}]`)) el.removeAttribute(name);
    }
  }
  if (keep === 'all' || keep === 'done') return;
  for (const el of document.querySelectorAll('[data-qa-overlay]')) if (el.getAttribute('data-qa-fixed') !== keep) el.setAttribute('data-qa-off', '');
}
// Captures `clip` with every text shown (twice: pixels that change on their own do not count), then with each group
// hidden in turn, and judges the texts of `items` (each with its box in the same coordinates as `clip`).
async function judgeSlice(page, clip, fullPage, items, summary, findings) {
  const capture = async () => PNG.sync.read(await page.screenshot({ clip, fullPage, animations: 'disabled', caret: 'hide' }));
  let done = 0;
  try {
    await page.evaluate(hideText, null);
    const shown = await capture();
    const again = await capture();
    for (const group of new Set(items.map((i) => i.group))) {
      await page.evaluate(hideText, group);
      const hidden = await capture();
      for (const item of items.filter((i) => i.group === group)) {
        done += 1;
        const fg = parseColor(item.color);
        const box = { x: item.box.x - clip.x, y: item.box.y - clip.y, width: item.box.width, height: Math.min(item.box.height, clip.height) };
        const behind = glyphBackground(shown.data, hidden.data, shown.width, box, again.data);
        if (!fg || behind.pixels.length / 4 < MIN_GLYPH_PIXELS || behind.share > MAX_GLYPH_SHARE) {
          summary.unmeasured += 1;
          continue;
        }
        fg[3] *= item.opacity;
        const measured = backgroundContrast(fg, behind.pixels);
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
    summary.unmeasured += items.length - done; // the slice could not be captured
  }
}
const around = (items) => {
  const x = Math.min(...items.map((i) => i.box.x));
  const y = Math.min(...items.map((i) => i.box.y));
  return { x, y, width: Math.max(...items.map((i) => i.box.x + i.box.width)) - x, height: Math.max(...items.map((i) => i.box.y + i.box.height)) - y };
};
async function undecidedContrast(page, nodes) {
  const summary = { undecided: nodes.length, measured: 0, failed: 0, decorative: 0, unmeasured: 0, skipped: Math.max(0, nodes.length - CONTRAST_LIMIT) };
  const findings = [];
  if (!nodes.length) return { summary, findings };
  const list = nodes.slice(0, CONTRAST_LIMIT);
  let style;
  try {
    style = await page.addStyleTag({ content: HIDE_TEXT }); // a Content-Security-Policy can refuse it
  } catch (error) {
    summary.unmeasured += list.length;
    console.warn(`contrast from pixels not measured on ${page.url()}: ${error.message.split('\n')[0]}`);
    return { summary, findings };
  }
  try {
    const prepared = await page.evaluate(prepareContrast, list.map((node) => (node.target?.length === 1 && typeof node.target[0] === 'string' ? node.target[0] : null)));
    const ready = [];
    prepared.forEach((item, i) => {
      if (item.status === 'decorative') summary.decorative += 1;
      else if (item.status !== 'ok') summary.unmeasured += 1;
      else ready.push({ ...item, selector: list[i].target[0], data: list[i].any?.find((c) => c.id === 'color-contrast')?.data ?? {} });
    });
    // With boxes from the page, or nothing to judge: text with no box on screen counts as not measured.
    const placed = async (items, inWindow) => {
      const boxes = await page.evaluate(boxContrast, { indices: items.map((i) => i.index), inWindow });
      summary.unmeasured += items.filter((i) => !boxes[i.index]).length;
      return items.filter((i) => boxes[i.index]).map((i) => ({ ...i, ...boxes[i.index] }));
    };
    // Text in the page, at the top of the page, the floating bars hidden; in slices down the page.
    await page.evaluate(setOverlays, null);
    const inPage = (await placed(ready.filter((i) => i.fixed === null), false)).sort((a, b) => a.box.y - b.box.y);
    const chunks = [];
    for (const item of inPage) {
      const last = chunks.at(-1);
      if (last && item.box.y + Math.min(item.box.height, CHUNK) <= last.y + CHUNK) last.items.push(item);
      else chunks.push({ y: item.box.y, items: [item] });
    }
    for (const chunk of chunks) {
      const clip = around(chunk.items.map((i) => ({ ...i, box: { ...i.box, height: Math.min(i.box.height, CHUNK) } })));
      await judgeSlice(page, clip, true, chunk.items, summary, findings);
    }
    await page.evaluate(hideText, 'reset');
    // Text in fixed and sticky elements, in the window, one element at a time: a fixed one at the end of the page
    // (where a footer fixed behind the content shows), a sticky one scrolled into view from the top of the page.
    const fixed = ready.filter((i) => i.fixed !== null);
    for (const root of new Set(fixed.map((i) => i.fixed))) {
      await page.evaluate((id) => {
        const el = document.querySelector(`[data-qa-fixed="${id}"]`);
        window.scrollTo({ top: el.hasAttribute('data-qa-sticky') ? 0 : document.documentElement.scrollHeight, behavior: 'instant' });
        if (el.hasAttribute('data-qa-sticky')) el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      }, root);
      await page.evaluate(setOverlays, root);
      const items = await placed(fixed.filter((i) => i.fixed === root), true);
      if (items.length) await judgeSlice(page, around(items), false, items, summary, findings);
      await page.evaluate(hideText, 'reset');
    }
    if (fixed.length) await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  } catch (error) {
    // A page that breaks the measurement (it navigates, a script throws) costs its contrast figures, not the run.
    const counted = summary.measured + summary.decorative + summary.unmeasured;
    summary.unmeasured += Math.max(0, list.length - counted);
    console.warn(`contrast from pixels stopped on ${page.url()}: ${error.message.split('\n')[0]}`);
  } finally {
    // Best effort: a page that navigated away has nothing left to clean.
    await page.evaluate(hideText, 'reset').catch(() => {});
    await page.evaluate(setOverlays, 'done').catch(() => {});
    await style.evaluate((el) => el.remove()).catch(() => {});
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
      }, SCROLL_LIMIT).catch(async (error) => {
        // The page left while it was being scrolled: say so if it went to the sign-in page. The error comes a moment
        // before Playwright knows the new address.
        if (storageState) await page.waitForURL((now) => movedAway(url, now.href), { waitUntil: 'commit', timeout: 5000 }).catch(() => {});
        stillThere(url, page);
        throw error;
      });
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
