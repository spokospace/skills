# test-coverage — Playwright VRT, interaction tests, CI

1. **VRT tests against production `BASE_URL`** validating unmerged code: tests need a skip mechanism keyed on a *positive* "old layout still deployed" signal (e.g., `.mtc` absent after hydration), NOT on hydration never completing (catch-all swallows real regressions).

2. **Hydration timeout in skip helpers**: only swallow timeouts for specific known-bad URLs (where production has a pre-existing issue); other URL timeouts should throw so post-deploy hydration regressions surface loudly.

2b. **Skip carve-outs need an expiry date**: any `test.skip()` keyed on "feature not deployed yet" or "known prod issue" or "baseline not committed yet" must time-bound itself. Without an expiry, post-deploy regressions get masked indefinitely — the skip silently passes a test that should now be failing. Pattern (apply uniformly to ALL related skip conditions — hydration timeout, missing redesigned selector, missing baseline):
```ts
const SKIP_EXPIRY = new Date('2026-07-15');
const skipsExpired = () => new Date() > SKIP_EXPIRY;

// Pre-expiry: skip cleanly. Post-expiry: surface as a hard failure.
if (condition) {
  if (!skipsExpired()) {
    test.skip(true, `reason (expires ${SKIP_EXPIRY.toISOString().slice(0, 10)})`);
    return;
  }
  throw new Error('Actionable message — name the exact command to fix it.');
  // OR: expect(condition, 'expected post-deploy state').toBeFalsy();
}
```
The post-expiry failure message must name a concrete action (e.g., "run `workflow_dispatch -f update_snapshots=true`") so on-call doesn't have to reverse-engineer the test code.

3. **Baseline-existence gate**: before screenshot tests run against features not yet on production, gate by `existsSync(baseline)`. **Bypass the gate when `testInfo.config.updateSnapshots === 'all' | 'changed'`** — otherwise `--update-snapshots` can never bootstrap missing baselines.

4. **Workflow `paths:` filter must include**: `tests/**`, `__screenshots__/**`, `playwright.config.*`, `pnpm-lock.yaml`, AND `.github/workflows/<the-workflow>.yml` itself. Without these, PRs that only change tests/baselines/config/lockfile/workflow bypass coverage.

5. **screenshot.css `position: static !important` masks sticky/absolute**: the fullPage baseline doesn't validate those positions. Add focused viewport assertions (no `stylePath`) — scroll past the element, assert `boundingBox().y` matches the pinned position.

6. **`v-if`-gated panels not in DOM for the test**: a 320px row-overflow check missed advanced rows behind `v-if="open"`. Open the disclosure before collecting elements.

7. **Loop tests that use `.first()`**: only checks one element. For "every X must satisfy Y" assertions, use `evaluateAll` for a single round-trip across all matches.

8. **Test asserts implementation-detail leak instead of behavior**: e.g., asserting `aria-valuenow === '999'` (an unclamped ARIA bug) instead of `toHaveValue('999')` (the user-facing displayed value).

9. **Magic-number tolerances**: ±24px when the expected offset is 10–12px. Derive from `getComputedStyle()` of the element's `top`/`left` and use ±2.

10. **Missing locale coverage**: if a PR adds locale-specific UI (mobile short titles, translated labels with wrap-sensitive widths), VRT must cover all locales, not just EN. The 320px-tight media query was added BECAUSE of long PL/DE labels — those are the worst case.

11. **Interaction tests for live model write**: prove the model received the keystroke (e.g., `aria-valuenow` reflects it before blur, OR the input's displayed value is the typed string), then prove blur clamps to bounds.

12. **`prepareForScreenshot`-style helpers misused for non-screenshot tests**: they do font/image/scroll work irrelevant to interaction tests. Use a lighter `waitForSelector`.

13. **Assertion already true before the action**: `getByText('Saved')` matches a case-insensitive substring by default, so a helper text containing "saved" passes the test even when saving is broken, and `.first()` hides the extra match that strict mode would report. Scope the locator to the element the action creates (e.g. `page.getByRole('status').filter({ hasText: 'Saved' })`), or assert the saved value after a reload. Break the feature once on purpose and confirm that the test fails.
