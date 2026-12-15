// Layout and readability checks for qa-screenshots, run inside the page at one width:
//   const { findings, stats } = await page.evaluate(layoutChecks, { minFont: 12 });
// Self-contained on purpose: Playwright sends the function's source to the page, not its closure, so every helper
// lives inside it. It scrolls the page (the covered-text pass) and leaves it at the top.
//
// A finding is { check, key, where, detail, severity, metric?, worse? }:
//   check     what kind of problem (page-scroll, cut-off, text-cut, text-covered, text-invisible, small-text,
//             table-overflow, table-wide, table-first-column, table-broken-words, table-narrow-column,
//             table-small-text, table-headers-hidden)
//   key       what stays the same between a run before and after a change (the text or the table's name, not CSS
//             classes, which change with the very edit under test); qa-diff pairs findings by check + key
//   where     the element, as tag#id.class.class, for a person to find it
//   severity  high: content cannot be read or reached; medium: it can, with effort; low: worth a look
//   metric    a number qa-diff compares when the same finding is on both sides; worse: 'up' or 'down'
//
// WCAG 1.4.10 (Reflow) exempts two-dimensional content such as data tables from "no horizontal scrolling", so a
// table in a scroll box passes axe and every reflow check however unreadable it is on a phone. The table checks
// here are readability heuristics beyond WCAG; their limits are starting values, to be tuned on real pages.
export function layoutChecks({ minFont = 12, perCheck = 1000 } = {}) {
  const doc = document.documentElement;
  const vw = doc.clientWidth; // the layout width, without a classic scrollbar
  const vh = window.innerHeight;
  const findings = [];
  const counts = {};
  const add = (finding) => {
    counts[finding.check] = (counts[finding.check] ?? 0) + 1;
    if (counts[finding.check] <= perCheck) findings.push(finding);
  };

  const styles = new Map();
  const style = (el) => {
    if (!styles.has(el)) styles.set(el, getComputedStyle(el));
    return styles.get(el);
  };
  const describe = (el) => {
    const id = el.id ? `#${el.id}` : '';
    const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
    return el.tagName.toLowerCase() + id + cls;
  };
  const clean = (text, n = 60) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  // scroll-behavior: smooth on <html> would animate a plain scrollTo, and the hit test would run before it lands.
  const scrollToY = (y) => window.scrollTo({ top: y, left: 0, behavior: 'instant' });
  const scrolls = (value) => value === 'auto' || value === 'scroll';
  const clips = (value) => value === 'hidden' || value === 'clip';
  const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
  const isRoot = (el) => el === doc || el === document.body;
  /** The nearest ancestor-or-self below <body> that the author made scrollable sideways. */
  const scroller = (el) => {
    for (let p = el; p && !isRoot(p); p = p.parentElement) if (scrolls(style(p).overflowX)) return p;
    return null;
  };
  const fixedOrSticky = (el) => {
    for (let p = el; p && !isRoot(p); p = p.parentElement) if (['fixed', 'sticky'].includes(style(p).position)) return true;
    return false;
  };
  /**
   * aria-hidden text is decoration, unless an ancestor's aria-label repeats it: then it is the visible face of that
   * label (a heading split into letters for an animation) and is read like any other text.
   */
  const decoration = (el) => {
    if (el.getAttribute('aria-hidden') !== 'true') return false;
    const own = clean(el.textContent, Infinity).toLowerCase();
    return !own || !clean(el.parentElement?.closest('[aria-label]')?.getAttribute('aria-label'), Infinity).toLowerCase().includes(own);
  };
  /**
   * Visually hidden on purpose: the sr-only pattern (clipped to a pixel or two), an inert subtree, or decoration.
   * Memoised: every text node asks it for its whole ancestor chain.
   */
  const hiddenMemo = new Map();
  const hiddenOnPurpose = (el) => {
    if (!el || isRoot(el)) return false;
    if (hiddenMemo.has(el)) return hiddenMemo.get(el);
    const s = style(el);
    const r = el.getBoundingClientRect();
    const hidden = el.matches('[inert], noscript, template, svg')
      || decoration(el)
      || (s.clip !== 'auto' && s.position === 'absolute')
      || ((r.width <= 2 || r.height <= 2) && (clips(s.overflowX) || clips(s.overflowY)))
      || hiddenOnPurpose(el.parentElement);
    hiddenMemo.set(el, hidden);
    return hidden;
  };
  const opacityMemo = new Map();
  const opacityOf = (el) => {
    if (!el) return 1;
    if (!opacityMemo.has(el)) opacityMemo.set(el, Number(style(el).opacity) * opacityOf(el.parentElement));
    return opacityMemo.get(el);
  };
  const alpha = (color) => {
    const m = color.match(/rgba?\(([^)]+)\)/);
    if (!m) return 1;
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    return parts.length > 3 ? Number(parts[3]) : 1;
  };
  /** Transform and zoom on the way down shrink text without changing its computed font size. */
  const scaleOf = (el) => {
    const r = el.getBoundingClientRect();
    if (el.offsetWidth > 0 && r.width > 0) return r.width / el.offsetWidth;
    if (el.offsetHeight > 0 && r.height > 0) return r.height / el.offsetHeight;
    return 1;
  };
  const range = document.createRange();
  const rectsOf = (node) => {
    range.selectNodeContents(node);
    return [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
  };
  /** Lines: tops more than 4px apart (inline pieces of one line differ by a pixel or two at the baseline). */
  const linesOf = (tops) => [...tops].sort((a, b) => a - b).filter((t, i, all) => i === 0 || t - all[i - 1] > 4).length;

  scrollToY(0);

  // ── The page scrolls sideways, or html/body hide what sticks out ───────────────────────────────────────────────
  // overflow-x on <html>, or on <body> when <html> leaves overflow visible on both axes, goes to the window: with
  // hidden or clip the page cannot be scrolled sideways, although scrollWidth still reports the content's full width.
  const rootVisible = style(doc).overflowX === 'visible' && style(doc).overflowY === 'visible';
  const masked = clips(style(doc).overflowX) || (rootVisible && clips(style(document.body).overflowX));
  const cutOff = []; // controls reported as cut off; their own text is not reported again as cut text
  const clippedMemo = new Map(); // an ancestor below <body> cuts it sideways
  const clippedByBox = (el) => {
    if (!el || isRoot(el)) return false;
    if (!clippedMemo.has(el)) clippedMemo.set(el, clips(style(el).overflowX) || scrolls(style(el).overflowX) || clippedByBox(el.parentElement));
    return clippedMemo.get(el);
  };
  const beyond = []; // what sticks out past the window and is not held by a box of its own
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || (r.right <= vw + 1 && r.left >= -1)) continue;
    if (style(el).position === 'fixed' || clippedByBox(el.parentElement)) continue;
    beyond.push(el);
  }
  const outermost = beyond.filter((el) => !beyond.some((o) => o !== el && o.contains(el)));
  if (doc.scrollWidth > vw + 1 && !masked) {
    add({
      check: 'page-scroll', key: 'page', severity: 'high', metric: doc.scrollWidth - vw, worse: 'up',
      where: outermost.slice(0, 5).map(describe).join(', ') || 'body',
      detail: `the page is ${doc.scrollWidth}px wide in a ${vw}px window and scrolls sideways`,
    });
  } else if (masked) {
    // Overflow hidden on html/body stops the scroll but cuts whatever sticks out. Decoration cut at the edge is
    // the usual reason for that rule; a control, a link or a meaningful image cut in half is not.
    for (const el of beyond) {
      const r = el.getBoundingClientRect();
      if (r.left >= vw - 1 || r.right <= 1) continue; // wholly off screen: an off-canvas panel, not a cut
      if (hiddenOnPurpose(el)) continue;
      const meaningful = el.matches('a[href], button, input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])')
        || (el.matches('img') && el.getAttribute('alt'));
      if (!meaningful) continue;
      cutOff.push(el);
      add({
        check: 'cut-off', key: clean(el.getAttribute('aria-label') || el.textContent || el.getAttribute('alt'), 50) || describe(el),
        where: describe(el), severity: 'high',
        detail: `${Math.round(r.right - vw)}px of it is past the edge of a ${vw}px window and overflow-x on html/body hides it`,
      });
    }
  }

  // ── Text: cut off, invisible, too small; collect the rest for the covered-text pass ──────────────────────────────
  // Every text node is checked (a small or a cut span inside a normal paragraph counts); a block (a paragraph, a
  // cell, a link) gets one finding of each kind and one hit-test target.
  const BLOCK = 'h1, h2, h3, h4, h5, h6, p, li, a, button, label, td, th, dt, dd, figcaption, caption, summary, blockquote';
  const seen = new Set();
  const once = { invisible: new Set(), cut: new Set(), small: new Set(), target: new Set() };
  const first = (kind, block) => !once[kind].has(block) && once[kind].add(block);
  const targets = [];
  const small = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const el = node.parentElement;
    if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'OPTION'].includes(el.tagName)) continue;
    if (!el.checkVisibility({ visibilityProperty: true }) || hiddenOnPurpose(el)) continue;
    const rects = rectsOf(node);
    if (!rects.length) continue;
    const block = el.closest(BLOCK) ?? el;
    seen.add(block);
    const s = style(el);
    const text = () => clean(block.getAttribute('aria-label') || block.textContent);
    const inTable = Boolean(el.closest('td, th, caption'));

    // Text that takes space but does not show: a fade that never ran, or a fill colour of nothing. Closed menus,
    // tooltips and dialogs use opacity 0 on purpose, so only text in the content that a pointer can reach counts.
    const fill = s.webkitTextFillColor || s.color;
    const clipText = (s.backgroundClip || s.webkitBackgroundClip) === 'text';
    const invisible = opacityOf(el) < 0.1 || (alpha(fill) === 0 && !clipText);
    if (invisible) {
      const content = el.closest('main, [role="main"], article') ?? (document.querySelector('main, [role="main"]') ? null : document.body);
      const chrome = el.closest('nav, header, footer, dialog, [popover], [role="menu"], [role="menubar"], [role="tooltip"], [role="dialog"], [role="listbox"]');
      if (content && !chrome && s.pointerEvents !== 'none' && first('invisible', block)) {
        add({ check: 'text-invisible', key: text(), where: describe(block), severity: 'high', detail: opacityOf(el) < 0.1 ? `opacity ${round(opacityOf(el), 2)}` : 'transparent text colour' });
      }
      continue;
    }

    const px = parseFloat(s.fontSize) * scaleOf(el);
    const left = Math.min(...rects.map((r) => r.left));
    const right = Math.max(...rects.map((r) => r.right));
    const top = Math.min(...rects.map((r) => r.top));
    const bottom = Math.max(...rects.map((r) => r.bottom));
    // Cut means partly out of view. Text wholly outside its clipping box is hidden on purpose: an inactive carousel
    // slide, a collapsed accordion, a panel parked off canvas. A box that scrolls sideways keeps the text reachable
    // sideways, but a box above it can still cut its lower lines.
    let cut = null;
    let how = '';
    let held = false; // wholly hidden by a clipping box: not lost text
    let sideways = false; // in a box that scrolls sideways
    for (let p = el; p && !isRoot(p); p = p.parentElement) {
      const ps = style(p);
      const pr = p.getBoundingClientRect();
      // Vertical: a box of fixed height around text that wrapped at this width. A line clamp is deliberate. A text
      // box is the font's full height, taller than a tight line-height, so a third of the font size past the edge is
      // still a whole line (letters in overflow: hidden spans, for an animation); a cut line goes further.
      if (clips(ps.overflowY) && bottom > pr.bottom + Math.max(1, px * 0.35)) {
        if (top >= pr.bottom - 1) held = true;
        else {
          cut = describe(p);
          how = ps.webkitLineClamp && ps.webkitLineClamp !== 'none' ? ' by a line clamp' : ' at the bottom';
        }
        break;
      }
      if (sideways) continue;
      if (scrolls(ps.overflowX)) {
        sideways = true;
        continue;
      }
      if (clips(ps.overflowX) && (right > pr.right + 1 || left < pr.left - 1)) {
        if (left >= pr.right - 1 || right <= pr.left + 1) held = true;
        else {
          cut = describe(p);
          how = ps.textOverflow === 'ellipsis' ? ' with an ellipsis' : '';
        }
        break;
      }
    }
    if (!held && !cut && !sideways && ((right > vw + 1 && left < vw - 1) || (left < -1 && right > 1))) cut = 'the window';
    if (!held && cut && !cutOff.some((c) => c.contains(el)) && first('cut', block)) {
      const deliberate = how === ' with an ellipsis' || how === ' by a line clamp';
      add({
        check: 'text-cut', key: text(), where: describe(block), detail: `cut by ${cut}${how}`,
        severity: deliberate ? (inTable ? 'medium' : 'low') : 'high',
      });
    }

    if (px < minFont && !inTable && first('small', block)) small.push({ px, block, text: text() });

    // Text in a fixed or sticky bar moves with the window, so its page position below is not where it will be.
    if (!fixedOrSticky(el) && first('target', block)) targets.push({ el, block, text: text(), x: (rects[0].left + rects[0].right) / 2, y: (rects[0].top + rects[0].bottom) / 2 + scrollY });
  }
  if (small.length) {
    small.sort((a, b) => a.px - b.px);
    add({
      // WCAG sets no minimum size; 12px is a common floor for body copy and labels, and under 10px is hard for anyone.
      check: 'small-text', key: 'page', severity: small[0].px < 10 ? 'medium' : 'low', metric: small.length, worse: 'up',
      where: [...new Set(small.slice(0, 3).map((x) => describe(x.block)))].join(', '),
      detail: `${small.length} text block(s) under ${minFont}px, the smallest ${round(small[0].px)}px: "${clean(small[0].text, 40)}"`,
    });
  }

  // ── Text covered by another element ──────────────────────────────────────────────────────────────────────────────
  // Hit-tested at the middle of each block's first line, one screen at a time. A fixed or sticky bar over the text is
  // usually the page scrolling under its chrome; it counts only when no scroll position brings the text out from
  // under it (a fixed header over the top of the hero, a bottom bar over the last line of the footer).
  const paints = (el) => {
    const s = style(el);
    if (opacityOf(el) < 0.5 || s.visibility !== 'visible') return false;
    // An inline <svg> takes hits over its whole box, painted or not; its shapes take them only where they paint, and
    // come before it in the stack when they are there.
    if (el instanceof SVGSVGElement) return false;
    if (el instanceof SVGElement || el.matches('img, video, canvas, iframe, picture, object, embed, input, select, textarea')) return true;
    return alpha(s.backgroundColor) > 0.5 || s.backgroundImage !== 'none';
  };
  const maxY = Math.max(0, doc.scrollHeight - vh);
  const positions = [];
  for (let y = 0; y < maxY; y += Math.round(vh * 0.8)) positions.push(y);
  positions.push(maxY);
  const pending = new Set(targets.slice(0, 3000));
  for (const y of positions) {
    scrollToY(y);
    for (const t of pending) {
      const cy = t.y - scrollY;
      if (cy < 1 || cy > vh - 1 || t.x < 1 || t.x > vw - 1) continue;
      const stack = document.elementsFromPoint(t.x, cy);
      const own = stack.findIndex((e) => e === t.el || t.el.contains(e));
      if (own === -1) {
        pending.delete(t); // the text itself does not take the hit (pointer-events: none): nothing to judge
        continue;
      }
      const cover = stack.slice(0, own).find((e) => !e.contains(t.el) && paints(e));
      if (!cover) {
        pending.delete(t);
        continue;
      }
      const bar = fixedOrSticky(cover);
      if (bar) {
        // Scrolling moves the text, not the bar: it can sit anywhere from t.y - maxY (scrolled to the end) to t.y
        // (at the top) in the window. Covered for good only if the bar spans all of that.
        const r = cover.getBoundingClientRect();
        if (r.top > Math.max(1, t.y - maxY) || r.bottom < Math.min(vh - 1, t.y)) continue; // try again further down
      }
      pending.delete(t);
      add({ check: 'text-covered', key: t.text, where: describe(t.block), severity: 'high', detail: `covered by ${describe(cover)}${bar ? ' (fixed or sticky; no scroll position shows the text)' : ''}` });
    }
  }
  scrollToY(0);

  // ── Tables ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const tables = [...document.querySelectorAll('table')].filter((t) => !['presentation', 'none'].includes(t.getAttribute('role')));
  for (const table of tables) {
    if (!table.checkVisibility({ visibilityProperty: true }) || hiddenOnPurpose(table)) continue;
    const rect = table.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const heads = [...table.querySelectorAll('th')].slice(0, 3).map((th) => clean(th.textContent, 20)).filter(Boolean);
    const name = clean(table.caption?.textContent || table.getAttribute('aria-label'), 50) || heads.join(' | ') || describe(table);
    const where = describe(table);
    const box = scroller(table);
    const rows = [...table.rows];
    const columns = Math.max(0, ...rows.map((r) => r.cells.length));

    if (!box) {
      const room = Math.min(vw, table.parentElement?.clientWidth || vw);
      if (rect.width > room + 1) {
        add({ check: 'table-overflow', key: name, where, severity: 'high', metric: round(rect.width / room, 2), worse: 'up', detail: `${Math.round(rect.width)}px wide in ${Math.round(room)}px and nothing scrolls it: cut off, or it widens the page` });
      }
    } else if (box.scrollWidth > box.clientWidth + 1) {
      const ratio = box.scrollWidth / box.clientWidth;
      if (ratio > 2) {
        add({ check: 'table-wide', key: name, where, severity: ratio > 3 ? 'high' : 'medium', metric: round(ratio, 2), worse: 'up', detail: `${round(ratio)}× the width of its scroll box (${box.scrollWidth}px in ${box.clientWidth}px): read a screen at a time` });
      }
      const body = rows.filter((r) => r.parentElement?.tagName !== 'THEAD' && r.cells.length > 1);
      const firstSticky = body.length && body.every((r) => style(r.cells[0]).position === 'sticky');
      if (ratio > 1.5 && columns >= 3 && body.length && !firstSticky) {
        add({ check: 'table-first-column', key: name, where, severity: 'low', detail: 'the first column scrolls away with the rest, so a reader loses which row a value belongs to' });
      }
    }

    // Cells: words broken in the middle, columns so narrow that text stands in a tower, text too small. A word is
    // what the browser may not break inside: up to and with a hyphen, dash or slash, where a break is normal.
    let broken = 0;
    let narrow = 0;
    let pieces = 0; // the most lines one word is spread over, and that word
    let word = '';
    let tower = '';
    let smallest = Infinity;
    for (const cell of table.querySelectorAll('td, th')) {
      if (!cell.checkVisibility({ visibilityProperty: true }) || hiddenOnPurpose(cell)) continue;
      const text = clean(cell.textContent, Infinity);
      if (!text) continue;
      const tops = [];
      let split = 0;
      const cellWalker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let n = cellWalker.nextNode(); n; n = cellWalker.nextNode()) {
        if (!n.textContent.trim() || hiddenOnPurpose(n.parentElement)) continue;
        for (const r of rectsOf(n)) tops.push(r.top);
        const px = parseFloat(style(n.parentElement).fontSize) * scaleOf(n.parentElement);
        if (px < smallest) smallest = px;
        for (const m of n.textContent.matchAll(/[^\s\-\u2010-\u2014/]+[\-\u2010-\u2014/]*/g)) {
          if (m[0].length < 2) continue;
          range.setStart(n, m.index);
          range.setEnd(n, m.index + m[0].length);
          const lines = linesOf([...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0).map((r) => r.top));
          if (lines > 1) split += 1;
          if (lines > pieces) [pieces, word] = [lines, m[0]];
        }
      }
      if (split) {
        broken += 1;
      } else if (linesOf(tops) >= 4 && text.length / linesOf(tops) < 10) {
        narrow += 1;
        tower ||= text;
      }
    }
    if (broken) add({ check: 'table-broken-words', key: name, where, severity: pieces >= 3 ? 'high' : 'medium', metric: broken, worse: 'up', detail: `${broken} cell(s) break words in the middle, e.g. "${clean(word, 40)}" over ${pieces} lines` });
    if (narrow) add({ check: 'table-narrow-column', key: name, where, severity: 'medium', metric: narrow, worse: 'up', detail: `${narrow} cell(s) stand text in a tower, 4+ lines of under 10 characters, e.g. "${clean(tower, 40)}"` });
    if (smallest < minFont) add({ check: 'table-small-text', key: name, where, severity: 'medium', metric: round(smallest), worse: 'down', detail: `text down to ${round(smallest)}px (after any scaling of the table)` });

    // Card layouts hide the header row on phones; then every cell has to say which column it is, from a ::before
    // label (data-label) or a label of its own that is shown. A two-column table of row headers and values needs none.
    const head = table.tHead;
    if (head && head.querySelector('th') && columns > 2) {
      const r = head.getBoundingClientRect();
      const shown = head.checkVisibility({ visibilityProperty: true }) && r.width > 2 && r.height > 2 && !hiddenOnPurpose(head);
      if (!shown) {
        const titles = [...(head.rows[head.rows.length - 1]?.cells ?? [])].map((c) => clean(c.textContent, 40).toLowerCase());
        const cells = [...table.querySelectorAll('tbody td')].filter((c) => c.checkVisibility());
        const labelled = cells.length && cells.every((c) => {
          const before = getComputedStyle(c, '::before');
          if (before.display !== 'none' && before.content && !['none', 'normal', '""', "''"].includes(before.content)) return true;
          const title = titles[c.cellIndex];
          return Boolean(title) && c.innerText.toLowerCase().includes(title);
        });
        if (cells.length && !labelled) {
          add({ check: 'table-headers-hidden', key: name, where, severity: 'high', detail: 'the column headers are not shown at this width and the cells carry no column label' });
        }
      }
    }
  }

  return { findings, stats: { width: vw, tables: tables.length, textBlocks: seen.size, dropped: Object.fromEntries(Object.entries(counts).filter(([, n]) => n > perCheck).map(([k, n]) => [k, n - perCheck])) } };
}
