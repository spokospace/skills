#!/usr/bin/env node
// Takes the screenshots of one revision with the qa-screenshots skill: every state of every variant and of
// every extra screen (a page that is neither the index nor a variant; its states are the ones its own bar links).
// Usage: node shots.mjs <revision folder>
//   env QA_SCREENSHOTS=<path to qa-screenshots/scripts/qa.sh>, when that skill is not installed next to this one
//   env CHROME_PATH=<browser binary>, as for qa-screenshots
// Writes into shots/: <page>-<state>-1440.png for every state (full page), <page>-<state>-375.png, -768.png
// and -1440-fold.png (the first screen alone) for the first state, and report.json (page height at each width and
// axe violations at 1440 px, for every page and state). Pictures of an earlier run that no longer apply go.
// Exit 0 = taken, 1 = the browser run failed (shots/ is left as it was), 2 = wrong call, qa-screenshots not
// found, or a state or page name that cannot be a file name of its own.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { nameProblems, read, readRevision, shotNames } from './revision.mjs';

const TAG = 'mockup';
const dir = process.argv[2] && resolve(process.argv[2]);
const qa = process.env.QA_SCREENSHOTS ?? join(dirname(fileURLToPath(import.meta.url)), '../../qa-screenshots/scripts/qa.sh');
if (!dir || !existsSync(join(dir, 'README.md'))) {
  console.error('Usage: node shots.mjs <path to the revision folder>');
  process.exit(2);
}
if (!existsSync(qa)) {
  console.error(`qa-screenshots is not at ${qa}; set QA_SCREENSHOTS to its scripts/qa.sh`);
  process.exit(2);
}
const { variants, states, extras } = readRevision(dir);
const pages = [...variants.map((name) => ({ name, states })), ...extras];
const names = shotNames(variants, states, extras);
// The names come from the README and become paths: nothing is written before they are known to be plain names.
const unusable = nameProblems(states, names);
if (unusable.length) {
  console.error(`No screenshots: ${unusable.join('; ')}.`);
  process.exit(2);
}
const wanted = new Set(names);
const shots = join(dir, 'shots');
const urlOf = (page, state) => `${pathToFileURL(join(dir, `${page}.html`))}?state=${state}`;

/**
 * One browser run for all pages; the pictures get names a person can read. Throws when the run fails or a
 * picture is missing, and only then, with everything at hand, writes into shots/.
 */
function take(temp) {
  const urls = pages.flatMap((page) => page.states.map((state) => urlOf(page.name, state)));
  // The mockups keep the three widths their README and index show, whatever qa-screenshots takes by default.
  const run = spawnSync('sh', [qa, 'shots', temp, TAG, ...urls], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, QA_FOLD: '1', QA_WIDTHS: '375,768,1440' } });
  if (run.status !== 0) throw new Error(`"qa.sh shots" ended with ${run.status ?? run.error?.message}`);
  const taken = JSON.parse(read(join(temp, `${TAG}-meta.json`))).pages;
  const axe = JSON.parse(read(join(temp, `${TAG}-axe.json`)));
  const report = {};
  const pictures = new Map(); // name in shots/ → the file qa-screenshots wrote
  for (const { name: page, states: ofPage } of pages) {
    report[page] = {};
    for (const state of ofPage) {
      const entry = taken[urlOf(page, state)];
      if (!entry?.slug || !entry.widths) throw new Error(`qa-screenshots wrote no entry for ${page}, state ${state}; has its ${TAG}-meta.json changed?`);
      const height = {};
      for (const [width, measured] of Object.entries(entry.widths)) {
        height[width] = measured.height;
        for (const suffix of ['', '-fold']) {
          const name = `${page}-${state}-${width}${suffix}.png`;
          if (wanted.has(name)) pictures.set(name, join(temp, `${TAG}-${entry.slug}-${width}${suffix}.png`));
        }
      }
      report[page][state] = { height, axe: axe[urlOf(page, state)] ?? [] };
    }
  }
  const missing = names.filter((name) => !pictures.has(name) || !existsSync(pictures.get(name)));
  if (missing.length) throw new Error(`qa-screenshots wrote no picture for ${missing.join(', ')}`);
  for (const [name, from] of pictures) copyFileSync(from, join(shots, name));
  writeFileSync(join(shots, 'report.json'), JSON.stringify(report, null, 1) + '\n');
}

mkdirSync(shots, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'plan-prototype-'));
try {
  take(temp);
} catch (error) {
  console.error(`No screenshots: ${error.message}. Fix it, or record "Verification: not-run" in the README.`);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
if (!process.exitCode) {
  for (const name of readdirSync(shots)) {
    if (name.endsWith('.png') && !wanted.has(name)) rmSync(join(shots, name));
  }
  console.log(`${wanted.size} screenshots in ${join(process.argv[2], 'shots')}; page heights and axe findings in shots/report.json`);
}
