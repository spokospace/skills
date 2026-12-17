// The facts of one page, read from the HTML the server sends (no JavaScript is run).

import { bareHost, isWebAddress, strictKey } from './fetch.mjs';
import { parse } from './parse5.min.mjs';

const NOT_TEXT = new Set(['script', 'style', 'noscript', 'template', 'svg']);
const BLOCK = /^(address|article|aside|blockquote|br|dd|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|li|main|ol|option|p|pre|section|table|td|th|tr|ul)$/;
const ASSET = /\.(jpe?g|png|gif|webp|avif|svg|ico|css|js|mjs|json|xml|rss|atom|pdf|zip|gz|rar|7z|mp[34]|webm|ogg|wav|woff2?|ttf|docx?|xlsx?|pptx?|txt|apk|exe|dmg)$/i;
// Directives that carry a value after a colon; any other `name:` in X-Robots-Tag names a crawler.
const VALUED = /^(max-snippet|max-image-preview|max-video-preview|unavailable_after)$/;

const attr = (node, name) => node.attrs?.find((attribute) => attribute.name === name)?.value;
const countWords = (parts) => (parts.join('').match(/[\p{L}\p{N}]+/gu) ?? []).length;
const squash = (string) => string.replace(/\s+/g, ' ').trim();

/**
 * Does a robots value say noindex to Google? Repeated X-Robots-Tag headers arrive joined with commas,
 * so a crawler name holds until the next one: `bingbot: noindex` is not about Google.
 */
export function saysNoindex(value) {
  let scope = '';
  for (const part of String(value ?? '').toLowerCase().split(',')) {
    const [, name, rest] = part.match(/^\s*([\w-]+)\s*:(.*)$/) ?? [];
    if (name && !VALUED.test(name)) scope = name;
    const directive = (name && !VALUED.test(name) ? rest : part).trim();
    if (['noindex', 'none'].includes(directive) && (scope === '' || scope === 'googlebot')) return true;
  }
  return false;
}

export const isAsset = (url) => ASSET.test(new URL(url).pathname);

function isConsent(node) {
  return /(^|[\s_-])(cookie|consent|gdpr|rodo)s?[_-]?(consent|banner|bar|notice|popup|modal|dialog|layer)/i.test(`${attr(node, 'id') ?? ''} ${attr(node, 'class') ?? ''}`);
}

/**
 * The JSON-LD items that describe the page ({ type, fields }), how many blocks do not parse, and the
 * @id references that nothing on the page defines.
 */
function readJsonLd(blocks) {
  const items = [];
  const defined = new Set();
  const references = new Set();
  let errors = 0;
  const visit = (value, isOwn) => {
    if (Array.isArray(value)) value.forEach((item) => visit(item, isOwn));
    else if (value && typeof value === 'object') {
      const id = value['@id'];
      if (typeof id === 'string') (Object.keys(value).length === 1 ? references : defined).add(id);
      if (isOwn && value['@type']) items.push({ type: [value['@type']].flat(), fields: Object.keys(value).filter((key) => ![null, ''].includes(value[key])) });
      for (const [key, child] of Object.entries(value)) visit(child, isOwn && ['@graph', 'mainEntity'].includes(key));
    }
  };
  for (const block of blocks) {
    try {
      visit(JSON.parse(block), true);
    } catch {
      errors++;
    }
  }
  // Only fragments: a bare page address as @id names that page and needs no definition here.
  return { items, errors, dangling: [...references].filter((id) => id.includes('#') && !defined.has(id)) };
}

/** A byte-order mark wins over the header, and the header over the <meta>. */
export function decodeHtml(bytes, contentType) {
  const start = bytes.toString('latin1', 0, 1024);
  const marked = [['\xef\xbb\xbf', 'utf-8'], ['\xfe\xff', 'utf-16be'], ['\xff\xfe', 'utf-16le']].find(([mark]) => start.startsWith(mark))?.[1];
  const labels = [marked, /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType ?? '')?.[1], /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(start)?.[1]];
  for (const label of labels.filter(Boolean)) {
    try {
      return new TextDecoder(label).decode(bytes);
    } catch { /* an unknown name: try the next one */ }
  }
  return new TextDecoder().decode(bytes);
}

/**
 * The entries of a Link header (RFC 8288). Parameters are read one after another, so a comma, a
 * semicolon or a `<` inside quotes does not start the next one.
 */
export function parseLinkHeader(header) {
  const entries = [];
  const parameter = /\s*;\s*([^\s=;,]+)\s*(?:=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s;,]*)))?/y;
  const target = /<([^>]*)>/g;
  for (let match; (match = target.exec(header ?? ''));) {
    const params = {};
    parameter.lastIndex = target.lastIndex;
    for (let found; (found = parameter.exec(header));) {
      target.lastIndex = parameter.lastIndex;
      params[found[1].toLowerCase()] ??= (found[2] ?? found[3] ?? '').replace(/\\(.)/g, '$1');
    }
    entries.push({ href: match[1].trim(), rel: (params.rel ?? '').toLowerCase().split(/\s+/), params });
  }
  return entries;
}

export function readPage(bytes, headers, url) {
  return pageFacts(decodeHtml(bytes, headers.get('content-type')), url, headers);
}

export function pageFacts(html, url, headers = new Headers()) {
  const facts = { title: null, description: null, h1: [], lang: '', canonicals: [], robots: [], hreflang: [], ogImage: null };
  const links = []; // { href, inMain, outside }
  const jsonLd = [];
  const mainText = [];
  const bodyText = [];
  const relative = [];
  let base; // the first <base href> counts
  let hasMain = false;
  let scripts = 0;
  const firstImage = {}; // in <main> and in the whole content: lazy, and near the top?

  const textOf = (node) => {
    if (node.nodeName === '#text') return node.value;
    if (node.tagName === 'img') return attr(node, 'alt') ?? ''; // a logo in the h1 names the page too
    if (NOT_TEXT.has(node.tagName)) return '';
    const inner = (node.childNodes ?? []).map(textOf).join('');
    return BLOCK.test(node.tagName ?? '') ? ` ${inner} ` : inner;
  };

  const readElement = (node, context) => {
    const tag = node.tagName;
    if (tag === 'html') facts.lang = (attr(node, 'lang') ?? '').trim();
    else if (tag === 'base' && attr(node, 'href')) base ??= strictKey(attr(node, 'href'), url) ?? url;
    else if (tag === 'title' && !context.svg) facts.title ??= squash(textOf(node));
    else if (tag === 'meta') {
      const name = (attr(node, 'name') ?? attr(node, 'property') ?? '').trim().toLowerCase();
      const content = (attr(node, 'content') ?? '').trim();
      if (name === 'description') facts.description ??= squash(content);
      else if ((name === 'robots' || name === 'googlebot') && content) facts.robots.push({ from: `meta ${name}`, value: content });
      else if (name === 'og:image' && content) facts.ogImage ??= content;
    } else if (tag === 'link' && attr(node, 'href') !== undefined) {
      const rel = (attr(node, 'rel') ?? '').toLowerCase().split(/\s+/);
      if (rel.includes('canonical') && attr(node, 'href').trim()) relative.push(['canonical', attr(node, 'href').trim()]);
      else if (rel.includes('alternate') && attr(node, 'hreflang')) relative.push(['hreflang', attr(node, 'href').trim(), attr(node, 'hreflang').trim()]);
    } else if (tag === 'h1') facts.h1.push(squash(textOf(node)));
    else if (tag === 'a' && attr(node, 'href') !== undefined) links.push({ href: attr(node, 'href').trim(), ...context });
    else if (tag === 'img' && !context.outside) {
      firstImage[context.inMain ? 'main' : 'body'] ??= attr(node, 'loading')?.toLowerCase() === 'lazy' && countWords(context.inMain ? mainText : bodyText) < 80;
    } else if (tag === 'script') {
      scripts++;
      if ((attr(node, 'type') ?? '').trim().toLowerCase() === 'application/ld+json') jsonLd.push((node.childNodes ?? []).map((child) => child.value ?? '').join(''));
    }
  };

  // An explicit stack: generated pages nest deeper than the call stack likes.
  const stack = [[parse(html), { inMain: false, outside: false, inContent: false, svg: false }]];
  while (stack.length) {
    const [node, context] = stack.pop();
    if (node.nodeName === '#text') {
      if (!context.outside && !context.svg && !context.hidden) (context.inMain ? mainText : bodyText).push(node.value);
      continue;
    }
    let next = context;
    const tag = node.tagName;
    if (tag) {
      readElement(node, context);
      const isMain = tag === 'main' || attr(node, 'role') === 'main';
      if (isMain) hasMain = true;
      const leaves = tag === 'nav' || attr(node, 'role') === 'navigation' || isConsent(node)
        || (['header', 'footer', 'aside'].includes(tag) && !context.inContent);
      next = {
        inMain: context.inMain || isMain,
        outside: context.outside || (leaves && !isMain && !['html', 'body', 'article'].includes(tag)),
        inContent: context.inContent || isMain || ['article', 'section'].includes(tag),
        svg: context.svg || tag === 'svg',
        hidden: context.hidden || NOT_TEXT.has(tag) || tag === 'head',
      };
      if (BLOCK.test(tag) && !next.outside && !next.hidden) (next.inMain ? mainText : bodyText).push(' ');
    }
    const children = node.childNodes ?? [];
    for (let i = children.length - 1; i >= 0; i--) stack.push([children[i], next]);
  }

  // <base> may follow the first link, so addresses are resolved at the end.
  base ??= url;
  for (const [kind, href, lang] of relative) {
    const target = strictKey(href, base) ?? href;
    if (kind === 'hreflang') facts.hreflang.push({ lang, href: target });
    else if (!facts.canonicals.includes(target)) facts.canonicals.push(target);
  }
  for (const { href, rel, params } of parseLinkHeader(headers.get('link'))) {
    const target = strictKey(href, url);
    if (!target || params.anchor) continue; // anchor= speaks about another resource
    if (rel.includes('canonical') && !facts.canonicals.includes(target)) facts.canonicals.push(target);
    if (rel.includes('alternate') && params.hreflang) facts.hreflang.push({ lang: params.hreflang, href: target });
  }
  const header = headers.get('x-robots-tag');
  if (header) facts.robots.push({ from: 'X-Robots-Tag', value: header });
  facts.noindex = facts.robots.some(({ from, value }) => saysNoindex(from === 'X-Robots-Tag' ? value : value.replace(/:/g, '=')));

  const bodyLinks = new Set();
  const menuLinks = new Set();
  const host = bareHost(url);
  for (const { href, inMain, outside } of links) {
    const target = href && !href.startsWith('#') ? strictKey(href, base) : null;
    if (!isWebAddress(target) || bareHost(target) !== host) continue;
    if (!outside && (inMain || !hasMain)) bodyLinks.add(target);
    else menuLinks.add(target);
  }
  for (const target of bodyLinks) menuLinks.delete(target);

  const text = hasMain ? mainText : bodyText;
  const { items, errors, dangling } = readJsonLd(jsonLd);
  return {
    ...facts,
    title: facts.title ?? '',
    description: facts.description ?? '',
    ogImage: facts.ogImage ? strictKey(facts.ogImage, base) : null,
    words: countWords(text),
    scripts,
    jsonLd: items,
    jsonLdErrors: errors,
    jsonLdDangling: dangling,
    firstImageLazy: firstImage[hasMain ? 'main' : 'body'] ?? false,
    bodyLinks: [...bodyLinks],
    menuLinks: [...menuLinks],
  };
}
