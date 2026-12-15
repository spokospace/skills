// Run: node --test "skills/**/*.test.mjs"
// The contrast arithmetic of contrast.mjs, without a browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backgroundContrast, glyphBackground, parseColor, ratio, required } from './contrast.mjs';

const near = (actual, expected, epsilon = 0.01) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} is not ${expected}`);
/** An RGBA buffer made of runs of one colour: pixels([colour, count], [colour, count], …). */
const pixels = (...runs) => Buffer.from(runs.flatMap(([[r, g, b], count]) => Array.from({ length: count }, () => [r, g, b, 255]).flat()));

test('ratio matches the WCAG reference values', () => {
  near(ratio([0, 0, 0], [255, 255, 255]), 21);
  near(ratio([255, 255, 255], [255, 255, 255]), 1);
  near(ratio([118, 118, 118], [255, 255, 255]), 4.54); // #767676 on white, the lightest grey that passes AA
  near(ratio([255, 255, 255], [0, 0, 0]), ratio([0, 0, 0], [255, 255, 255])); // order does not matter
});

test('colours as browsers and axe write them', () => {
  assert.deepEqual(parseColor('rgb(10, 20, 30)'), [10, 20, 30, 1]);
  assert.deepEqual(parseColor('rgba(10, 20, 30, 0.5)'), [10, 20, 30, 0.5]);
  assert.deepEqual(parseColor('rgb(10 20 30 / 50%)'), [10, 20, 30, 0.5]);
  assert.deepEqual(parseColor('#ff8000'), [255, 128, 0, 1]);
  assert.equal(parseColor('linear-gradient(red, blue)'), null);
  assert.equal(parseColor(undefined), null);
});

test('the ratio asked for: large text 3:1, other text 4.5:1, axe\'s own figure first', () => {
  assert.equal(required({ fontSize: '16px', fontWeight: '400' }), 4.5);
  assert.equal(required({ fontSize: '24px', fontWeight: '400' }), 3);
  assert.equal(required({ fontSize: '19px', fontWeight: '700' }), 3);
  assert.equal(required({ fontSize: '18px', fontWeight: '700' }), 4.5);
  assert.equal(required({ expected: '3:1', fontSize: '12px' }), 3);
});

test('white text over a dark photo with a small highlight passes, over a light patch it fails', () => {
  const dark = [20, 20, 30];
  const light = [230, 230, 220];
  // 2% of the box is a highlight: the worst 5% is still dark background.
  const highlight = backgroundContrast([255, 255, 255, 1], pixels([dark, 98], [light, 2]));
  assert.ok(highlight.worst > 15, JSON.stringify(highlight));
  // 30% of the box is light: the text crosses it and is lost there.
  const patch = backgroundContrast([255, 255, 255, 1], pixels([dark, 70], [light, 30]));
  assert.ok(patch.worst < 1.5, JSON.stringify(patch));
  assert.ok(patch.median > 15, JSON.stringify(patch));
});

test('translucent text is blended over the background before it is judged', () => {
  const white = pixels([[255, 255, 255], 10]);
  near(backgroundContrast([0, 0, 0, 1], white).worst, 21);
  // Black at 50% over white paints rgb(127.5, …): about 4:1, under 4.5:1.
  const half = backgroundContrast([0, 0, 0, 0.5], white).worst;
  assert.ok(half > 3.5 && half < 4.5, String(half));
  assert.equal(backgroundContrast([0, 0, 0, 1], Buffer.alloc(0)), null);
});

test('only the pixels the letters paint count: a light neighbour inside the text box does not', () => {
  // A capture 4 px wide, 2 rows: a white stripe on top (a neighbour the box takes in), a dark row below where the
  // white letters paint two pixels.
  const white = [255, 255, 255, 255];
  const hidden = Uint8Array.from([...white, ...white, ...white, ...white, 0, 0, 0, 255, 10, 10, 10, 255, 20, 20, 20, 255, 0, 0, 0, 255]);
  const shown = hidden.slice();
  shown.set(white, 5 * 4);
  shown.set(white, 6 * 4);
  const behind = glyphBackground(shown, hidden, 4, { x: 0, y: 0, width: 4, height: 2 });
  assert.deepEqual([...behind.pixels], [10, 10, 10, 255, 20, 20, 20, 255]);
  assert.equal(behind.share, 2 / 8);
  assert.ok(backgroundContrast([255, 255, 255, 1], behind.pixels).worst > 15);
  // Pixels outside the box, or a box partly off the capture: only what is inside both counts.
  assert.equal(glyphBackground(shown, hidden, 4, { x: 0, y: 0, width: 1, height: 2 }).pixels.length, 0);
  assert.equal(glyphBackground(shown, hidden, 4, { x: 2, y: 1, width: 5, height: 5 }).pixels.length, 4);
  // A pixel that also differs between two captures with the text shown changed on its own: not a letter.
  const again = shown.slice();
  again.set([200, 200, 200, 255], 6 * 4);
  assert.deepEqual([...glyphBackground(shown, hidden, 4, { x: 0, y: 0, width: 4, height: 2 }, again).pixels], [10, 10, 10, 255]);
});
