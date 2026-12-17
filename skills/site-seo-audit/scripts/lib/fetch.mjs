// One request at a time: no redirect is followed here, so the crawl sees every hop with its real status.

import { gunzipSync } from 'node:zlib';

export const USER_AGENT = 'site-seo-audit/1.0 (+https://github.com/spokospace/skills)';
const REDIRECT = new Set([301, 302, 303, 307, 308]);
const PAGE_CAP = 8 * 1024 * 1024; // a page above this is cut, not refused
const SITEMAP_CAP = 60 * 1024 * 1024; // the protocol allows 50 MB; also the cap after unpacking
const MAX_RETRY_AFTER = 60_000; // one header must not stall the run
// Pages a bot protection answers with instead of the site. The scripts alone prove nothing on a
// normal page: the same protection adds them to pages it lets through.
const CHALLENGE_TITLE = /<title>\s*(Just a moment|Attention Required! \| Cloudflare|Access denied|Pardon Our Interruption)/i;
const CHALLENGE_SCRIPT = /_Incapsula_Resource|captcha-delivery\.com|sgcaptcha/i;

/** One spelling of percent escapes: %c5 and %C5 are the same letter. */
export const upperEscapes = (text) => text.replace(/%[0-9a-f]{2}/gi, (escape) => escape.toUpperCase());

/** Can this be fetched and compared at all? Pages carry addresses like `https://[object Object]/`. */
export const isWebAddress = (url) => /^https?:\/\//i.test(url ?? '') && URL.canParse(url);

/** The address without its fragment and with one spelling of percent escapes. A trailing slash stays significant. */
export function strictKey(url, base) {
  try {
    const parsed = new URL(url, base);
    parsed.hash = '';
    return upperEscapes(parsed.href);
  } catch {
    return null;
  }
}

export const bareHost = (url) => new URL(url).host.replace(/^www\./, '');

async function readCapped(response, cap) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    chunks.push(chunk);
    size += chunk.length;
    if (size > cap) break; // leaving the loop cancels the stream
  }
  return { body: Buffer.concat(chunks).subarray(0, cap), isCut: size > cap };
}

/** Retry-After holds seconds or a date; Date.parse would also make a date of "-5" or "1.5". */
export function parseRetryAfter(value, now = Date.now()) {
  const text = (value ?? '').trim();
  if (/^\d+$/.test(text)) return Number(text) * 1000;
  const at = /[a-z]/i.test(text) ? Date.parse(text) : NaN;
  return Number.isNaN(at) ? 0 : Math.max(0, at - now);
}

/**
 * @returns {Promise<{status: number, location?: string, headers: Headers, body?: Buffer, error?: string,
 *   retryAfterMs?: number, blocked?: boolean}>} status 0 = no answer; a 3xx without `location` leads nowhere
 */
export async function request(url, { timeout = 15000, userAgent = USER_AGENT, accept = 'text/html,*/*;q=0.5', cap = PAGE_CAP, wantBody = () => true } = {}) {
  try {
    const response = await fetch(url, {
      redirect: 'manual',
      headers: { 'user-agent': userAgent, accept },
      signal: AbortSignal.timeout(timeout), // covers the body too: a server may stall after its headers
    });
    const { status, headers } = response;
    const answer = { status, headers };
    const location = headers.get('location');
    if (REDIRECT.has(status) && location) {
      await response.body?.cancel();
      // Raw UTF-8 in a header arrives as latin1.
      const target = strictKey(Buffer.from(location, 'latin1').toString('utf8'), url);
      if (isWebAddress(target)) answer.location = target;
      else answer.error = `Location: ${location.slice(0, 200)}`;
      return answer;
    }
    if (headers.get('cf-mitigated') === 'challenge') answer.blocked = true;
    if (status >= 300) {
      const start = (await readCapped(response, 64 * 1024)).body.toString('utf8');
      if (CHALLENGE_TITLE.test(start) || CHALLENGE_SCRIPT.test(start)) answer.blocked = true;
      const wait = parseRetryAfter(headers.get('retry-after'));
      if (wait) answer.retryAfterMs = Math.min(wait, MAX_RETRY_AFTER);
      return answer;
    }
    if (!wantBody(headers)) {
      await response.body?.cancel();
      return answer;
    }
    Object.assign(answer, await readCapped(response, cap));
    if (CHALLENGE_TITLE.test(answer.body.toString('latin1', 0, 4096))) answer.blocked = true;
    return answer;
  } catch (error) {
    const reason = error.name === 'TimeoutError' ? `no answer in ${timeout} ms` : error.cause?.code ?? error.cause?.message ?? error.message;
    return { status: 0, headers: new Headers(), error: reason };
  }
}

/** Follows redirects for the few addresses that are checked outside the crawl. */
export async function follow(url, options) {
  const hops = [];
  const seen = new Set();
  let current = strictKey(url);
  for (;;) {
    const answer = await request(current, options);
    if (!answer.location) return { ...answer, url: current, hops };
    hops.push({ url: current, status: answer.status });
    seen.add(current);
    if (seen.has(answer.location) || hops.length >= 10) return { ...answer, status: 0, error: 'redirect loop', url: current, hops };
    current = answer.location;
  }
}

/** Gzip is known by its first bytes: servers name .xml.gz files in many ways. */
function decodeSitemap(body) {
  const isGzip = body[0] === 0x1f && body[1] === 0x8b;
  try {
    return { content: new TextDecoder().decode(isGzip ? gunzipSync(body, { maxOutputLength: SITEMAP_CAP }) : body) };
  } catch (error) {
    return { error: error.code === 'ERR_BUFFER_TOO_LARGE' ? 'too large' : 'damaged gzip file' };
  }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (value) => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>|&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, cdata, hex, decimal, name) => {
  if (cdata !== undefined) return cdata;
  if (name) return ENTITIES[name.toLowerCase()];
  const code = hex ? parseInt(hex, 16) : Number(decimal);
  return code <= 0x10ffff ? String.fromCodePoint(code) : '';
}).trim();

/** A scan, not an HTML parser: parse5 drops CDATA and prefixed tags, and is eight times slower on 50,000 URLs. */
export function parseSitemap(xml) {
  const source = xml.replace(/<!--[\s\S]*?-->/g, '');
  const kind = /<(?:[\w.-]+:)?(urlset|sitemapindex)\b/.exec(source)?.[1];
  const entries = [];
  // The protocol also allows a text file with one address per line.
  const lines = source.trim().split(/\s*\n\s*/);
  if (!kind && lines.every(isWebAddress)) return { kind: 'text', entries: lines.map((loc) => ({ loc, lastmod: '', alternates: [] })) };
  for (const [, prefix, , inner] of source.matchAll(/<((?:[\w.-]+:)?)(url|sitemap)\s*>([\s\S]*?)<\/\1\2\s*>/g)) {
    const read = (tag) => {
      const match = new RegExp(`<${prefix}${tag}\\b[^>]*>([\\s\\S]*?)</${prefix}${tag}\\s*>`).exec(inner);
      return match ? decodeXml(match[1]) : '';
    };
    const alternates = [];
    for (const [tag] of inner.matchAll(/<(?:[\w.-]+:)?link\b[^>]*>/g)) {
      const value = (name) => {
        const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
        return match ? decodeXml(match[1] ?? match[2]) : '';
      };
      if (value('rel') === 'alternate' && value('hreflang')) alternates.push({ lang: value('hreflang'), href: value('href') });
    }
    const loc = read('loc');
    if (loc) entries.push({ loc, lastmod: read('lastmod'), alternates });
  }
  return { kind, entries, isUnclosed: Boolean(kind) && !new RegExp(`</(?:[\\w.-]+:)?${kind}\\s*>|<(?:[\\w.-]+:)?${kind}\\b[^>]*/>`).test(source) };
}

/**
 * Reads the given sitemaps and the ones their indexes list.
 * @returns {Promise<{urls: Map<string, {lastmod: string, alternates: object[]}>, files: number, problems: object[]}>}
 */
export async function readSitemaps(starts, options) {
  const urls = new Map();
  let files = 0;
  const problems = [];
  const seen = new Set();
  const walk = async (url, depth) => {
    if (seen.has(url)) return;
    seen.add(url);
    const answer = await follow(url, { ...options, cap: SITEMAP_CAP, accept: 'application/xml,text/xml,*/*;q=0.5', timeout: Math.max(options.timeout, 30000) });
    if (answer.blocked || answer.status !== 200) {
      problems.push({ url, problem: 'unreadable', detail: answer.blocked ? 'bot protection' : answer.error ?? `HTTP ${answer.status}` });
      return;
    }
    const { content, error } = answer.isCut ? { error: 'too large' } : decodeSitemap(answer.body);
    const { kind, entries, isUnclosed } = error ? {} : parseSitemap(content);
    if (!kind) {
      problems.push({ url, problem: 'unreadable', detail: error ?? 'not a sitemap' });
      return;
    }
    if (isUnclosed) problems.push({ url, problem: 'cut off', detail: `no closing tag after ${entries.length} entries` });
    files++;
    if (kind === 'sitemapindex') {
      if (depth) problems.push({ url, problem: 'nested index', detail: 'an index inside an index is not supported' });
      for (const { loc } of entries) {
        const child = strictKey(loc, url);
        if (child && depth < 3) await walk(child, depth + 1);
      }
      return;
    }
    if (entries.length > 50000) problems.push({ url, problem: 'too many URLs', detail: `${entries.length}, the limit is 50,000 per file` });
    for (const { loc, lastmod, alternates } of entries) {
      const key = strictKey(loc);
      if (!isWebAddress(key)) problems.push({ url, problem: 'not an absolute URL', detail: loc.slice(0, 200) });
      // The same article in the main and the news sitemap is normal: the first entry wins.
      else if (!urls.has(key)) urls.set(key, { lastmod, alternates });
    }
  };
  for (const start of starts) await walk(start, 0);
  return { urls, files, problems };
}
