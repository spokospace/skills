// What check-prototype.mjs and shots.mjs both need to know about a revision folder.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const WIDTHS = [375, 768, 1440];
export const WIDEST = WIDTHS.at(-1);
/** A place a template leaves to be filled in: {{what it is}}. */
export const PLACEHOLDER = /\{\{[^{}]*\}\}/;
export const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

/** The value of a "Name: value" header line of README.md; null when missing or still a {{placeholder}}. */
export function header(readme, name) {
  const value = readme.match(new RegExp(`^${name}:[ \\t]*(.*)$`, 'm'))?.[1].trim();
  return value && !PLACEHOLDER.test(value) ? value : null;
}

/** The README without its "Name: value" header line, to compare two versions apart from that line. */
export const withoutHeader = (readme, name) => readme.replace(new RegExp(`^${name}:.*\\n?`, 'm'), '');

/**
 * The README text, the variants (variant-a…) from the files, their states from the README's "States:" line, and
 * the extra screens (any other page except the index), each with the states its own bar links (href="?state=…").
 */
export function readRevision(dir) {
  const readme = existsSync(join(dir, 'README.md')) ? read(join(dir, 'README.md')) : '';
  const pages = readdirSync(dir).filter((name) => name.endsWith('.html') && name !== 'index.html').sort().map((name) => name.slice(0, -5));
  const variants = pages.filter((name) => /^variant-[a-z]$/.test(name));
  const states = (header(readme, 'States') ?? '').split(',').map((state) => state.trim()).filter(Boolean);
  const extras = pages.filter((name) => !variants.includes(name)).map((name) => ({
    name,
    states: [...new Set([...read(join(dir, name + '.html')).matchAll(/href=["']\?state=([a-z0-9-]+)["']/g)].map(([, state]) => state))],
  }));
  return { readme, variants, states, extras };
}

/**
 * The screenshots a revision keeps, for the variants and the extra screens: every state as a full page at the
 * widest size; the first state also at the other sizes and as its first screen alone ("fold"), the picture in
 * which variants are compared side by side. Enough to compare, small enough to commit.
 */
export function shotNames(variants, states, extras = []) {
  return [...variants.map((name) => ({ name, states })), ...extras].flatMap((page) => page.states.flatMap((state, index) => [
    ...WIDTHS.filter((width) => index === 0 || width === WIDEST).map((width) => `${page.name}-${state}-${width}.png`),
    ...(index === 0 ? [`${page.name}-${state}-${WIDEST}-fold.png`] : []),
  ]));
}
