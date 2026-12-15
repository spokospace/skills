// qa.sh diff <dir> [before tag] [after tag]
// Compares every <before>-<slug>-<width>.png with <after>-<slug>-<width>.png from `qa.sh shots`:
// - the FOCUS element (the changed place) on its own, from the -focus.png crops;
// - the rest of the page: the part above FOCUS aligned to the top, the columns left and right of it, the part below
//   it aligned to FOCUS's bottom edge (so a FOCUS that grows or shrinks does not count as a change everywhere below
//   it), and rows or columns present in only one screenshot beyond what FOCUS's own size change explains;
// - axe: violations that are new or have more nodes after than before, at every width with WCAG 2.2 when both runs
//   have <tag>-checks.json, otherwise from <tag>-axe.json (WCAG 2.0/2.1 at 1440 px; evidence from an older
//   qa-screenshots has only that);
// - layout and readability (<tag>-checks.json): findings that are new after, or worse (their measure moved the wrong
//   way by more than 10%). Findings that were already there before are listed, and do not count.
// Writes diff-<before>-<after>-<slug>-<width>.png (red = changed pixels, top-aligned) and qa-diff-<before>-<after>.md, prints the
// report and exits 1 when anything outside FOCUS changed, axe got worse or a layout finding is new or worse, 0 otherwise.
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
const QUIET_ROWS = 40; // "already there" and "fixed" layout rows shown per status
const readJson = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
const readPng = (f) => PNG.sync.read(fs.readFileSync(f));
const meta = { [before]: readJson(path.join(dir, `${before}-meta.json`)), [after]: readJson(path.join(dir, `${after}-meta.json`)) };
const focusBox = (tag, slug, width) => {
  for (const page of Object.values(meta[tag]?.pages ?? {})) if (page.slug === slug) return page.widths?.[width]?.focus ?? null;
  return null;
};

/** Pixels that differ between two equally sized windows of a and b (rows y0a.. and y0b.., columns x0..x0+w, h rows). */
function compare(a, b, y0a, y0b, w, h, { x0 = 0, out } = {}) {
  if (w <= 0 || h <= 0) return { diff: 0, total: 0 };
  const crop = (img, y0) => {
    if (x0 === 0 && w === img.width) return img.data.subarray(y0 * w * 4, (y0 + h) * w * 4); // full rows: no copy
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
  const outside = { diff: 0, total: 0 };
  const add = ({ diff, total }) => { outside.diff += diff; outside.total += total; };
  if (fa && fb) {
    const ya = Math.max(0, fa.y);
    const yb = Math.max(0, fb.y);
    add(compare(a, b, 0, 0, w, Math.min(ya, yb, a.height, b.height)));
    // beside FOCUS: the columns left and right of it, over the rows both FOCUS boxes span
    const band = Math.max(0, Math.min(fa.h, fb.h, a.height - ya, b.height - yb));
    const left = Math.max(0, Math.min(fa.x, fb.x, w));
    const right = Math.max(left, Math.min(w, Math.max(fa.x + fa.w, fb.x + fb.w)));
    add(compare(a, b, ya, yb, left, band));
    add(compare(a, b, ya, yb, w - right, band, { x0: right }));
    const ea = fa.y + fa.h;
    const eb = fb.y + fb.h;
    add(compare(a, b, ea, eb, w, Math.max(0, Math.min(a.height - ea, b.height - eb))));
  } else {
    add(compare(a, b, 0, 0, w, Math.min(a.height, b.height)));
  }
  // Rows and columns present in only one screenshot (content added or removed, horizontal overflow) count as
  // changed; a FOCUS that grows or shrinks moves the page height by the same amount, so that part is left out.
  const growth = fa && fb ? fb.h - fa.h : 0;
  const unmatched = Math.abs(b.height - a.height - growth) * w + Math.abs(a.width - b.width) * Math.min(a.height, b.height);
  add({ diff: unmatched, total: unmatched });
  compare(a, b, 0, 0, w, Math.min(a.height, b.height), { out: path.join(dir, `diff-${before}-${after}-${slug}-${width}.png`) });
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
const toCounts = (list) => Object.fromEntries(list.map((item) => item.split(': ')).map(([id, n]) => [id, Number(n)]));
const worseRules = (prev, counts) => Object.entries(counts).filter(([id, n]) => n > (prev[id] ?? 0)).map(([id, n]) => `${id}: ${prev[id] ?? 0} → ${n}`);

// <tag>-checks.json, keyed by path and query like axe; null when the run predates it.
const checksOf = (tag) => {
  const raw = readJson(path.join(dir, `${tag}-checks.json`));
  if (!raw) return null;
  const byPath = {};
  for (const [url, page] of Object.entries(raw.pages ?? {})) {
    const { pathname, search } = new URL(url);
    byPath[pathname + search] = page.widths ?? {};
  }
  return byPath;
};
const checksBefore = checksOf(before);
const checksAfter = checksOf(after);
const withChecks = Boolean(checksBefore && checksAfter);

const axeRows = [];
if (withChecks) {
  for (const [p, widths] of Object.entries(checksAfter)) {
    for (const [width, result] of Object.entries(widths)) {
      const prev = toCounts(checksBefore[p]?.[width]?.axe ?? []);
      const counts = toCounts(result.axe ?? []);
      axeRows.push({ p, width, before: Object.keys(prev).length, after: Object.keys(counts).length, worse: worseRules(prev, counts) });
    }
  }
} else {
  const axeBefore = axeOf(before);
  for (const [p, counts] of Object.entries(axeOf(after))) {
    const prev = axeBefore[p] ?? {};
    axeRows.push({ p, width: 1440, before: Object.keys(prev).length, after: Object.keys(counts).length, worse: worseRules(prev, counts) });
  }
}

// Layout findings are paired by check + key (the text or the table's name, which survive a change of CSS classes),
// page and width; rows that differ only by width are folded into one. A key can repeat (two tables with the same
// header, a repeated label), so the pairing is one to one: the same place first, then in order of the metric.
const isWorse = (prev, now) => typeof prev.metric === 'number' && typeof now.metric === 'number'
  && ((now.worse === 'up' && now.metric > prev.metric * 1.1) || (now.worse === 'down' && now.metric < prev.metric * 0.9));
const idOf = (f) => `${f.check}\u0000${f.key}`;
const byMetric = (a, b) => (a.metric ?? Infinity) - (b.metric ?? Infinity);
function pairFindings(was, now) {
  const groups = new Map();
  const group = (f) => groups.get(idOf(f)) ?? groups.set(idOf(f), { was: [], now: [] }).get(idOf(f));
  for (const f of was) group(f).was.push(f);
  for (const f of now) group(f).now.push(f);
  const pairs = [];
  for (const g of groups.values()) {
    const left = [...g.was];
    const rest = [];
    for (const f of g.now) {
      const i = left.findIndex((o) => o.where === f.where);
      if (i < 0) rest.push(f);
      else pairs.push([left.splice(i, 1)[0], f]);
    }
    left.sort(byMetric);
    rest.sort(byMetric);
    rest.forEach((f, i) => pairs.push([left[i] ?? null, f]));
    for (const old of left.slice(rest.length)) pairs.push([old, null]);
  }
  return pairs;
}
const layout = new Map();
const note = (p, width, finding, status) => {
  const id = [p, finding.check, finding.key, status].join('\u0000');
  if (!layout.has(id)) layout.set(id, { p, status, ...finding, widths: [] });
  const row = layout.get(id);
  if (!row.widths.includes(width)) row.widths.push(width);
};
const dropped = {};
const undecided = { undecided: 0, measured: 0, failed: 0, decorative: 0, unmeasured: 0, skipped: 0 };
if (withChecks) {
  for (const p of new Set([...Object.keys(checksBefore), ...Object.keys(checksAfter)])) {
    for (const width of new Set([...Object.keys(checksBefore[p] ?? {}), ...Object.keys(checksAfter[p] ?? {})])) {
      const was = checksBefore[p]?.[width];
      const now = checksAfter[p]?.[width];
      if (!was || !now) continue; // a width or a page only one run has: the screenshot rows already say so
      for (const [old, f] of pairFindings(was.findings, now.findings)) {
        if (!f) note(p, width, old, 'fixed');
        else if (!old) note(p, width, f, 'new');
        else if (isWorse(old, f)) note(p, width, { ...f, detail: `${f.detail} (before: ${old.metric})` }, 'worse');
        else note(p, width, f, 'already there');
      }
      for (const [check, n] of Object.entries(now.dropped ?? {})) dropped[check] = (dropped[check] ?? 0) + n;
      for (const k of Object.keys(undecided)) undecided[k] += now.contrast?.[k] ?? 0;
    }
  }
}
const ORDER = { new: 0, worse: 1, 'already there': 2, fixed: 3 };
const RANK = { high: 0, medium: 1, low: 2 };
const layoutRows = [...layout.values()].sort((a, b) => ORDER[a.status] - ORDER[b.status] || RANK[a.severity] - RANK[b.severity] || a.p.localeCompare(b.p));
const cell = (text) => String(text ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

const lines = [`# qa-screenshots: ${before} → ${after}`, '', `Limit outside FOCUS: ${LIMIT}% of compared pixels.`, '',
  '| page | width | height | FOCUS | changed outside FOCUS | verdict |', '|---|---|---|---|---|---|'];
for (const r of rows) lines.push(`| ${r.slug} | ${r.width} | ${r.heights ?? ''} | ${r.focus ?? ''} | ${r.pct === undefined ? '' : r.pct.toFixed(3) + '%'} | ${r.verdict} |`);
lines.push('', withChecks ? 'axe: WCAG 2.0/2.1/2.2 A+AA at every width.' : 'axe: WCAG 2.0/2.1 A+AA at 1440 px.', '',
  '| page | width | axe rules before | after | new or worse |', '|---|---|---|---|---|');
for (const r of axeRows) lines.push(`| ${r.p} | ${r.width} | ${r.before} | ${r.after} | ${r.worse.join(', ') || 'none'} |`);
lines.push('', '## Layout and readability', '');
if (!withChecks) {
  const missing = [before, after].filter((t) => !(t === before ? checksBefore : checksAfter));
  lines.push(`Not compared: ${missing.map((t) => `${t}-checks.json`).join(' and ')} missing (taken by a qa-screenshots older than the layout checks).`);
} else if (!layoutRows.length) {
  lines.push('No findings before or after.');
} else {
  lines.push('New and worse findings count; ones already there before the change are listed and do not.', '',
    '| status | severity | page | check | where | detail | widths |', '|---|---|---|---|---|---|---|');
  // Every new and worse row is shown; the ones that do not count are capped per status so a page full of old
  // findings does not bury them.
  const shown = { 'already there': 0, fixed: 0 };
  const hidden = { 'already there': 0, fixed: 0 };
  for (const r of layoutRows) {
    if (r.status in shown && shown[r.status]++ >= QUIET_ROWS) { hidden[r.status]++; continue; }
    lines.push(`| ${r.status} | ${r.severity} | ${cell(r.p)} | ${r.check} | ${cell(r.where)} | ${cell(r.detail)} | ${r.widths.join(', ')} |`);
  }
  for (const [status, n] of Object.entries(hidden)) if (n) lines.push('', `And ${n} more "${status}" row(s), in ${before}-checks.json and ${after}-checks.json.`);
}
if (Object.keys(dropped).length) {
  lines.push('', `Not compared, over the limit per check and page: ${Object.entries(dropped).map(([check, n]) => `${check} ${n}`).join(', ')}.`);
}
if (withChecks && undecided.undecided) {
  lines.push('', `Text contrast axe left undecided after the change: ${undecided.undecided}; measured from pixels ${undecided.measured} (failed ${undecided.failed}), decoration (aria-hidden) ${undecided.decorative}, not measurable ${undecided.unmeasured}, over the limit per page ${undecided.skipped}.`);
}
const layoutFlagged = layoutRows.filter((r) => r.status === 'new' || r.status === 'worse').length;
const flagged = rows.filter((r) => r.verdict !== 'ok').length + axeRows.filter((r) => r.worse.length).length + layoutFlagged;
lines.push('', flagged ? `Result: ${flagged} finding(s), look at the diff-${before}-${after}-*.png images${layoutFlagged ? ' and the new or worse layout findings' : ''}.` : 'Result: no change outside FOCUS, no new axe violations, no new layout findings.');
const report = lines.join('\n') + '\n';
fs.writeFileSync(path.join(dir, `qa-diff-${before}-${after}.md`), report);
process.stdout.write(report);
process.exit(rows.length === 0 ? 2 : flagged ? 1 : 0);
