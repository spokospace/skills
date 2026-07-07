# frontend-livewire — Blade, Livewire 4, Alpine, Tailwind, a11y, JS globals

Domain: Blade templating, Livewire 4, Alpine, Tailwind, a11y, JS globals.

Checklist:

- **Nullsafe `?->` on Eloquent in Blade** (High): `$translation->seo_title` fatals if relation is null. Use `$translation?->seo_title` or `data_get($model, 'translation.seo_title')`.
- **Inline `onerror=` breaks under strict CSP** (Medium): `<img onerror="...">` blocked under `script-src 'self'`. Use Alpine `x-on:error` or CSS-only fallback.
- **Toggle buttons missing `aria-pressed`/`aria-label`** (Low): visual state without screen-reader equivalent. `aria-pressed="true|false"` on each toggle.
- **`role="radiogroup"`/`role="radio"` without keyboard pattern** (Medium): per ARIA APG, `role="radio"` REQUIRES roving tabindex (only the selected radio has `tabindex="0"`, others have `tabindex="-1"`) AND arrow-key navigation (Left/Right or Up/Down moves focus + selection). Just slapping `role="radio"` on `<button>` elements without the keyboard handlers is an accessibility mismatch — screen readers announce it as a radio group, but keyboard users can't navigate it correctly. **Required pattern**: either (a) implement the full radio pattern with Alpine `x-on:keydown` for arrow keys + tabindex management, OR (b) use the simpler "toggle button group" pattern: `role="group"` on the wrapper + `aria-pressed="true|false"` on each `<button>` — no keyboard requirement beyond standard Tab navigation. **When to pick which**: radio for mutually-exclusive form-like options where one value is "the answer"; toggle button group for view-toggles / segmented controls where the user picks a display preference. **Real example (garazyn PR #85)**: switched view-switcher from working `aria-pressed` group to `role="radiogroup"` based on agent suggestion, but didn't add keyboard nav — Copilot flagged the APG mismatch. Reverted to `role="group"` + `aria-pressed`.
- **Empty `catch{}` swallow** (Low): silently hides binding/state errors. Add `console.debug` or rethrow in non-prod.
- **`parse_url` returning false** (Medium): `parse_url('not a url')` returns `false`; `$parts['path']` then warns. Normalize: `$parts = parse_url($url) ?: [];`.
- **`PHP_URL_HOST` drops port** (Medium): with `FRONTEND_URL=http://localhost:4321` in dev, parsed host is just `localhost`. Build `host[:port]` manually.
- **Livewire DOM scoping via `document.querySelector`** (High): in Builder/repeater blocks, `document.querySelector('[id$=foo]')` matches first across all blocks. Scope to component subtree using `wire:id` or block UUID.
- **`crypto.randomUUID()` in non-secure context** (Medium): Web Crypto API only available in HTTPS or `localhost`. Module-load fatals on `http://192.168.x.x`. Add `if (!crypto.randomUUID)` fallback.
- **Livewire 4 attribute usage** (Medium): use `#[Url]`, `#[Computed]`, `dispatch('event', ...)` (NOT 3.x `emit()`/`broadcastTo()`). `wire:model.live.debounce.500ms` for live with debounce.
- **Alpine availability when introducing `x-data`/`x-show`/`@click`** (High): if the diff adds Alpine directives to a Blade view, verify Alpine is actually loaded in the layout. Cases: (a) Livewire 3+ — Alpine + the `@alpinejs/focus` plugin (powering `x-trap`) are BUNDLED with `@livewireScripts`, no separate `npm install alpinejs` is needed (verify by `grep -l 'alpinejs/focus' vendor/livewire/livewire/dist/*.esm.js` — both `livewire.esm.js` and `livewire.csp.esm.js` should match); (b) Livewire 2.x and earlier — Alpine NOT bundled, must be imported in `resources/js/app.js` (`import Alpine from 'alpinejs'; window.Alpine = Alpine; Alpine.start();`); (c) Non-Livewire pages (admin/landing/static) — Alpine NOT auto-loaded, must be explicitly imported via Vite. Symptom when missing: `x-show` doesn't toggle (element renders permanently visible), `@click` doesn't fire, `x-cloak` doesn't hide. **How to check**: `grep -rn "@livewireScripts" resources/views/layouts/` to find layout, then `grep -rn "alpinejs\|window.Alpine\|Alpine.start" resources/js/`. If using Livewire 3+ AND `@livewireScripts` present in the layout that renders the view → Alpine works. Otherwise add explicit import. Also verify `[x-cloak] { display: none !important; }` CSS is present (Livewire 3+ includes it via `@livewireStyles` automatically).
- **Static-analysis-friendly Alpine setup — emit defensive CSS + a Vite-bundle comment** (Low): even when Alpine + `@alpinejs/focus` come for free via Livewire 4's `@livewireScripts`, an automated reviewer (Copilot, CodeRabbit) doing static grep on the repo sees no `alpinejs` in `package.json`, no `import Alpine` in `resources/js/app.js`, and no `[x-cloak] { display: none !important; }` in `resources/css/app.css` — and flags "Alpine missing" / "x-cloak flash" warnings even though runtime works. These take ~1 review round to clear up by curling the page + grep'ing vendor. **Required pattern**: silence the reviewer pre-emptively by making the runtime contract explicit in source:
  1. **Defensive `[x-cloak]` in `resources/css/app.css`** — duplicates what `@livewireStyles` emits, but loads earlier (CSS before scripts), works on pages that may not @livewireStyles in the future, and matches Alpine's official setup docs. Zero runtime cost.
  2. **Inline Blade comment near the first `x-` directive** documenting the Alpine source — e.g. `{{-- Alpine + @alpinejs/focus (x-trap) bundled in Livewire 4's @livewireScripts; no npm dep needed --}}`. Future reviewers don't have to verify.
  **When NOT to do this**: if the project uses Livewire ≤2 or no Livewire — Alpine genuinely IS missing and needs `npm install alpinejs` + import. **Real example (garazyn PR #94)**: Copilot flagged both concerns as inline comments. Runtime verified (curl shows `[x-cloak] {display: none !important;}` in `@livewireStyles` block; `grep alpinejs/focus vendor/livewire/livewire/dist/livewire.esm.js` matches). Defensively added the CSS rule + a 3-line comment, total +4 lines. Future reviewer reads the comment and moves on.
- **Alpine `x-on:` / `@` handler must INVOKE the method, not just reference it** (High): Alpine evaluates handler expression values as JavaScript statements. `x-on:click="toggle"` (or `@click="toggle"`) evaluates to a function reference and silently discards it — no error, no warning, the handler does nothing. **Required**: always use parentheses: `x-on:click="toggle()"`, `@click="open = !open"`, `x-on:keydown.enter="submit()"`. This applies to every Alpine event modifier: `@click`, `@keydown`, `@input`, `@change`, `@focus`, `@blur`, etc. **How to check**: grep diff for `(x-on:|@)\w+(\.\w+)*="\w+"` (bare identifier as handler value, no `=`, no `(`, no `!`). Every match is a candidate. Exception: pure-expression shorthands like `@click="open = false"` or `@click="open"` (when `open` IS the value to set — uncommon, almost always a bug). **Real example (garazyn PR #96)**: voice search button had `x-on:click="toggle"` — mic button was dead on click, `/simplify` did not flag because it tunes for structural patterns; Copilot caught it on first pass. Single-character fix to `"toggle()"`.
- **Tailwind v4 hygiene** (Low): no `@apply` in component CSS without `@reference`, arbitrary values like `text-[13px]` are fine, `gap-x-N`/`space-x-N` are different (gap = grid/flex gap, space-x = margin between siblings).
- **Inline `<style>` blocks in Blade components vs theme CSS** (Low-Medium): a Blade partial that injects `<style>...</style>` ships the same rules in every response (no HTTP caching, no Tailwind/PostCSS processing, no dark-mode token reuse), and side-effect rules like `.fi-global-search-ctn { position: relative }` silently mutate Filament-owned selectors. **Required pattern**: move styles to the panel theme CSS (`resources/css/filament/admin/theme.css` or equivalent) — same file already hosts non-utility custom rules (e.g. calendar overrides), is bundled by Vite, benefits from build caching and CSP. Keep inline styles only for truly one-off dynamic values driven by Blade variables (`style="width: {{ $progress }}%"`). **How to check**: grep diff for `^\s*<style>` inside files under `resources/views/`. If the styles are static class-based rules, propose extraction. Confirm the project has a theme.css before suggesting (check `vite.config.js` `input` array for `resources/css/filament/*/theme.css`). **Real example (garazyn PR #96)**: voice search button shipped 30 lines of inline `<style>` per response and leaked `position: relative` onto `.fi-global-search-ctn`. Copilot flagged round 1; moved to `theme.css` keeping the same selectors.
- **Asset preload correctness** (Medium): `<link rel="preload" type="image/webp">` must match the actual fetched MIME. If srcset provides AVIF for 2x, preload type mismatch makes browser re-fetch.
- **`::-webkit-scrollbar { width: 0 }` global** (Low): hides scrollbars page-wide on desktop. Scope to `.specific-container`.
- **Touch/click targets < 44×44px** (Low): mobile a11y. Buttons/links on mobile need ≥44px tap targets.
- **Livewire URL state reconciliation: links/forms emit subset of `#[Url]` props** (Medium): when a Livewire component owns multiple `#[Url]` props (e.g. `query`, `categoryId`, `subcategoryId`, `locationId`, `containerId`), any "clear filter" link, GET form action, or controller redirect that builds URL params must include ALL currently-active state — otherwise unrelated filters silently drop. Common symptoms: (a) a `<form method="GET" action="{{ route('product.search') }}">` with only `<input name="q">` and `<input name="category">` strips `location_id`/`container_id`/`subcategory` on submit; (b) a "remove category" link `route('product.search', ['q' => $query])` drops every other filter; (c) a controller `redirect()->route('product.search', ['category' => $cat])` after a `/locations` redirect loses `q`. **Required pattern**: build URL params from the full current filter set using `array_merge(request()->only([...]), $overrides)` or pass all active props as hidden inputs in forms. **Critical follow-up rule: adding a new `#[Url]` prop = audit ALL URL-building helpers in the component**. Search for `route('foo.bar', [...])` calls and verify the new prop is included. Helpers like `searchUrlExcept()`, `linkTo()`, `paginationParams()` enumerate props by hand — easy to miss when adding the 6th prop. **Real examples**: (1) garazyn PR #84 — 5× `#[Url]` in `ProductSearch.php`, but `search-form` only had `q`+`category` inputs; (2) garazyn PR #85 — added `$view` as 6th `#[Url]` prop without updating `searchUrlExcept()`. Filter-banner clear-links dropped `view`, silently resetting gallery/compact → medium. Same wzorzec, missed by the author because the new prop was added on a separate branch from the helper.
- **`wire:click` vs `wire:submit` event semantics + modifier syntax** (High): when writing global event delegation that targets Livewire attributes, several traps:
  1. **Event scope is different.** `wire:click` lives on individual interactive elements (`<button>`, `<a>`), fires on `click`, scope = that element only. `wire:submit` lives on `<form>` wrapper, fires on `submit`, scope = the entire form subtree. A combined `closest('[wire:click], [wire:submit]')` capture-phase click handler will trap EVERY click anywhere inside a `<form wire:submit>` — including focusing an input. **Required**: separate `click` listener for `wire:click`, separate `submit` listener for `wire:submit`.
  2. **`event.target` may be a Text node.** When the click lands on text inside `<button wire:click>Save</button>`, `event.target` is the Text node — `.closest()` is `undefined` → handler silently misses. **Required**: use `event.composedPath()` (filtered to `Element` instances) to walk ancestors. For older browsers without composedPath, fall back to a parentElement walk from a normalized starting node (text → parentElement).
  3. **Modifier attribute syntax — the biggest landmine.** Livewire directives commonly have modifiers: `wire:click.stop`, `wire:click.prefetch`, `wire:submit.prevent`, `wire:submit.debounce.500ms`, `wire:model.live`, `wire:loading.delay.long`, etc. `hasAttribute('wire:submit')` returns FALSE for an element with `wire:submit.prevent` because the full attribute name is `wire:submit.prevent`. **Required**: walk `getAttributeNames()` and match any name that EQUALS the base directive OR STARTS WITH `${directive}.`. Helper: `function hasWireDirective(el, base) { for (const n of el.getAttributeNames()) if (n === base || n.startsWith(base + '.')) return true; return false; }`.
  **Real examples (garazyn PR #86)**: round 1 — offline-guard combined both selectors, every input focus → "Brak sieci" toast. Fixed by splitting handlers. Round 2 — `hasAttribute('wire:submit')` missed `wire:submit.prevent`, `event.target` Text-node case missed text-content clicks, no `composedPath()` fallback. All three fixed together with `getAttributeNames()` walk + parentElement fallback chain.
- **Allowlist validation on free-form `#[Url]` string props** (Medium): a public Livewire component property like `#[Url] public string $availability = 'all';` accepts ANY value from the URL — `?availability=bogus`, `?availability=reserved`, `?availability=<script>`. If the value flows into a query (`where('shop_status', $this->availability)`) and a chip label (`AVAILABILITY_LABELS[$this->availability] ?? $this->availability`), an attacker / link-sharer can: (a) inflate `activeFilterCount` with a no-op filter, (b) render arbitrary text in the UI as a chip label, (c) hit the DB with attacker-chosen `WHERE` literals (parametrized → safe from SQLi, but still pollutes app behavior). **Required pattern**: define a class constant or enum of valid values, and validate in BOTH `mount()` (URL hydration path) AND `updated<PropName>()` (wire:model.live path):
  ```php
  private const AVAILABILITY_VALUES = ['all', 'available', 'sold'];

  public function mount() {
      if (!in_array($this->availability, self::AVAILABILITY_VALUES, true)) {
          $this->availability = 'all';
      }
  }
  public function updatedAvailability(): void {
      if (!in_array($this->availability, self::AVAILABILITY_VALUES, true)) {
          $this->availability = 'all';
      }
      $this->resetPage();
  }
  ```
  Better still — promote to a backed enum (`public ShopAvailability $availability = ShopAvailability::All`) so Livewire's enum hydration auto-rejects bad values via `from()`/`tryFrom()`. **Real example (garazyn PR #94)**: `availability` was a free-form string allowing `?availability=reserved` to silently pass to `where('shop_status', 'reserved')` and render a chip labeled "reserved". Copilot flagged round 1.
- **DoS cap on array `#[Url]` props — bound the `whereIn` blast radius** (Medium): URL-supplied array properties (`?categories[]=1&categories[]=2&...`) have NO upper bound by default. A hostile/curious user crafting `?categories[]=1&categories[]=2&...&categories[]=10000` injects a 10k-element array straight into the property, then into `Category::whereIn('id', $ids)`, then into `applyFilters()` for the products query. Real costs: (a) MySQL prepared statement param limit is ~65k — exceeding throws `mysqli::prepare()`; (b) Query planner cost grows non-linearly past ~1000 IN values; (c) Even before query, PHP serializes/de-serializes the giant array on every Livewire snapshot dehydration. Result: degraded perf, or in extreme cases a 500. **Required pattern**: define a class constant for the cap and `array_slice` early in normalization (before `array_unique`/`array_filter`):
  ```php
  private const MAX_ARRAY_PROP_SIZE = 100;

  private function normalizeIntIds(array $ids): array {
      $scalars = array_filter($ids, 'is_scalar');
      $capped = array_slice($scalars, 0, self::MAX_ARRAY_PROP_SIZE);
      return array_values(array_unique(array_filter(
          array_map('intval', $capped),
          fn (int $id) => $id > 0,
      )));
  }
  ```
  **Picking the cap**: pick a number that's at least 2-3× the realistic UX max (a power user multi-selecting filter chips) but well below `whereIn` pain threshold (~1k for most DBs). For filter chips on a public list page, 50-100 is comfortable. For admin power-tools, 500-1000. For tag/keyword search, depends on tag space size. **Generalize**: ANY public-facing `array $foo = []` `#[Url]` prop, or `array` fields in FormRequest validation, needs `array|max:N` validation or equivalent cap. **Real example (garazyn PR #94)**: `normalizeIntIds`/`normalizeStringIds` had no size cap. Copilot flagged inline; capped at 100 via `MAX_ARRAY_PROP_SIZE` constant.
- **Primary modal "Apply" button when filters are `wire:model.live` — misleading deferred-commit UX** (Low-Medium): a bottom sheet / dialog with chip checkboxes `wire:model.live="categoryIds"` applies each toggle instantly via Livewire roundtrip. A `<button class="primary">Zastosuj</button>` (Apply / Apply Filters / Commit) at the bottom is visually a primary action button but doesn't *do* anything — filters are already applied. This breaks user expectation (mental model: "Apply" = deferred commit) AND wastes roundtrips (each chip toggle = 1 Livewire request mid-selection). **Two valid resolutions**, pick based on UX intent:
  1. **Keep live + rename button**: change copy to "Gotowe" / "Zamknij" / "Done" — clarifies it's just a close affordance. Filters stay instant for snappy feedback. Best when filter chips are cheap server-side (small whereIn, indexed columns) and the user benefits from seeing the count update as they toggle.
  2. **Switch to deferred apply**: change `wire:model.live` → `wire:model` (no `.live`) for the chip inputs + give the button a real `wire:click="applyFilters"` action that commits. One roundtrip total, regardless of how many chips toggled. Best when each filter change is expensive or the user is making large multi-selections.
  **How to check**: when reviewing a Blade diff that adds chip-like `wire:model.live` inside a modal/sheet, look for a primary footer button. If it has only `@click="modalOpen = false"` and no `wire:click`, it's the live+button misleading combo. **Add a comment** in the Blade view explaining the chosen pattern so future readers don't reintroduce the mismatch. **Real example (garazyn PR #94)**: bottom sheet had `wire:model.live` chips + "Zastosuj" primary button with only `@click="filterSheetOpen = false"`. Copilot flagged inline; renamed to "Gotowe" + blade comment explaining the live semantic.
- **`array_unique` on array `#[Url]` props** (Medium): when a Livewire component exposes `#[Url] public array $categoryIds = []`, a URL like `?categories[]=5&categories[]=5&categories[]=5` hydrates `[5, 5, 5]`. Then: (a) `count($this->categoryIds) === 3` so the filter counter shows "3"; (b) `Category::whereIn('id', [5, 5, 5])` collapses to one chip in the active-filter bar. UI inconsistency: counter says "3 filters active" but only one chip renders. **Required pattern**: dedupe in `mount()` after hydration alongside other normalization (e.g. `array_filter` for garbage IDs):
  ```php
  $this->categoryIds = array_values(array_unique(array_filter(
      array_map('intval', $this->categoryIds),
      fn (int $id) => $id > 0,
  )));
  ```
  Same applies to `string[]` arrays (containerIds): `array_unique` works for both. **Real example (garazyn PR #94)**: `normalizeIntIds()` filtered ≤ 0 but kept duplicates — Copilot flagged round 1, fixed by adding `array_unique` to the chain.
- **`@js()` escape on `wire:click` arguments built from dynamic data** (Medium): `wire:click="removeFilter('{{ $filter['key'] }}', '{{ $filter['id'] }}')"` interpolates values into JS-like single-quoted strings. If any value ever contains a `'` (e.g. an admin-entered `container_id` like `BOX-A1's`), Livewire's directive parser breaks. Same risk for `<button onclick="...">` style inline JS. **Required pattern**: use the `@js()` Blade directive (or `\Illuminate\Support\Js::from($value)`) — outputs properly escaped JSON-encoded string literals safe for any JS context:
  ```blade
  wire:click="removeFilter({{ \Illuminate\Support\Js::from($filter['key']) }}, {{ \Illuminate\Support\Js::from($filter['id']) }})"
  ```
  Or with the shorter directive: `wire:click="removeFilter(@js($filter['key']), @js($filter['id']))"`. **How to check**: grep diff for `wire:click="..."` (or `x-on:click=`, `@click=`) containing `'{{ }}'` interpolation of model attributes — every one is a candidate. **Real example (garazyn PR #94)**: filter chip `wire:click="removeFilter('{{ $filter['key'] }}', '{{ $filter['id'] }}')"` worked for `category`/`location` (clean strings) but would break if a `container_id` carried `'`. Copilot flagged round 1.
- **Normalize-before-legacy-hydrate order in `mount()`** (Medium): when a Livewire component has BOTH new-shape array props (`#[Url] array $categoryIds`) AND a backwards-compat fallback for legacy single-id params (`?category=5` → `categoryIds=[5]`), the order of operations matters. Naive ordering: `hydrateLegacy()` first (skips if `$this->categoryIds` non-empty), then `normalize()` (filters garbage). Edge case that loses data: `?category=5&categories[]=abc` → `hydrateLegacy` sees `categoryIds=['abc']` (non-empty, skips legacy) → `normalize` drops `'abc'` → result `[]`. The legacy `5` is silently dropped. **Required pattern**: normalize FIRST so garbage values are cleared before the legacy-emptiness check runs, then hydrate legacy, then normalize ONCE MORE so any legacy garbage (`?category=abc` → cast to `0`) is also cleaned:
  ```php
  $this->normalizeArrayProps();         // ?categories[]=abc → []
  $this->hydrateLegacyParam(...);       // ?category=5 → [5]
  $this->normalizeArrayProps();         // legacy ?category=abc → [0] → []
  ```
  **Real example (garazyn PR #94)**: hydrate-then-normalize order caused `?category=5&categories[]=abc` to lose the legacy filter. Copilot flagged round 2; fixed with two-pass normalize.
- **Counter vs rendered-chips consistency on non-existent IDs** (Medium): `activeFilterCount = count($this->categoryIds) + ...` reports the raw URL-supplied count, but `activeFilters()` only renders chips for IDs that resolve to a row. `?categories[]=999999` (valid format, no matching row) → counter badge says "1 active filter" but the chip bar is empty — user sees "1" with no way to clear it. **Required pattern**: derive the count from the rendered list itself: `count($this->activeFilters)`. With `#[Computed]` on `activeFilters()` the DB query runs at most once per render regardless of how many times the count is referenced. **Real example (garazyn PR #94)**: same issue — counter mismatched chips for non-resolving IDs. Copilot flagged round 2; fixed by `count($this->activeFilters)`.
- **Computed property does DB lookups that `render()` already loaded** (Medium): a `#[Computed]` like `activeFilters()` running `Category::whereIn(...)` and `Location::whereIn(...)` on every render, while `render()` separately loads `Category::orderBy('name')->get()` + `Location::orderBy('id')->get()` for the bottom-sheet filter list — that's 4 queries (2 in render, 2 in computed) for the same data. **Required pattern**: cache the rendered collections on private properties during `render()`, then have the computed property prefer those over a fresh query:
  ```php
  private ?EloquentCollection $loadedCategories = null;

  public function render(...) {
      $this->loadedCategories = Category::orderBy('name')->get(['id', 'name']);
      // Bust the computed cache so it re-runs with the now-loaded collection.
      unset($this->activeFilters);
      return view(..., ['categories' => $this->loadedCategories]);
  }

  #[Computed]
  public function activeFilters(): array {
      $cats = $this->loadedCategories
          ?? Category::whereIn('id', $this->categoryIds)->get(['id', 'name']);
      foreach ($cats->whereIn('id', $this->categoryIds) as $category) { ... }
  }
  ```
  Don't forget `unset($this->activeFilters)` after populating the cache — Livewire memoizes `#[Computed]` properties, so a pre-render access (e.g. from a test) freezes them with the fallback-query result. **Real example (garazyn PR #94)**: `activeFilters()` ran 4 separate `whereIn` queries on every render despite `render()` having already loaded categories+locations. Copilot flagged round 2; fixed by caching loaded collections on private props.
- **`request()->query($param)` returns array, not scalar, for bracketed URL params** (Medium): a legacy-param compat helper like `hydrateLegacyParam($request, 'category', 'categoryIds', fn ($v) => (int) $v)` looks innocent — but `?category[]=5` makes `$request->query('category')` return `['5']` (PHP automatically parses bracketed query params as arrays). Casting an array yields broken results: `(int)['5']` is `1` (PHP array-to-int cast = `0` if empty, `1` if non-empty), `(string)[]` is `'Array'` (with a deprecation notice). Either applies a wildly wrong filter or filters everything with no visible chip. **Required pattern**: guard `is_scalar($legacy)` before casting (or branch on `is_array($legacy)` and merge values into the array prop):
  ```php
  private function hydrateLegacyParam(Request $r, string $param, string $property, callable $cast): void {
      if (! empty($this->$property)) return;
      $legacy = $r->query($param);
      if (! is_scalar($legacy)) return;     // reject ?param[]=v, ?param[]=
      $this->$property = [$cast($legacy)];
  }
  ```
  Same risk anywhere user-supplied query params are cast directly: `(int) $request->query('id')`, `(string) $request->input('locale')`. The cast-to-string family is especially nasty since `'Array'` *looks* like a valid filter value. **Real example (garazyn PR #94)**: `hydrateLegacyParam('category', ...)` cast a malformed `?category[]=5` to `1`, applying `where('category_id', 1)` to the search. Copilot flagged round 3.
- **URL-supplied IDs must intersect with existing rows or chips/count drift from `whereIn` results** (Medium): when a Livewire component derives chip labels via `Model::whereIn($selectedIds)` (skipping rows that don't exist), but `applyFilters()` uses the RAW `$selectedIds` in `whereIn` on the products table — and `activeFilterCount = count($activeFilters)` — a URL like `?categories[]=999999` produces: 0 chips, 0 in counter, but `whereIn('category_id', [999999])` returns 0 products. UI says "no filters active" but the list is empty and the user has no chip to dismiss. They have to hit "Wyczyść" or edit the URL. **Required pattern**: intersect the URL-supplied IDs with existing rows during `mount()` so `categoryIds` is always a subset of valid IDs:
  ```php
  private function resolveExistingArrayProps(): void {
      if (! empty($this->categoryIds)) {
          $this->categoryIds = Category::whereIn('id', $this->categoryIds)
              ->pluck('id')->map(fn ($id) => (int) $id)->all();
      }
      // ... same for sub/loc/container, one whereIn per dimension
  }
  ```
  Trade-off: one DB query per active filter dimension during mount (acceptable — mount runs once per page load, not per wire:click roundtrip). **Must ALSO be called from every `updated*Ids()` hook**, NOT just mount. A common trap is to assume "chip toggles come from the server-rendered list, so values are trusted" — but a forged Livewire payload (DevTools, proxy, stale tab + DB row deletion) can `set('categoryIds', [999999])` directly, bypassing the chip UI. Without re-intersecting in the updated hook, `applyFilters()->whereIn` returns 0 results while `activeFilters()` silently drops the phantom ID → user sees empty list, no chip, no way to clear via UI. The fix is mechanical: each `updated*Ids` hook calls `resolveExistingArrayProps()` (or per-dimension variant) after `normalize*Ids()`. Early-return guards on empty dimensions keep the overhead at 1-N tiny PK queries per chip toggle. **How to check**: grep `updated*Ids` methods — if any only normalize without DB-intersect, ANY trust-the-server-rendered-list comment is a red flag (Copilot will catch it). **Generalize**: any Livewire `#[Url]` array prop with a corresponding `mount()` validation step needs the same validation in every `updated*` hook for the same prop. **Real example (garazyn PR #94)**: round 3 fixed mount-time intersect (`applyFilters` used raw IDs while `activeFilters` skipped non-existent). Subsequent updated*Ids hooks (rounds 4 onward) only normalized type, leaving forged-update inconsistency until Copilot flagged it at the very end (commit `a0c5a52`). Fix: 4×1-line addition + docblock migration.
- **Multi-prop `#[Url]` Livewire component → forms must preserve EVERY prop, not just the obvious filters** (Medium): a GET form that submits to the same route hosting a Livewire component (e.g. `<form action="{{ route('product.search') }}" method="GET">`) preserves filter state via hidden inputs. When the component has many `#[Url]` props beyond the visible filters (`view`, `sort`, `lang`, etc.), each one needs its own hidden input. Submitting the form re-creates the URL from the form fields only — anything not represented gets reset to the prop's default. Common symptom: search box submit on `/products?view=gallery&q=foo` lands on `/products?q=foo` (view silently reset to `medium`). **Required pattern**: pass EVERY `#[Url]` prop to the search-form partial and render a hidden input for each, gated to non-default values to keep the URL clean:
  ```blade
  @include('components.search-form', [..., 'view' => $view->value])

  {{-- in search-form.blade.php --}}
  @if (! empty($view) && $view !== 'medium')
      <input type="hidden" name="view" value="{{ $view }}">
  @endif
  ```
  Related rule from earlier in this checklist (Livewire URL state reconciliation): adding a new `#[Url]` prop = audit ALL URL-building helpers AND form-include sites in the component. **Real example (garazyn PR #94)**: `search-form` hidden inputs covered `categories[]/subcategories[]/locations[]/containers[]/availability` but missed `view`. Hitting Enter in the search box reset Gallery → Medium. Copilot flagged round 3.
- **`intval()` / `strval()` on array elements — array-cast quirk propagates beyond legacy helpers** (Medium): when normalizing an array `#[Url]` prop, `array_map('intval', $ids)` looks innocent until a hostile URL injects nested arrays: `?categories[0][]=5` parses as `[[5]]`, and `intval(['5']) === 1` (the PHP array-to-int cast quirk: `0` for empty array, `1` for non-empty). This bypasses the `> 0` filter and applies a wildly wrong `where('category_id', 1)`. Same family of bug as the `hydrateLegacyParam` `is_scalar` guard — but at a DIFFERENT layer. When fixing array-cast issues, audit EVERY casting call site, not just the one Copilot flagged. **Required pattern**: filter non-scalars BEFORE the cast, inside every normalizer:
  ```php
  private function normalizeIntIds(array $ids): array {
      $scalars = array_filter($ids, 'is_scalar');    // nested arrays out
      return array_values(array_unique(array_filter(
          array_map('intval', $scalars),
          fn (int $id) => $id > 0,
      )));
  }
  ```
  Same for `strval()` on string array props — `strval([])` is `'Array'` (with a deprecation notice) which looks suspiciously like a valid container_id. **Generalize**: any `array_map('intval'|'strval'|'floatval', $userInputArray)` needs an `is_scalar` filter upstream. **Real example (garazyn PR #94)**: round 3 added `is_scalar` to `hydrateLegacyParam` (the legacy single-id helper) but missed `normalizeIntIds` (used for the new array prop). Copilot flagged round 4. Symptom: `?categories[0][]=5` → `categoryIds=[1]` → silent wrong-category filter, no chip to undo.
- **Destructive-action `<button>` needs `aria-label` describing the action, not just the target** (Low, a11y): a chip-style button `<button>{{ $filterLabel }} <svg X-icon></svg></button>` looks obvious — text + X icon = "remove this filter". To a screen reader, only `Sprzedane` is announced; the X SVG is invisible and the click intent is opaque. **Required pattern**: add `aria-label` that includes the verb, mark decorative SVG `aria-hidden="true"`:
  ```blade
  <button type="button"
          aria-label="Usuń filtr: {{ $filter['label'] }}"
          wire:click="removeFilter(...)">
      <span>{{ $filter['label'] }}</span>
      <svg aria-hidden="true" ...><path .../></svg>
  </button>
  ```
  Wrap the visible text in `<span>` so the surrounding `aria-label` overrides the auto-derived accessible name from the inner text (avoids the screen reader announcing "Sprzedane usuń filtr: Sprzedane" — duplication). Generalize to ANY button whose visible content is data (filter label, item name, file name) and whose action is encoded in an icon/affordance: close-X, delete-trash, edit-pencil, copy-link — every one needs an explicit `aria-label` with the verb. **Real example (garazyn PR #94)**: active filter chips with X icon — Copilot flagged round 4. Same family applies to admin tables with row actions (`<button><x-trash-icon/></button>`), language switchers (`<a>EN</a>`), tag closers (`<button>tag-name ×</button>`).
- **Livewire `render()` unconditionally loads option lists for UI gated behind a click** (Medium): when a Livewire component renders a bottom sheet / modal / dropdown populated from `Model::orderBy(...)->get()` in `render()`, those queries run on EVERY Livewire roundtrip — including users who never open the gated UI. Common scenarios: filter bottom sheet's `Category::all` + `Location::all`, language switcher's `Language::all`, admin dropdown's `User::all`. Cost compounds: 1 query × N filter-toggle/keystroke roundtrips during a search session. **Required pattern**: gate the load on a `public bool $featureTouched = false` flag + `wire:click` action that flips it:
  ```php
  public bool $filterSheetTouched = false;

  public function openFilterSheet(): void {
      $this->filterSheetTouched = true;
  }

  public function render(...) {
      if ($this->filterSheetTouched) {
          $this->loadedCategories = Category::orderBy('name')->get(['id', 'name']);
      }
      return view(..., ['categories' => $this->loadedCategories ?? new EloquentCollection]);
  }
  ```
  Trigger button gets BOTH `@click="alpineState = true"` (instant visual) AND `wire:click="openFilterSheet"` (Livewire roundtrip to load). Brief ~100ms flicker on first open where the modal renders empty option groups — acceptable trade-off versus the per-roundtrip cost. `$featureTouched` persists in Livewire snapshot, so subsequent opens are instant. **When NOT to do this**: if the option list is needed regardless (e.g. inline-rendered chips above the trigger). **Don't aggregate-dismiss**: if `/simplify` Efficiency agent flags this pattern AND Copilot flags it AND you think it's premature optimization — listen. Two independent reviewers converging is a strong signal. **Real example (garazyn PR #94)**: `Category::orderBy('name')->get()` + `Location::orderBy('id')->get()` in render — flagged by `/simplify` round 0 AND Copilot rounds 1 & 5. Author dismissed as premature optimization rounds 0-4; finally fixed with `$filterSheetTouched` in round 5.
- **Modal/dialog accessibility — focus trap, scroll lock, initial focus, return focus** (Medium): Alpine-driven modals/sheets with `<div x-show="open" role="dialog" aria-modal="true">` look correct ARIA-wise but commonly miss four mechanical a11y requirements documented by the WAI-ARIA Authoring Practices Guide (APG) modal pattern:
  1. **Focus trap** — pressing Tab from the last focusable element inside the modal should return to the first focusable inside, not leak to the page below.
  2. **Inert background** — content behind the modal should be inert: not focusable, not click-through. Without this, `Tab` cycles can land on background buttons, screen readers can read background content.
  3. **Scroll lock** — body shouldn't scroll while modal is open. Without it, the user (or scroll wheel) can scroll the page under a "fixed" overlay.
  4. **Initial + return focus** — focus should move to the first interactive element (close button or first input) when the modal opens, and BACK to the trigger when it closes.

  **Required pattern (Alpine Focus plugin, bundled in Livewire 4+)**:
  ```blade
  <div x-show="open"
       x-trap.inert.noscroll="open"
       role="dialog"
       aria-modal="true"
       aria-label="Filtry">
  ```
  `x-trap.inert.noscroll="open"` is one directive that does all four: traps focus, marks outside inert (`.inert`), locks body scroll (`.noscroll`), and Alpine's focus plugin handles initial/return focus automatically. **How to check**: when a diff adds `role="dialog"`/`aria-modal="true"` to an Alpine element, verify `x-trap` is present. Just adding ARIA attrs without the mechanics is a WCAG mismatch. **For Livewire ≤2 / non-Livewire pages**: `@alpinejs/focus` plugin must be explicitly imported (`Alpine.plugin(focus)`); in Livewire 4 it's bundled. **Real example (garazyn PR #94)**: bottom sheet had `role="dialog"`/`aria-modal`/`aria-label` set correctly, plus `@keydown.escape.window="open=false"` — but no `x-trap`, so Tab leaked behind the sheet and body scrolled under it. Copilot flagged round 5.
- **Test matrix completeness when a pattern has N parallel instances** (Medium): when a component, controller, or query supports N parallel "dimensions" of the same pattern (e.g. 4 filter arrays — `categoryIds` / `subcategoryIds` / `locationIds` / `containerIds`; 5 sortable columns; 3 search-token kinds), each edge-case test SHOULD cover every dimension OR there should be a parametrized test that iterates over all. The trap: when scaffolding tests during initial development, the author covers 1-2 dimensions thinking "the rest works the same" — then refactors land that drop a dimension from one of the shared code paths and no test catches it. Examples of code paths that need per-dimension coverage:
  - `mount()` "is any filter active?" guards (each branch in the `||` chain)
  - URL legacy-param compat helpers (one helper call per dimension)
  - `applyFilters` `when()` chains (one `when` per dimension)
  - Sanitization in `updated*()` hooks (one hook per dimension)
  - Active-filter chip producers (one branch per dimension)

  **Required pattern (table-driven test)**:
  ```php
  $cases = [
      ['categoryIds' => [$category->id]],
      ['subcategoryIds' => [$subcategory->id]],
      ['locationIds' => [$location->id]],
      ['containerIds' => [$container->container_id]],
      ['availability' => 'available'],
  ];
  foreach ($cases as $extra) {
      Livewire::test(ProductSearch::class, array_merge(
          ['query' => (string) $product->id],
          $extra,
      ))->assertNoRedirect();
  }
  ```
  Or as a PHPUnit `#[DataProvider]` for nicer failure output. Either way, the test loop forces you to think "did I list all N?" — and any future-added dimension will be missing from this list, making the gap visible. **How to check**: when reviewing a test that exercises ONE branch of an N-branch chain (`if A || B || C || D`), grep for the other branches in the same file — if they only appear in production code and not in tests, you have a coverage hole. **When N parallel factories exist or are missing**: if production code uses `Model::factory()` for some dimensions, every parallel dimension needs its factory too (`database/factories/<Model>Factory.php` must exist). Missing factory = `Class "Database\Factories\<X>Factory" not found` at test runtime. **Real example (garazyn PR #94)**: had `categoryIds`/`subcategoryIds`/`locationIds`/`containerIds`/`availability` = 5 dimensions, but `legacy_single_id_url_params_hydrate_array_props` test covered 2/5 and `mount_does_not_redirect_when_any_filter_is_active` covered 3/5. Copilot flagged inline on commit `df57aab`. Fixed via parametrized loop. Also revealed missing `SubcategoryFactory` (other 8 factories existed) — created it.
- **Two earlier fixes can make each other redundant — periodically re-audit the simplest shape** (Medium): each successive Copilot/CodeRabbit round patches the most-immediate issue, but rarely steps back to ask "is the earlier fix still needed?". A pattern that emerges across long review chains: round N fixes problem A with mechanism X; rounds N+M-1 fix problem B with mechanism Y; mechanism Y *also* covers problem A. The X+Y stack is then strictly worse than Y alone (more code, more state, sometimes introduces new bugs like UX regressions). Classic shape: lazy-loading guard for perf (cost-amortization gate) + later Cache::remember for the same query. The cache alone eliminates the per-roundtrip cost; the lazy gate is now pure dead weight (and causes empty-state UX on first interaction). **Required pattern**: after applying a new fix in round N, grep the file for any earlier guard/gate/flag/property/method and ask: *does the new mechanism subsume the old one?* If yes, remove the old. Often this looks like:
  - Lazy-load flag + Cache → drop the flag (cache handles the cost)
  - Debounce timeout + server-side rate limit → drop the timeout (rate limit catches abuse, timeout adds UI lag)
  - Manual array_unique + DB unique constraint → drop the array_unique (constraint catches it earlier and at a stronger guarantee)
  - Defensive null-check in caller + Computed property with `??` fallback → drop one
  **Counter-pattern**: defense-in-depth is sometimes intentional (you want BOTH layers to catch failure). The test: does removing layer X change any observable behavior under realistic conditions? If no, remove. **Real example (garazyn PR #94)**: round 5 added `$filterSheetTouched` flag + lazy-load guard to avoid per-roundtrip queries. Round 7 added `Cache::remember` for the same queries (5-min TTL). Round 8 Copilot flagged the UX consequence: sheet opens via Alpine while Livewire is mid-roundtrip → empty Kategoria/Lokalizacja sections → layout jump on first open. Resolution wasn't a third mechanism — it was *removing the lazy-load entirely* (1 property, 1 method, 1 test, 1 wire:click attribute deleted, ~37 insertions / 66 deletions). The cache alone handles perf; the lazy-gate was strictly inferior.
- **`Cache::remember` + `CACHE_STORE=array` in PHPUnit = stale fixtures across tests** (Medium): when production code uses `Cache::remember('key:v1', $ttl, fn () => Model::all())`, the cache key is static. In testing — Laravel's default `phpunit.xml` sets `CACHE_STORE=array`, which keeps the cache in-process across an entire PHPUnit run (per-process, not per-test). `RefreshDatabase` resets DB tables, but the array cache survives — so a test that ran first and populated the cache with one factory'd category will keep serving that stale collection to every subsequent test, even after `Category::factory()->create()` produces different data. Symptoms: tests pass in isolation but fail when run together; test order changes flip pass/fail; assertions on `count(...)` see counts from an earlier test's DB state. **Required pattern**: clear the cache in test `setUp()`:
  ```php
  use Illuminate\Support\Facades\Cache;

  protected function setUp(): void {
      parent::setUp();
      Cache::flush();
  }
  ```
  Add to every test class that touches a component using `Cache::remember`. Alternative: use `Cache::tags()->flush()` if you only want to bust specific keys — but `Cache::flush()` is simpler and safe in tests. **When NOT needed**: if production uses Redis/file cache AND test env explicitly switches it off (`CACHE_STORE=null`), the issue doesn't reproduce — but then you also lose the cache-warming behavior in tests, which can hide bugs. The `array` driver + manual flush is the cleanest combination. **Real example (garazyn PR #94)**: round 7 added `Cache::remember` for filter option lists. ProductSearchTest didn't flush — assertions started flaking once category factory output varied between tests. Copilot flagged round 8; fixed with `Cache::flush()` in `setUp()`.
- **Audit prior Copilot fixes when changing data flow** (Medium): a previous review round may have rewired a template/component to depend on a particular data shape (e.g. "derive `$firstCategory` from `$categories` collection passed to view instead of `Category::find()` in blade"). A later round optimizes that same data source in an unrelated way (e.g. "lazy-load `$categories` only when filter sheet is touched"). Combined, the two correct-in-isolation fixes silently break: the dependent template branch now reads an empty collection. Common symptoms: rare-path UI (no-results messages, empty states, error fallbacks) losing context because the data flow assumption from an earlier round was invalidated by a later round. **How to check before pushing a data-flow change**: `git log --oneline -20` for the file you're touching → if any prior commit mentions "Copilot" / "review" / "regression" / "lazy" / "moved into" — read those commit messages and the diff to understand WHAT data flow contract was established. Search for callers of the data: `grep -n '\\$categories\\|\\$loadedCategories\\|$this->loadedCategories' resources/views/livewire/`. Branches gated on `@elseif` / `@if` are extra-risky because they're rare-path → won't trip tests on the happy path. **Required pattern when you spot the conflict**: move the data-access responsibility into the component (`#[Computed]` property) so the template doesn't depend on `render()`'s view-data shape:
  ```php
  #[Computed]
  public function firstSelectedCategory(): ?Category {
      return empty($this->categoryIds) ? null : Category::find($this->categoryIds[0]);
  }
  ```
  Blade then uses `$this->firstSelectedCategory` — runs only when accessed (lazy), no dependency on the lazy-loaded option-list collections. **Real example (garazyn PR #94)**: round 1 fix moved `Category::find` from blade to `$categories->firstWhere()` (deriving from already-loaded collection). Round 5 fix made that collection lazy. Combined: no-results message lost its "w kategorii X" context. Copilot flagged inline via review comment r3218990371; fixed by promoting to `#[Computed]`.
- **Mount-time-only sanitization leaves `updated*()` hooks unguarded** (Medium): a Livewire component that sanitizes/validates array URL props in `mount()` is exposed if it doesn't also sanitize in the corresponding `updated{Property}()` hooks. mount() runs ONCE per page load; subsequent Livewire updates skip it. A forged Livewire payload (DevTools, intercepting proxy, browser extension) can `wire:model.live` set `categoryIds = [['nested']]` or other non-scalar mess directly. If `applyFilters()` then passes that to `whereIn($column, $value)`, you get SQL/binding errors or weird query behavior (depending on driver). **Required pattern**: re-normalize in every `updated*()` hook that touches a sanitized prop:
  ```php
  public function updatedCategoryIds(): void {
      $this->categoryIds = $this->normalizeIntIds($this->categoryIds);
      $this->resetPage();
  }
  ```
  Decide per-prop whether to also re-resolve existence (`resolveExistingArrayProps`): for values arriving from server-rendered chips/options, skip (trusted) — values are guaranteed-existing. For values that COULD originate elsewhere (URL hash sync, external dispatch), include the resolve too. **How to check**: when reviewing a diff, find every `mount()` that does sanitization/validation/normalization, then `grep "public function updated" same-file.php` — verify the corresponding update hook also sanitizes. **Real example (garazyn PR #94)**: `normalizeArrayProps` + `resolveExistingArrayProps` ran in `mount()` only. `updatedCategoryIds()` just called `resetPage()` — a forged update with nested array would pass straight to `whereIn`. Copilot flagged inline r3219268676.
- **Audit ALL CONSUMERS when fixing positional/order semantics — producer-only-fix trap** (Medium): when a "preserve user-supplied order" bug is fixed in ONE place (e.g. `resolveExistingArrayProps` switched from `pluck` to set-filter), the data's consumers don't automatically inherit that guarantee. Any other code path that iterates over the same data via the Eloquent collection (`whereIn(...)->get()` followed by `foreach`) re-introduces collection order (DB-natural or `orderBy('name')`). Common consumer sites: `activeFilters()` building chip arrays, blade `@foreach($collection)` loops over selected items, JSON API resources serializing arrays of records. **Required pattern**: iterate the user-supplied `*Ids` array (which is the source of truth for order), key the loaded collection by ID, look up per iteration:
  ```php
  $cats = Category::whereIn('id', $this->categoryIds)->get(['id', 'name'])->keyBy('id');
  foreach ($this->categoryIds as $id) {
      if ($category = $cats->get($id)) {
          $items[] = ['id' => $category->id, 'label' => $category->name];
      }
  }
  ```
  The `keyBy('id')` + iterate-the-source-array pattern works regardless of how the Eloquent query orders results. **How to check after fixing a producer**: grep for `foreach (.*::whereIn` and `foreach ($categories|$loadedCategories|...)` in the same file/feature — every match is a candidate consumer that may iterate in the wrong order. **Real example (garazyn PR #94)**: round 6 fixed `resolveExistingArrayProps` order via set-filter. `activeFilters()` still iterated the loaded/queried Eloquent collection — chip order disagreed with `categoryIds[0]` used by `firstSelectedCategory`. Copilot flagged inline r3222402918. Same fix shape (keyBy + iterate `*Ids`) applies to ALL consumers.
- **Order preservation when intersecting URL IDs with `whereIn(...)->pluck(...)`** (Medium): a `resolveExistingArrayProps()` that does `Category::whereIn('id', $this->categoryIds)->pluck('id')->all()` returns IDs in DB-natural order (typically insertion order on the PK), NOT in the user-supplied URL order. If downstream code uses positional access (`categoryIds[0]` for a "first selected" computed property, sortable chip lists with drag-and-drop, "most-recent selection" highlighting), the user's intent gets silently scrambled. **Required pattern**: build a set of existing IDs, then filter the ORIGINAL user-supplied array against it — preserves order, drops non-existent:
  ```php
  $existing = array_flip(Category::whereIn('id', $this->categoryIds)
      ->pluck('id')->map(fn ($id) => (int) $id)->all());
  $this->categoryIds = array_values(array_filter(
      $this->categoryIds,
      fn (int $id) => isset($existing[$id]),
  ));
  ```
  Alternative: `orderByRaw('FIELD(id, ?)', [implode(',', $ids)])` before pluck. The set-filter approach above is portable across DB drivers (FIELD is MySQL-specific). **When this matters**: anywhere a "selected items" array has implicit positional semantics — first selected, most recent, ordered chips. **Real example (garazyn PR #94)**: `resolveExistingArrayProps` plucked IDs, reordering them. `firstSelectedCategory` (computed) used `categoryIds[0]` → pointed at a different category than the one the user clicked first. Copilot flagged inline r3219268617.
- **Private properties are NOT dehydrated by Livewire — re-init every roundtrip** (Medium): a private cache property like `private ?Collection $loadedCategories = null` populated in `render()` survives ONLY within that single Livewire request. After the response, Livewire serializes ONLY public properties into the snapshot. Next request: PHP instantiates a fresh component, private is back to `null`, `render()` runs the full DB query again. Pattern bug: developer writes "lazy load" code gated on a public flag (`$filterSheetTouched`) thinking "once loaded, stays loaded" — but the actual behavior is "loaded fresh on every request after first touch". So pagination, typing, chip toggling each pay the full query. **Required pattern (choose one)**:
  - **Cache::remember** the underlying query for a TTL appropriate to the data's freshness (5 min for filter option lists, since admin adds are rare):
    ```php
    $this->loadedCategories = Cache::remember(
        'product-search:options:categories:v1',
        now()->addMinutes(5),
        fn () => Category::orderBy('name')->get(['id', 'name']),
    );
    ```
    Bump the `:v1` suffix when schema/order changes. Set up Cache::forget in the model's `saved`/`deleted` observers for instant invalidation if needed.
  - **Dehydrate the cache to a public property** — only viable for small payloads, because the dehydrated value goes into every Livewire request/response cycle (network bandwidth). For tiny option lists (<20 rows) it can be cheaper than re-querying.
  - **Switch to `#[Locked]`/`#[Reactive]`** with `#[Url]` props (data is in the URL, never re-fetched). Doesn't apply to dynamic option lists.

  **How to check**: when a Livewire component has `private` collections being populated in `render()`, ask "what's the per-request cost?" — if it's a non-trivial query, the gating flag doesn't help. Either cache or accept the cost; don't pretend the lazy guard meant "load once". **Real example (garazyn PR #94)**: round 5 added `$filterSheetTouched` gate + private `$loadedCategories` thinking it would amortize the load. Copilot flagged r3219268704: after first touch, full option lists re-queried on every roundtrip. Fixed by wrapping in `Cache::remember(..., 5 min)`.
- **DB lookups inside Blade templates** (Low-Medium): `{{ Category::find($this->categoryIds[0])?->name }}` in a Blade view runs a query on every Livewire morph. **Required pattern**: do the lookup in the component (push as `render()` view data or as a `#[Computed]` property) OR derive from an already-loaded collection — `$categories` collection passed to view already contains the needed model: `$categories->firstWhere('id', $this->categoryIds[0])`. Zero extra queries. **Real example (garazyn PR #94)**: a no-results fallback partial had `@php($firstCategory = Category::find($this->categoryIds[0]))` — Copilot flagged round 1; switched to `$categories->firstWhere(...)`.
- **JS event listeners on Livewire-rendered DOM detach on morph** (High): Livewire morphs replace DOM nodes; any handler attached to a captured node reference dies after the first re-render. This shows up in TWO places: (a) inline `<script>` blocks inside Livewire-rendered Blade partials — the script tag itself doesn't re-execute on morph; (b) external Vite-bundled JS (`resources/js/*.js`) bound on `DOMContentLoaded` to elements like `document.getElementById('search-input').addEventListener(...)` — the JS module loads once, captures references, and never re-binds. Symptom: button/form works on first page load, silently dies after any Livewire interaction (pagination, wire:model update, etc.). **Required pattern**: (a) **event delegation** — `document.addEventListener('click', e => { if (!e.target.closest('#openScannerBtn')) return; ... })` — survives morph because `document` itself never gets replaced; (b) move handler to Alpine `x-data`/`x-init` so it re-runs on morph; (c) `wire:ignore` if the inner DOM is static; (d) re-bind via `Livewire.hook('morph.updated', ...)` / `document.addEventListener('livewire:init', ...)`. **How to check**: when diff adds Livewire to a previously-non-Livewire view, grep `resources/js/**/*.js` AND `resources/views/**/*.blade.php` for `addEventListener` / `getElementById` / `document.querySelector` targeting elements now inside the Livewire component subtree. Each captured reference is a candidate. **Real example (garazyn PR #84)**: (1) inline `<script>` in `search-form.blade.php` attaching menu/theme listeners — fixed by Alpine; (2) `qr-scanner-public.js` capturing `searchForm`/`openScannerBtn`/`searchInput` on DOMContentLoaded — fixed by switching to document-level delegation.
