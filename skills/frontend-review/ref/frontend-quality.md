# frontend-quality — Vue/React patterns, types, DRY, i18n, Astro SSG

1. **Helper recomputed per-attribute**: in Vue/React templates, a function called inline (e.g. `:x="geo(t, a).x"` repeated for every bound attribute) re-runs the whole function for each reference. Wrap in `computed` (Vue) / `useMemo` (React) so it runs once per dependency change. Particularly hot on live input where keystrokes trigger re-render.

2. **Generic constraints with index signatures**: `T extends Record<string, number>` requires `T` to declare a string index signature, which fixed-shape interfaces (`TireConfig { width: number; ... }`) don't. Use `K extends string, T extends Record<K, number>` (constraint over the specific selected key) so callers with concrete interfaces type-check cleanly.

3. **Duplicated interfaces/types/helpers across sibling components**: extract to a shared module (`./tireMath.ts`-style). Common offenders: prop config types, shared math, formatters, classNames.

4. **Comments narrating WHAT instead of WHY**: `// loops over rows` is noise. Keep WHY (hidden constraint, workaround, subtle invariant).

5. **Stringly-typed enums**: replace ad-hoc magic strings with `as const` unions or proper enums where the codebase has them.

6. **Unused imports / dead variables** after refactors (especially rename refactors — verify the old name isn't still referenced).

7. **`parseFloat` on user input is doubly wrong**:
   - Accepts `Infinity` and overflows like `1e999` — guard with `Number.isFinite(v)` not `!Number.isNaN(v)`.
   - Accepts numeric *prefixes* — `parseFloat("7abc")` returns `7`, `parseFloat("8,5foo")` returns `8.5`. For custom inputs that commit on blur, this silently writes partial-prefix values to shared state. Use `Number()` instead, which requires the whole string to be a valid numeric literal. Combine with trim + comma normalization + empty-string short-circuit:
     ```ts
     const cleaned = String(raw).replace(',', '.').trim()
     if (cleaned === '') return null
     const v = Number(cleaned)
     return Number.isFinite(v) ? v : null
     ```

8. **Out-of-range values written to shared state before validation**: common pattern for live preview is "write unclamped to model, clamp on blur". Verify (a) the unclamped value can't break downstream consumers (SVG attrs, math), (b) AT sees the validation state (`aria-invalid`).

9. **PR description vs. diff drift**: if the description says "X is unchanged" but the diff touches X, either revert the X change or update the description.

10. **Silent behavior changes in "unchanged" code paths**: e.g., a desktop comparison row gaining unit-toggle awareness when the desktop has no unit toggle — silent regression.

11. **Translation strings with embedded units/locale-formatting that has dynamic state** (e.g., "At 100 km/h" when a mm/in toggle exists): need imperial variants. Don't string-concat units around translated text.

12. **i18n race under Astro parallel static generation**: project-shaped i18n helpers commonly hold the current locale in a module-global (`currentLang`) that `changeLanguage(locale)` updates *after* `await initTranslations()`. If the page's `Layout.astro` calls `changeLanguage(locale)` *without* `await`, child components (Header, Footer, etc.) reading `t(...)` synchronously run BEFORE the microtask sets `currentLang` — so a PL page can render EN labels (or vice versa) and the bug only surfaces under parallel-page-render workers, not in dev. Two fixes:
    - **Root cause**: `await changeLanguage(locale)` in every Layout that calls it. Check ALL layouts (`Layout.astro` AND `ProductLayout.astro`-style siblings) and page-level frontmatters that call `t(...)` in `<Layout title={...}>` props before Layout's own frontmatter runs (which is too late).
    - **Defensive at the component**: derive locale-specific strings from the explicit `locale` prop instead of `t()` — e.g., `const label = isPl ? "Katalog" : "Catalog"` — for the few labels owned by a component, when you don't control all callers.
    Don't trust dev-server "it works" — only `pnpm build` + grep the dist for the wrong-locale string reveals the race.

13. **Hot-path bloat in Astro Header/Layout component frontmatter**: code in the frontmatter of a component that ships into every page (Header, Footer, base layout) runs ONCE PER PAGE during SSG. A `[...products].sort(...).filter(...).slice(...).map(...)` chain over 60 items × 140 pages = 140 redundant transformations per build. Move data shaping to module scope of an imported util (or a dedicated `getRecentXxx.ts`) and export a precomputed result or a small lookup function — Astro deduplicates the module across renders. Pattern:
    ```ts
    // util.ts (runs once at module load)
    const sorted = [...items].sort(...);
    const byLocale = { en: pick("en"), pl: pick("pl") };
    export function getRecentItems(locale: string) {
      return locale === "pl" ? byLocale.pl : byLocale.en;
    }
    ```
    ```astro
    // Header.astro (runs per page — cheap)
    const recent = getRecentItems(locale).map(i => ({ ...i, href: build(i.slug, locale) }));
    ```

14. **`await` on an already-resolved module export**: when a module exports a value via top-level await (`export const products = await getData(...)`), the value is a resolved array, not a Promise. Callers writing `const x = await products` are awaiting a non-thenable and forcing themselves to become top-level-async for no reason. The fix is to drop the `await`. Spot by checking the exporting module — if you see `await` next to `export const X = ...`, downstream `await X` is redundant.

15. **Astro raw `<script src="/src/foo.ts">` paths don't bundle in production**: Astro/Vite only processes scripts that are *imported* (via JS import) or written as an inline `<script>` block. A `<script src="/src/scripts/foo.ts">` tag points at a path that exists in dev but isn't emitted in `dist/_astro/`-style asset folders. The hamburger renders, the JS 404s, drawer dead in prod. Use:
    ```astro
    <script>
      import "../../scripts/foo";
    </script>
    ```
    Or import the URL via `?url`. Verify by `grep <script src=` on `dist/index.html` and confirming all sources are hashed asset URLs.

16. **Hand-rolled URL templates diverging from existing helpers**: if the catalog has `getShopProductUrl(slug, locale)` (locale prefix + trailing slash + edge cases handled), don't write `\`${langPrefix}${slug}\`` in a new spot — trailing-slash drift, locale-prefix drift, redirect chains. Grep `getXxxUrl|getProductUrl|getShopProductUrl` before constructing any product/category/page URL inline.
