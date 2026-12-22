#!/usr/bin/env node
// Finds what is certainly or probably wrong in prose, and remembers which texts were edited.
// Usage: node text-check.mjs check [files…] [--base <ref>]   without files: the lines changed since the base
//        node text-check.mjs check --at <commit>             the same for a commit, as it is there (pre-push)
//        node text-check.mjs done <files…>                   records that these versions were edited
//        node text-check.mjs hook                            Stop hook of Claude Code: asks for the missing edits
// Exit 0 = no errors (warnings are printed), 1 = errors, 2 = wrong call; in hook mode 2 = keep working.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const CONFIG = '.humanize.json';
// \b knows only ASCII letters, so „że” would end inside a word.
const word = (source) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, 'giu');

/** [level, languages or null for all, pattern, advice] */
const RULES = [
  ['error', null, /oaicite|contentReference|turn\d+(?:search|view|news|image)\d+|utm_source=(?:chatgpt|openai)[\w.]*/gi, 'left over from a chatbot'],
  ['error', null, word('as an ai (?:language )?model|as of my last (?:training |knowledge )?update|jako model językowy'), 'left over from a chatbot'],
  ['error', null, word('i hope this helps|mam nadzieję, że (?:to|powyższe) (?:pomoże|pomogło|okaże się pomocne)'), 'left over from a chatbot'],
  ['error', null, /\[(?:your name|company name|insert [^\]]+|twoje imię|nazwa firmy|wstaw [^\]]+)\](?!\()/gi, 'placeholder'],

  ['error', ['pl'], word('na prawdę|napewno|wogóle|w ogule|narazie|conajmniej|przynajmiej|spowrotem|z pośród|po za tym|na codzień|na przeciwko|wziąść|orginaln\\p{L}*|poprostu|z tąd|w każdym bądź razie|okres czasu|cofn\\p{L}+ się do tyłu'), 'spelling or wording error'],
  ['error', ['en'], word('alot|recieve\\p{L}*|seperate\\p{L}*|definately|occured|(?:could|should|would) of|informations|advices|softwares|allows to'), 'spelling or grammar error'],

  ['warning', ['pl'], word('w dzisiejszych czasach|w dzisiejszym (?:cyfrowym )?świecie|w (?:erze|dobie) (?:cyfrow|sztucznej)\\p{L}*|w dynamicznie \\p{L}+ się|czy zastanawiał[ae]ś się|(?:warto|należy) (?:zauważyć|podkreślić|pamiętać|zaznaczyć|wspomnieć)|nie da się ukryć|nie jest tajemnicą|w związku z powyższym|podsumowując|reasumując'), 'cliché: start with the content'],
  ['warning', ['pl'], word('(?:liczne )?badania (?:pokazują|dowodzą|wskazują)|eksperci (?:są zgodni|twierdzą|podkreślają)'), 'whose? Name the source or cut it'],
  ['warning', ['en'], word('(?:studies|research) (?:shows?|suggests?|indicates?)|experts (?:agree|say|believe)'), 'whose? Name the source or cut it'],
  ['warning', ['pl'], word('na ten moment|finalnie|na koniec dnia|dedykowan\\p{L}*|w oparciu o|robi (?:sens|różnicę)|adres(?:uje|ować|ują) (?:problem|potrzeb|wyzwan)\\p{L}*|szyt\\p{L} na miarę|skrojon\\p{L}*'), 'probably a calque'],
  ['warning', ['pl'], word('holistyczn\\p{L}*|kompleksow\\p{L}*|innowacyjn\\p{L}*|przełomow\\p{L}*|rewolucyjn\\p{L}*|wartość dodan\\p{L}|szerok\\p{L}+ gam\\p{L}+|odgrywa\\p{L}* (?:kluczową|ważną|istotną) rolę'), 'empty word: say what exactly'],
  ['warning', ['en'], word("in today's (?:\\p{L}+[- ])*world|in the (?:age|era) of|it(?:'|’)?s (?:worth noting|important to (?:note|remember))|(?:let's|let’s) (?:dive|delve|explore)|in conclusion|at the end of the day|here's the thing|when it comes to|look no further|whether you're an? "), 'cliché: start with the content'],
  ['warning', ['en'], word('delv(?:e|es|ing)|leverag(?:e|es|ing)|utili[sz](?:e|es|ing)|seamless(?:ly)?|tapestry|testament to|pivotal|game[- ]changer|ever-evolving|cutting-edge|fast-paced|plays? an? (?:crucial|key|vital|pivotal) role'), 'empty word: say what exactly'],
];
/** Constructions that are fine once: [languages, limit, pattern, advice]. Counted in the whole text. */
const CLUSTERS = [
  [['pl'], 2, word('(?:to )?nie tylko [^.!?\\n]{2,80}?,? ale (?:też|także|również|i)|to nie (?:jest )?[^.!?,\\n]{2,60}[.,;]? to(?: jest)?'), '"nie X, tylko Y"'],
  [['en'], 2, word("not (?:just|only|merely) [^.!?\\n]{2,80}?(?:,|;|\\.)? (?:but|it(?:'|’)?s|they(?:'|’)?re)|(?:isn|aren)['’]t (?:just |only )?(?:about )?[^.!?,\\n]{2,60}[.,;] (?:it|they)(?:['’](?:s|re))"), '"not X but Y"'],
];

const usage = (message) => {
  console.error(`${message}\nUsage: text-check.mjs check [files…] [--base <ref>] [--at <commit>] | done <files…> | hook [--base <ref>]`);
  process.exit(2);
};
const git = (...args) => {
  const { status, stdout } = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return status === 0 ? stdout : null;
};

// ---------------------------------------------------------------- Project

function globToRegExp(glob) {
  let depth = 0;
  const source = glob.replace(/\*\*\/|\*\*|\*|\?|[{},]|[.+^$()|[\]\\]/g, (part) => {
    if (part === '**/') return '(?:.*/)?';
    if (part === '**') return '.*';
    if (part === '*') return '[^/]*';
    if (part === '?') return '[^/]';
    if (part === '{') { depth += 1; return '(?:'; }
    if (part === '}') { depth -= 1; return ')'; }
    if (part === ',') return depth ? '|' : ',';
    return `\\${part}`;
  });
  return new RegExp(`^${source}$`);
}

function readProject() {
  const root = git('rev-parse', '--show-toplevel')?.trim() ?? process.cwd();
  const file = join(root, CONFIG);
  if (!existsSync(file)) return { root, found: false, texts: [], banned: [], terms: [] };
  try {
    const { texts = [], banned = [], terms = [] } = JSON.parse(readFileSync(file, 'utf8'));
    for (const { dashes = 'any' } of texts) if (!['any', 'ranges', 'none'].includes(dashes)) throw new Error(`dashes: "${dashes}"`);
    return {
      root, found: true, terms,
      texts: texts.map((text) => ({ ...text, match: globToRegExp(text.files) })),
      banned: banned.map(({ pattern, instead, language }) => ['error', language ? [language] : null, word(pattern), `banned in this project${instead ? `, instead: ${instead}` : ''}`]),
    };
  } catch (error) {
    return usage(`${CONFIG}: ${error.message}`);
  }
}

const polish = (text) => (text.match(/[ąćęłńóśźż]/gi)?.length ?? 0) / (text.length || 1) > 0.01;
const english = (text) => (text.match(/\b(?:the|and|of|is|to)\b/gi)?.length ?? 0) / (text.split(/\s+/).length || 1) > 0.06;
const detect = (text) => (polish(text) ? 'pl' : english(text) ? 'en' : 'other');

/**
 * Files of the project's texts changed since the base, with the added lines (none when text was only removed); null
 * stands for a new file. With `at` as it is in that commit, otherwise in the working tree.
 */
function changedTexts(project, base, at) {
  const from = git('merge-base', base, at ?? 'HEAD')?.trim();
  if (!from) usage(`Cannot find ${base}: fetch it or pass --base <ref>`);
  const split = (text) => (text ?? '').split('\0').filter(Boolean);
  const here = ['-C', project.root, '--literal-pathspecs'];
  const range = at ? [from, at] : [from];
  const wanted = (file) => project.texts.some(({ match }) => match.test(file));
  const lines = new Map((at ? [] : split(git(...here, 'ls-files', '-z', '--others', '--exclude-standard'))).filter(wanted).map((file) => [file, null]));
  const changes = split(git(...here, 'diff', '--name-status', '-z', '-M', '--diff-filter=AMR', ...range));
  while (changes.length) {
    // A renamed file comes with both names, and git needs both to see that the rest of the text is old.
    const names = changes.splice(0, changes[0].startsWith('R') ? 3 : 2).slice(1);
    const file = names.at(-1);
    if (!wanted(file)) continue;
    const changed = new Set();
    const hunks = [...git(...here, 'diff', '-U0', '--no-ext-diff', '--no-color', '-M', ...range, '--', ...names).matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)];
    for (const [, start, count = '1'] of hunks) {
      for (let line = 0; line < Number(count); line += 1) changed.add(Number(start) + line);
    }
    if (hunks.length) lines.set(file, changed);
  }
  return lines;
}

// ---------------------------------------------------------------- Check

/** Blanks out what is not the author's prose and keeps every position. */
function mask(text, terms) {
  const blank = (part) => part.replace(/[^\n]/g, ' ');
  const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return [
    /^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[^\n]*$/gm, // code, also in a list
    /<(script|style|pre|code)\b[\s\S]*?<\/\1>/gi,
    /<Sources\b[\s\S]*?\/>/g, // titles of other people's pages
    /<!--[\s\S]*?-->|\{\/\*[\s\S]*?\*\/\}/g,
    // Inline code and crossed-out text, which is kept as it was. Together: each can hold the marks of the other.
    /`[^`\n]+`|(?<!\\)~~(?=\S)(?:`[^`\n]+`|(?!~~)[^\n`]|`(?![^`\n]+`))+?(?<=\S)~~/g,
    /^(?:import|export) .*$/gm,
    /^\s*>.*$/gm, // quotations
    /„[^”"\n]*[”"]|“[^”\n]*”|«[^»\n]*»/g,
    ...(escaped.length ? [word(escaped.join('|'))] : []),
  ].reduce((rest, pattern) => rest.replace(pattern, blank), text)
    // Addresses go last and stay visible to the rule about chatbot parameters.
    .replace(/https?:\/\/[^\s)"'<>]+/g, (url) => (/utm_source=(?:chatgpt|openai)/i.test(url) ? url : blank(url)));
}

function inspect(name, text, project, lines) {
  const entry = project.texts.find(({ match }) => match.test(name)) ?? {};
  const language = entry.language ?? detect(text);
  const prose = mask(text, project.terms);
  const found = [];
  const add = (level, index, what, advice) => {
    const line = text.slice(0, index).split('\n').length;
    if (!lines || lines.has(line)) found.push({ level, line, what: what.replace(/\s+/g, ' ').trim(), advice });
  };
  const dashes = { none: /[—–]/g, ranges: /—|(?<!\d ?)–|–(?! ?\d)/g }[entry.dashes];
  const rules = [...RULES, ...project.banned, ...(dashes ? [['error', null, dashes, `dash: the project allows ${entry.dashes === 'none' ? 'none' : 'them only between numbers'}`]] : [])];
  for (const [level, languages, pattern, advice] of rules) {
    if (languages && !languages.includes(language)) continue;
    for (const match of prose.matchAll(pattern)) add(level, match.index, match[0], advice);
  }
  for (const [languages, limit, pattern, advice] of CLUSTERS) {
    const matches = languages.includes(language) ? [...prose.matchAll(pattern)] : [];
    if (matches.length > limit) for (const match of matches) add('warning', match.index, match[0], `${advice}, ${matches.length} times in this text`);
  }
  return { language, found: found.sort((a, b) => a.line - b.line) };
}

function check(project, files, base, at) {
  if (files.length && at) usage('--at checks the changed texts of a commit, without files');
  if (!files.length && !project.texts.length) usage(`Name the files, or list the project's texts in ${CONFIG}`);
  const targets = files.length
    ? new Map(files.map((file) => [relative(project.root, resolve(file)).replaceAll('\\', '/'), null]))
    : changedTexts(project, base, at);
  const total = { error: 0, warning: 0 };
  const unknown = [];
  for (const [name, lines] of targets) {
    const file = join(project.root, name);
    if (!at && !existsSync(file)) usage(`No such file: ${name}`);
    const text = at ? git('show', `${at}:${name}`) : readFileSync(file, 'utf8');
    const { language, found } = inspect(name, text.replace(/\r\n/g, '\n'), project, lines);
    if (!['pl', 'en'].includes(language)) unknown.push(name);
    for (const { level, line, what, advice } of found) {
      total[level] += 1;
      console.log(`${name}:${line} ${level}: "${what}" - ${advice}`);
    }
  }
  if (unknown.length) console.log(`No phrases for the language of ${unknown.join(', ')}: only leftovers, dashes and the project's bans were checked`);
  console.log(`${targets.size} texts, ${total.error} errors, ${total.warning} warnings`);
  return total.error ? 1 : 0;
}

// ---------------------------------------------------------------- Record of edited versions

const recordFile = () => {
  const path = git('rev-parse', '--git-path', 'humanize.json')?.trim();
  return path ? resolve(path) : usage('Not a git repository: there is nothing to record');
};
const readRecord = () => {
  try {
    return JSON.parse(readFileSync(recordFile(), 'utf8'));
  } catch {
    return {};
  }
};
const hashOf = (file) => createHash('sha256').update(readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex');

function done(project, files) {
  const record = readRecord();
  for (const file of files) {
    if (!existsSync(file)) usage(`No such file: ${file}`);
    record[relative(project.root, resolve(file)).replaceAll('\\', '/')] = hashOf(file);
  }
  writeFileSync(recordFile(), JSON.stringify(record, null, 2));
  console.log(`Recorded: ${files.length}`);
  return 0;
}

function hook(project, base) {
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch { /* Started by hand. */ }
  // A session that was already sent back once may end: a hook must not trap it.
  if (input.stop_hook_active || !project.found || !git('merge-base', base, 'HEAD')) return 0;
  const record = readRecord();
  const missing = [...changedTexts(project, base).keys()].filter((name) => record[name] !== hashOf(join(project.root, name)));
  if (!missing.length) return 0;
  console.error(`These texts changed and were not edited in their current version:\n${missing.map((name) => `- ${name}`).join('\n')}\n`
    + 'Use the humanize skill on them, limited to what this branch changed, then record them with "text-check.mjs done". '
    + 'If a text is unfinished or not yours, say so in the final message instead.');
  return 2;
}

// ---------------------------------------------------------------- Call

let call;
try {
  call = parseArgs({ allowPositionals: true, options: { base: { type: 'string', default: 'origin/main' }, at: { type: 'string' } } });
} catch (error) {
  usage(error.message);
}
const { values: { base, at }, positionals: [command, ...files] } = call;
const project = readProject();
if (command === 'check') process.exitCode = check(project, files, base, at);
else if (command === 'done' && files.length) process.exitCode = done(project, files);
else if (command === 'hook' && !files.length) process.exitCode = hook(project, base);
else usage('Wrong call');
