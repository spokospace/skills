// qa.sh diff <dir> [before tag] [after tag]
// Compares every <before>-<slug>-<width>.png with <after>-<slug>-<width>.png from `qa.sh shots`:
// - the FOCUS element (the changed place) on its own, from the -focus.png crops;
// - the rest of the page: the part above FOCUS aligned to the top, the columns left and right of it, the part below
//   it aligned to FOCUS's bottom edge (so a FOCUS that grows or shrinks does not count as a change everywhere below
//   it), and rows or columns present in only one screenshot beyond what FOCUS's own size change explains;
// - axe: violations that are new or have more nodes after than before.
// Writes diff-<before>-<after>-<slug>-<width>.png (red = changed pixels, top-aligned) and qa-diff-<before>-<after>.md, prints the
// report and exits 1 when anything outside FOCUS changed or axe got worse, 0 otherwise.
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const [dir, before = 'before', after = 'after'] = process.argv.slice(2);
if (!dir) {
  console.error('usage: qa.sh diff <dir> [before tag] [after tag]');
  process.exit(2);
}
const LIMIT = Number(process.env.QA_DIFF_LIMIT ?? 0.1); // % of compared pixels outside FOCUS that may differ
const readJson = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
const readPng = (f) => PNG.sync.read(fs.readFileSync(f));
const meta = { [before]: readJson(path.join(dir, `${before}-meta.json`)), [after]: readJson(path.join(dir, `${after}-meta.json`)) };
const focusBox = (tag, slug, width) => {
  for (const page of Object.values(meta[tag]?.pages ?? {})) if (page.slug === slug) return page.widths?.[width]?.focus ?? null;
  return null;
};

/** Pixels that differ between two equally sized windows of a and b (rows y0a.. and y0b.., columns x0..x0+w, h rows). */
function compare(a, b, y0a, y0b, w, h, out, x0 = 0) {
  if (w <= 0 || h <= 0) return { diff: 0, total: 0 };
  const crop = (img, y0) => {
    const buf = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) img.data.copy(buf, y * w * 4, ((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4);
    return buf;
  };
  const diffBuf = out ? Buffer.alloc(w * h * 4) : null;
  const diff = pixelmatch(crop(a, y0a), crop(b, y0b), diffBuf, w, h, { threshold: 0.1 });
  if (out) {
    const png = new PNG({ width: w, height: h });
    diffBuf.copy(png.data);
    fs.writeFileSync(out, PNG.sync.write(png));
  }
  return { diff, total: w * h };
}

const rows = [];
const re = new RegExp(`^${before.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(.+)-(\\d+)\\.png$`);
for (const file of fs.readdirSync(dir).sort()) {
  const m = file.match(re);
  if (!m) continue;
  const [, slug, width] = m;
  const afterFile = path.join(dir, `${after}-${slug}-${width}.png`);
  if (!fs.existsSync(afterFile)) {
    rows.push({ slug, width, verdict: `no ${after} screenshot` });
    continue;
  }
  const a = readPng(path.join(dir, file));
  const b = readPng(afterFile);
  const w = Math.min(a.width, b.width);
  const fa = focusBox(before, slug, width);
  const fb = focusBox(after, slug, width);
  const parts = [];
  let unmatchedRows; // rows that exist in only one screenshot: content added or removed outside FOCUS
  if (fa && fb) {
    const top = Math.max(0, Math.min(fa.y, fb.y));
    parts.push(compare(a, b, 0, 0, w, Math.min(top, a.height, b.height)));
    // beside FOCUS: the columns left and right of it, over the rows both FOCUS boxes span
    const ya = Math.max(0, fa.y);
    const yb = Math.max(0, fb.y);
    const band = Math.max(0, Math.min(fa.h, fb.h, a.height - ya, b.height - yb));
    const left = Math.max(0, Math.min(fa.x, fb.x, w));
    const right = Math.max(left, Math.min(w, Math.max(fa.x + fa.w, fb.x + fb.w)));
    parts.push(compare(a, b, ya, yb, left, band));
    parts.push(compare(a, b, ya, yb, w - right, band, null, right));
    const ea = fa.y + fa.h;
    const eb = fb.y + fb.h;
    parts.push(compare(a, b, ea, eb, w, Math.max(0, Math.min(a.height - ea, b.height - eb))));
    // a FOCUS that grows or shrinks moves the page height by the same amount; only the rest counts
    unmatchedRows = Math.abs(b.height - a.height - (fb.h - fa.h));
  } else {
    parts.push(compare(a, b, 0, 0, w, Math.min(a.height, b.height)));
    unmatchedRows = Math.abs(b.height - a.height);
  }
  // unmatched rows and columns (a page that got wider: horizontal overflow) count as changed pixels
  const unmatched = unmatchedRows * w + Math.abs(a.width - b.width) * Math.min(a.height, b.height);
  parts.push({ diff: unmatched, total: unmatched });
  const outside = { diff: parts.reduce((s, p) => s + p.diff, 0), total: parts.reduce((s, p) => s + p.total, 0) };
  compare(a, b, 0, 0, w, Math.min(a.height, b.height), path.join(dir, `diff-${before}-${after}-${slug}-${width}.png`));
  let focus = 'no FOCUS';
  const ca = path.join(dir, `${before}-${slug}-${width}-focus.png`);
  const cb = path.join(dir, `${after}-${slug}-${width}-focus.png`);
  if (fs.existsSync(ca) && fs.existsSync(cb)) {
    const x = readPng(ca);
    const y = readPng(cb);
    if (x.width !== y.width || x.height !== y.height) focus = `changed (${x.width}×${x.height} → ${y.width}×${y.height})`;
    else focus = compare(x, y, 0, 0, x.width, x.height).diff ? 'changed' : 'same';
  } else if (fs.existsSync(ca) || fs.existsSync(cb)) {
    focus = `only in ${fs.existsSync(ca) ? before : after}`;
  }
  const pct = outside.total ? (100 * outside.diff) / outside.total : 0;
  const heights = a.height === b.height ? `${a.height}` : `${a.height} → ${b.height}`;
  rows.push({ slug, width, heights, focus, pct, verdict: pct > LIMIT ? 'CHANGED OUTSIDE FOCUS' : 'ok' });
}

// axe: entries look like "color-contrast: 3" (rule id: affected nodes), keyed by URL; URLs differ between runs only
// by host, so pages are matched by path and query.
const axeOf = (tag) => {
  const raw = readJson(path.join(dir, `${tag}-axe.json`)) ?? {};
  const byPath = {};
  for (const [url, list] of Object.entries(raw)) {
    const counts = {};
    for (const item of list) {
      const [id, n] = item.split(': ');
      counts[id] = Number(n);
    }
    const { pathname, search } = new URL(url);
    byPath[pathname + search] = counts;
  }
  return byPath;
};
const axeBefore = axeOf(before);
const axeAfter = axeOf(after);
const axeRows = [];
for (const [p, counts] of Object.entries(axeAfter)) {
  const prev = axeBefore[p] ?? {};
  const worse = Object.entries(counts).filter(([id, n]) => n > (prev[id] ?? 0)).map(([id, n]) => `${id}: ${prev[id] ?? 0} → ${n}`);
  axeRows.push({ p, before: Object.keys(prev).length, after: Object.keys(counts).length, worse });
}

const lines = [`# qa-screenshots: ${before} → ${after}`, '', `Limit outside FOCUS: ${LIMIT}% of compared pixels.`, '',
  '| page | width | height | FOCUS | changed outside FOCUS | verdict |', '|---|---|---|---|---|---|'];
for (const r of rows) lines.push(`| ${r.slug} | ${r.width} | ${r.heights ?? ''} | ${r.focus ?? ''} | ${r.pct === undefined ? '' : r.pct.toFixed(3) + '%'} | ${r.verdict} |`);
lines.push('', '| page | axe rules before | after | new or worse |', '|---|---|---|---|');
for (const r of axeRows) lines.push(`| ${r.p} | ${r.before} | ${r.after} | ${r.worse.join(', ') || 'none'} |`);
const flagged = rows.filter((r) => r.verdict !== 'ok').length + axeRows.filter((r) => r.worse.length).length;
lines.push('', flagged ? `Result: ${flagged} finding(s), look at the diff-${before}-${after}-*.png images.` : 'Result: no change outside FOCUS, no new axe violations.');
const report = lines.join('\n') + '\n';
fs.writeFileSync(path.join(dir, `qa-diff-${before}-${after}.md`), report);
process.stdout.write(report);
process.exit(rows.length === 0 ? 2 : flagged ? 1 : 0);
