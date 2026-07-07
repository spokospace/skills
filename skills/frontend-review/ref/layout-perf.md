# layout-perf — CSS, CLS, hydration, responsive

1. **`client:only` (Astro) / `'use client'` (Next) islands without layout reservation**: the hydration slot is empty in SSR, causing massive CLS when the component mounts. Reserve via `min-height` on the wrapper.

2. **Reservation collapsing on hydrate** (`:not(:has(.root))` guard or similar): defeats the point — content below shifts up when the hydrated component undershoots the reservation. Keep reservation always applied; tune the value to the upper bound of measured heights.

3. **Sticky / absolute positioning that screenshot.css overrides**: the standard `screenshot.css` fixture forces `* { position: static !important }` to work around Chromium fullPage sticky-duplication. That means the fullPage screenshot doesn't validate the sticky/absolute behavior. Add focused viewport assertions (without `stylePath`) that check `boundingBox().y` matches the expected pinned position.

4. **Conditional CSS branches not exercised by tests**: `@media (max-width: 360px)` reserved for narrow phones won't be covered by a 393px viewport VRT. Add a 320px assertion (overflow check is enough).

5. **CSS-only viewport gating with shared state**: `<div class="md:hidden">` + `<div class="hidden md:block">` means both trees hydrate on every viewport (mobile users pay for the desktop tree, vice versa). Architectural — defer unless mentioned, but flag as a known cost.

6. **Hardcoded pixel measurements that exist in CSS vars**: tests asserting `boundingBox.y === 56` should read `getComputedStyle(el).top` (the resolved `--navbar-height`) instead. CSS-derived expectations track refactors.

7. **Magic-number scroll targets**: `scrollTo(0, 800)` is brittle. Use viewport-relative (`window.innerHeight`) or compute from `nextElementSibling.offsetTop`.

8. **`min-height` clamping content shorter than expected**: if hydrated content is taller than reservation, the slot grows — that's downshift CLS. Tune reservation to upper bound, not lower.

9. **Dark-mode token coverage**: tokens defined for light theme but not overridden in `@media (prefers-color-scheme: dark)` — flag if a `--mtc-*`-style token system exists with partial coverage.

10. **Half-pixel gap at responsive breakpoints**: `(max-width: 1023px)` and `(min-width: 1024px)` both evaluate FALSE at 1023.5 CSS px (browser zoom, fractional viewports, devicePixelRatio quirks). Result: drawer JS/CSS gated off, desktop nav also hidden — site looks broken between zoom levels. Use `(max-width: ${BP - 0.02}px)` (e.g., `1023.98px`) so the boundary closes. Same trap exists in Tailwind/Uno utility breakpoints if you redefine them outside the framework config.

11. **`loading="lazy"` on images inside an initially-hidden drawer/sheet**: spec is ambiguous about whether `visibility: hidden` on the wrapper defers lazy-loaded image fetches. Chrome may still eagerly fetch (especially on first paint), wasting bytes for thumbnails the user may never reveal. Add `fetchpriority="low"` to the `<img>` so it stays off LCP's path even if the browser does fetch eagerly:
    ```html
    <img src="..." loading="lazy" decoding="async" fetchpriority="low" ... />
    ```
    Particularly relevant for product thumbs in mobile drawers, megamenu previews, off-canvas panels.
