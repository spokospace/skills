// Screenshots and axe for qa-screenshots. Run it through `qa.sh shots` (it installs the runtime and takes the lock).
//   node shots.mjs <out dir> <tag> <url>...   env FOCUS='<CSS selector>' (optional), QA_FOLD=1 (optional),
//                                             QA_STORAGE_STATE=<file> (optional: a signed-in session)
// Writes <tag>-<slug>-<width>.png (full page), <tag>-<slug>-<width>-focus.png (the FOCUS element, if found),
// <tag>-<slug>-<width>-fold.png (the first screen, 900 px high, with QA_FOLD),
// <tag>-axe.json (WCAG 2.0/2.1 A+AA violations at 1440 px) and <tag>-meta.json (page heights and FOCUS boxes,
// read by qa-diff).
// Exit 0 = taken; 1 = a page did not accept the session in QA_STORAGE_STATE (no axe or meta file is written and
// that page's pictures are removed);
// 2 = wrong call or unusable QA_STORAGE_STATE.
import { chromium } from 'playwright-core';
import { AxeBuilder } from '@axe-core/playwright';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { QaError, movedAway, readStorageState } from './storage-state.mjs';

const WIDTHS = [375, 768, 1440];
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
const browser = await launch();
const axe = {};
const meta = {};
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
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', ...(storageState && { storageState }) });
      const page = await context.newPage();
      await page.goto(url, { waitUntil: 'load', timeout: 60000 });
      stillThere(url, page);
      const capped = await page.evaluate(async (limit) => { // reveals content loaded on scroll
        let y = 0;
        for (; y < document.body.scrollHeight && y < limit; y += 500) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 150));
        }
        window.scrollTo(0, 0);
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
      if (width === 1440) {
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        axe[url] = r.violations.map((v) => `${v.id}: ${v.nodes.length}`);
      }
      await context.close();
    }
    console.log(`${tag} ${url}: ${WIDTHS.join('/')} px${meta[url].widths[1440].focus ? ' + FOCUS' : process.env.FOCUS ? ' (FOCUS not found)' : ''}, axe ${axe[url].length}${storageState ? ', signed in' : ''}`);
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
  for (const kind of ['axe', 'meta']) fs.rmSync(`${out}/${tag}-${kind}.json`, { force: true });
  for (const width of WIDTHS) for (const part of ['', '-focus', '-fold']) fs.rmSync(`${out}/${tag}-${refusedSlug}-${width}${part}.png`, { force: true });
  console.error(refused.message);
  process.exit(1);
}
fs.writeFileSync(`${out}/${tag}-axe.json`, JSON.stringify(axe, null, 1));
fs.writeFileSync(`${out}/${tag}-meta.json`, JSON.stringify({ focusSelector: process.env.FOCUS || null, mask: process.env.QA_MASK || null, signedIn: Boolean(storageState), pages: meta }, null, 1));
