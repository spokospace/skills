import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { compile, lint, loadPresets, matchQueries, MAX_LENGTH, parseQueries, reportUrl } from './gsc-regex.mjs';

const presets = loadPresets();
const levels = (pattern) => lint(pattern).map(({ level }) => level);

// [preset, queries it must match, queries it must not match]
const CASES = [
  ['long-tail', ['how to change a tyre', 'jak sprawdzić żarówki w aucie', "what's a t-shirt made of?"], ['two words', 'one two three four']],
  ['short-head', ['shoes', 'red shoes'], ['red running shoes']],
  ['questions-en', ['how to', 'What is seo'], ['show room', 'disc brakes', 'canyon rims']],
  ['questions-pl', ['która opona', 'ktora opona', 'jak'], ['jakość opon', 'coś innego']],
  ['questions-de', ['wie geht das'], ['wien hotel']],
  ['questions-no', ['når åpner butikken', 'hvor mye koster en sykkel'], ['erfaring sykkel']],
  ['ai-follow-ups-en', ['yes', 'yes please', 'can you show me a picture', 'what about diesel'], ['yes album', 'show room']],
  ['ai-follow-ups-pl', ['tak', 'więcej proszę', 'pokaż schemat', 'pokaz schemat'], ['tak zwany', 'pokazy mody paryż']],
  ['comparisons-en', ['a vs b', 'ahrefs alternative'], ['stop sign', 'canvas bag']],
  ['comparisons-pl', ['porównanie opon', 'najlepsze opony', 'roznica miedzy a i b', 'czym się różni a od b', 'czym rozni sie a od b', 'czym różnią się opony'], ['canvas', 'czym myć auto']],
  ['buying-en', ['used cars for sale', 'price list'], ['priceless art', 'dealer']],
  ['buying-pl', ['ile kosztuje opona', 'cena opony', 'opony olx'], ['scena', 'ocena opon']],
  ['store-en', ['shoe store', 'outlet'], ['restore backup', 'photoshop']],
  ['near-me', ['shoes near me'], ['shoes nearby']],
  ['towns-example', ['pralnia w krakowie', 'wroclaw pralnia', 'katowicach'], ['pralnia gdańsk']],
  ['problems-en', ['app not working', 'fix zipper'], ['fixture', 'prefix']],
  ['problems-pl', ['nie działa radio', 'nie dziala radio', 'błąd 500', 'objawy zużycia', 'naprawa skrzyni', 'jak naprawic zamek'], ['fan blade', 'naprawdę dobre auto']],
  ['year', ['polo 2024', '2026 trends'], ['1k0 2024abc', '120245']],
  ['part-number-vag', ['000 915 089 BC', '6R0853651'], ['vw polo 2012']],
  ['language-folder', ['https://example.com/pl/blog/'], ['https://example.com/en/pl/']],
  ['anchor-links', ['https://example.com/a/#b'], ['https://example.com/a/']],
];

test('every preset passes lint without errors or warnings', () => {
  for (const [name, pattern] of presets) assert.deepEqual(lint(pattern), [], name);
});

test('every preset has examples, and they match as described', () => {
  assert.deepEqual([...presets.keys()].sort(), CASES.map(([name]) => name).sort());
  for (const [name, yes, no] of CASES) {
    const regex = compile(presets.get(name));
    for (const query of yes) assert.ok(regex.test(query), `${name} should match "${query}"`);
    for (const query of no) assert.ok(!regex.test(query), `${name} should not match "${query}"`);
  }
});

test('lint reports what RE2 or Search Console rejects', () => {
  for (const pattern of ['', '^(?!.*brand).*$', '(?<=a)b', '(a)\\1', '(unclosed', 'a{1001}', 'a'.repeat(MAX_LENGTH + 1), '^(who|what)\\\\b']) {
    assert.ok(levels(pattern).includes('error'), pattern.slice(0, 30));
  }
  assert.ok(!levels('abcdef'.repeat(682) + 'abcd').includes('error'), `${MAX_LENGTH} characters are allowed`);
});

test('lint warns about patterns that work but return the wrong rows', () => {
  for (const pattern of ['^(\\w+\\s){4,}\\w+$', '\\bżarów', 'b(clean|fix)b', '([^" "]*s){7,}?', 'near me|in [cityname]', 'who|what|is', 'top',
    'pricing | discount', '(pricing |discount)', 'polo 1.4', '^/blog/', '^(/pl/|/en/)', '^(?:\\/blog)']) {
    assert.deepEqual([...new Set(levels(pattern))], ['warning'], pattern);
  }
});

test('lint accepts the correct form of the same patterns', () => {
  for (const pattern of ['pricing|discount', '[ |]pricing', 'pricing \\| discount', 'polo 1\\.4', 'polo 1[.]4', '/blog/', '^https://[^/]+/blog/', '(^|\\s)pricing(\\s|$)']) {
    assert.deepEqual(lint(pattern), [], pattern);
  }
});

test('(?-i) turns case sensitivity on', () => {
  assert.ok(compile('(?-i)/PL/').test('/PL/'));
  assert.ok(!compile('(?-i)/PL/').test('/pl/'));
  assert.ok(compile('(?i)/PL/').test('/pl/'));
});

test('reads the report export and plain lists', () => {
  const rows = parseQueries('\uFEFFTop queries,Clicks,Impressions,CTR,Position\r\n"shoes, red",3,40,7.5%,4.2\r\n"a ""b""",0,1,0%,9\r\n');
  assert.deepEqual(rows, [
    { query: 'shoes, red', clicks: 3, impressions: 40 },
    { query: 'a "b"', clicks: 0, impressions: 1 },
  ]);
  assert.deepEqual(parseQueries('one\n\ntwo, three\n').map((row) => row.query), ['one', 'two, three']);
  assert.deepEqual(parseQueries(''), []);
});

test('long-tail finds what the \\w version loses', () => {
  const rows = parseQueries('how to change a tyre\njak sprawdzić żarówki w aucie\nbest t-shirt for hot weather');
  assert.equal(matchQueries('^(\\w+\\s){4,}\\w+$', rows).length, 1);
  assert.equal(matchQueries(presets.get('long-tail'), rows).length, 3);
});

test('report link keeps the pattern intact', () => {
  const url = new URL(reportUrl('^\\S+(\\s\\S+){4,}$', 'sc-domain:example.com'));
  assert.equal(url.searchParams.get('query'), '~^\\S+(\\s\\S+){4,}$');
  assert.equal(url.searchParams.get('resource_id'), 'sc-domain:example.com');
  assert.equal(url.searchParams.get('num_of_days'), '90');
});

test('the module can be imported when the first argument is not a file', () => {
  const code = `import(${JSON.stringify(new URL('./gsc-regex.mjs', import.meta.url).href)})`;
  const { status, stderr } = spawnSync(process.execPath, ['-e', code, 'no-such-file'], { encoding: 'utf8' });
  assert.equal(status, 0, stderr);
});
