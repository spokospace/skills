// Text contrast from pixels, for the text axe leaves undecided (its color-contrast "incomplete": text over an image,
// a gradient, a pseudo-element or another element, where axe cannot know the background). shots.mjs photographs the
// box of such text with the text made transparent, and these functions judge the text colour against what is behind.
// No dependencies, so the arithmetic is tested without a browser.

/** WCAG 2 relative luminance of an sRGB colour, channels 0–255. */
export function luminance([r, g, b]) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 2 contrast ratio of two sRGB colours, 1–21. */
export function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** "rgb(1, 2, 3)", "rgba(1, 2, 3, 0.5)", "rgb(1 2 3 / 50%)" or "#rrggbb" → [r, g, b, a]; null for anything else. */
export function parseColor(text) {
  const value = String(text ?? '').trim();
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1);
  const m = value.match(/^rgba?\(([^)]+)\)$/i);
  if (!m) return null;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const rgb = parts.slice(0, 3).map(Number);
  const a = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? Number(parts[3].slice(0, -1)) / 100 : Number(parts[3]);
  return [...rgb, a].some(Number.isNaN) ? null : [...rgb, a];
}

/**
 * The contrast WCAG 1.4.3 asks of this text: 3:1 for large text (24px, or 18.66px bold), 4.5:1 otherwise.
 * axe's own figure ("4.5:1") wins when it gave one.
 */
export function required({ expected, fontSize, fontWeight }) {
  const given = parseFloat(String(expected ?? ''));
  if (given > 0) return given;
  const px = parseFloat(fontSize);
  const bold = Number(fontWeight) >= 700 || fontWeight === 'bold';
  return px >= 24 || (bold && px >= 18.66) ? 3 : 4.5;
}

// The background under text over a photo is never one colour. Judged by its worst 5%: one stray highlight does not
// fail a heading, but text that crosses a light patch does. A starting value, to be tuned on real pages.
export const WORST_SHARE = 0.05;

/**
 * Contrast of text colour `fg` ([r, g, b, a], a 0–1, already multiplied by the element's opacity) against the
 * background pixels in `rgba` (an RGBA byte buffer of the text's box with the text hidden). Translucent text is
 * blended over each pixel, as the browser paints it. Returns the ratio that all but the worst WORST_SHARE of the
 * background meets, and the median for the report.
 */
export function backgroundContrast(fg, rgba, share = WORST_SHARE) {
  const [fr, fgG, fb, fa = 1] = fg;
  const ratios = [];
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const bg = [rgba[i], rgba[i + 1], rgba[i + 2]];
    const text = [fa * fr + (1 - fa) * bg[0], fa * fgG + (1 - fa) * bg[1], fa * fb + (1 - fa) * bg[2]];
    ratios.push(ratio(text, bg));
  }
  if (!ratios.length) return null;
  ratios.sort((a, b) => a - b);
  const at = (q) => ratios[Math.min(ratios.length - 1, Math.floor(q * ratios.length))];
  return { worst: at(share), median: at(0.5), pixels: ratios.length };
}
