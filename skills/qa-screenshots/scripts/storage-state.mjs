// Signed-in screenshots for qa-screenshots: QA_STORAGE_STATE names a Playwright storageState file (the cookies and
// localStorage of a session that something else created: a test site's start script, a login script, a browser).
// shots.mjs opens every page with that session. The file holds a live session, so it is never read from the
// output directory ("qa.sh evidence" publishes every .json it finds there).
import fs from 'node:fs';
import path from 'node:path';

/** A wrong call or a refused session: shots.mjs prints the message alone, without a stack trace. */
export class QaError extends Error {}

const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};

/**
 * Reads the storageState file named by QA_STORAGE_STATE. Returns null when the variable is empty, the state
 * object for browser.newContext() otherwise; throws QaError when the file is unusable or sits in the output
 * directory.
 */
export function readStorageState(file, outDir) {
  if (!file) return null;
  // Both the path as given and the file it resolves to: a link inside the output directory that points at a
  // session kept elsewhere would be published just the same.
  const within = (dir, target) => {
    const relative = path.relative(dir, target);
    return !relative.startsWith('..') && !path.isAbsolute(relative);
  };
  if (within(path.resolve(outDir), path.resolve(file)) || within(real(outDir), real(file))) {
    throw new QaError(`QA_STORAGE_STATE (${file}) is inside the output directory ${outDir}: "qa.sh evidence" publishes every .json there, and this file holds a session. Keep it somewhere else.`);
  }
  let state;
  try {
    state = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new QaError(`QA_STORAGE_STATE: cannot read ${file} as JSON (${error.code ?? error.message})`);
  }
  if (!Array.isArray(state?.cookies) && !Array.isArray(state?.origins)) {
    throw new QaError(`QA_STORAGE_STATE: ${file} is not a Playwright storageState file (it has neither "cookies" nor "origins")`);
  }
  return { cookies: state.cookies ?? [], origins: state.origins ?? [] };
}

/**
 * True when the browser ended on another page than the one asked for (another host or another path; a trailing
 * slash and the query do not count). With a session this means the site did not accept it and sent the browser
 * to its sign-in page.
 */
export function movedAway(requested, final) {
  const from = new URL(requested);
  const to = new URL(final);
  const trim = (p) => p.replace(/\/+$/, '');
  return from.host !== to.host || trim(from.pathname) !== trim(to.pathname);
}
