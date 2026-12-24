---
name: filament-v5
description: "Filament v5 namespaces, widget registration, Livewire URL sync, and debugging patterns. TRIGGER — invoke BEFORE writing any code — whenever: a file in app/Filament/ is touched; code imports Filament\\ namespace; the user explicitly says 'Filament' or names a Filament-specific class (Panel, Resource, Schema, Infolist, FilamentAction). Do NOT trigger on generic Laravel forms/tables in projects without Filament. Filament v5 has breaking namespace changes vs v3/v4 — training-data assumptions are WRONG."
---

# Filament v5 Conventions

For **Filament v5**, which requires **Livewire 4**. Check the exact versions in `composer.lock`.

## Namespace Map

| What | Namespace |
|------|-----------|
| Form inputs (Select, TextInput, etc.) | `Filament\Forms\Components\*` |
| Layout (Section, Grid, Tabs, Fieldset) | `Filament\Schemas\Components\*` |
| Get utility (Schemas context) | `Filament\Schemas\Components\Utilities\Get` |
| Infolist entries | `Filament\Infolists\Components\*` |
| Actions (ALL — header, table, form, suffix/prefix) | `Filament\Actions\*` |
| BulkAction / BulkActionGroup / DeleteBulkAction | `Filament\Actions\BulkAction` / `BulkActionGroup` / `DeleteBulkAction` |
| suffixAction / prefixAction | `Filament\Actions\Action` |
| Navigation | `Filament\Navigation\*` |
| Clusters | `Filament\Clusters\Cluster` |
| Icons (type-safe enum) | `Filament\Support\Icons\Heroicon` |
| Operation (form conditions) | `Filament\Support\Enums\Operation` |

**❌ `Filament\Tables\Actions\*` does NOT exist in v5** — this entire sub-namespace was removed. Every class that was there is now under `Filament\Actions\*`.

**Before writing ANY Filament code**: grep existing codebase for similar patterns and copy the namespace imports.

## Reference Files

Detailed API docs are in external files — Read them when you need exact method signatures or parameter lists:

| Area | File |
|------|------|
| Schema layouts (Grid, Section, Tabs, Wizard, Flex) | `ref/schema-layouts.md` |
| Form fields (TextInput, Select, Repeater, Builder, etc.) | `ref/form-fields.md` |
| Infolist entries (TextEntry, ImageEntry, RepeatableEntry) | `ref/infolist.md` |
| Actions, BulkActions, Notifications, modals | `ref/actions.md` |
| Table columns and filters | `ref/table.md` |
| Navigation, NavigationGroup, Clusters | `ref/navigation.md` |
| Blade components, widget templates, widget registration | `ref/blade.md` |

---

## Livewire URL Sync Debugging

When URL query parameters don't affect component state (or vice versa):

1. Check if property has `#[Url]` attribute in vendor files
2. Filament's `$tableFilters` does NOT have `#[Url]` by default
3. Override property with `#[Url]` attribute:
   ```php
   use Livewire\Attributes\Url;

   #[Url]
   public ?array $tableFilters = null;
   ```

**Data flow:** `URL query string → Livewire #[Url] → Component property → Filament filter → Database query`

**DO NOT:** Change filter types hoping it fixes URL sync. Guess solutions without tracing the data flow.

---

## Schema Layout — Key Gotcha (Grid at 50% width)

Resource page forms default to `columns(2)`. A top-level `Grid::make(N)` or `Section` takes only **1 of those 2 columns** — renders at 50% width.

Fix: add `->columnSpanFull()` to every top-level layout component.

```php
Grid::make(3)
    ->columnSpanFull()
    ->schema([
        Section::make('Left')->columnSpan(2)->schema([...]),
        Group::make()->columnSpan(1)->schema([
            Section::make('Top-right')->schema([...]),
            Section::make('Bottom-right')->schema([...]),
        ]),
    ]),
```

House style: **integer `columnSpan(N)`**, never responsive-array form. See `ref/schema-layouts.md` for full layout docs.

---

## Debugging Filament 500 Errors

### What the debug context shows

Laravel/Telescope on a 500 shows: request headers, cookies, route context (controller, middleware, params), and database queries. This tells you **what page failed and what queries ran** — but NOT the error itself (see Telescope → Exceptions tab or `storage/logs/laravel.log`).

### Placeholder::content() closures fail silently as a 500

`Placeholder::make()->content(fn ($livewire) => view(...))` runs **during form hydration**, not on demand. Any exception in the view (or in methods it calls) kills the entire page with a 500, with no Filament error boundary.

Safe pattern — always guard before passing `$livewire` to a view:
```php
Placeholder::make('tokens')
    ->content(fn ($livewire) => $livewire->record
        ? view('filament.client-tokens', ['livewire' => $livewire])
        : '')
    ->columnSpanFull()
```

Inside the view, always use null-safe:
```php
// ❌ NPE if $adminUser is null
$tokens = $livewire->adminUser()->tokens()->get();

// ✓ safe
$tokens = $livewire->adminUser()?->tokens()->latest()->limit(50)->get() ?? collect();
```

### `hiddenOn('create')` does NOT prevent closure evaluation

Closures in `->content()`, `->options()`, `->visible()` may be evaluated during Livewire hydration even if the surrounding Tab/Section is hidden. Always guard against null record:
```php
->content(fn ($livewire) => $livewire->record
    ? view('filament.tokens', ['livewire' => $livewire])
    : '')
```

### Static option methods run on every render

`localeOptions()` (or any static method in `->schema([])`) runs on **every form render**, regardless of which tab is active. If `Locale::getAllOrdered()` throws, the whole EditRecord page 500s. Wrap in try-catch or cache externally if the data source can fail.

### Memoization sentinel pattern for EditRecord

When a method queries the DB and is called from both the form view AND Livewire actions, memoize with a `false` sentinel:

```php
private mixed $cachedAdminUser = false; // false = not queried yet; null = queried, not found

public function adminUser(): mixed
{
    if ($this->cachedAdminUser === false) {
        $this->cachedAdminUser = $this->record->users()
            ->whereHas('roles', fn ($q) => $q->where('name', 'Admin'))
            ->oldest('id')
            ->first();
    }

    return $this->cachedAdminUser;
}
```

`null !== false` so the check correctly distinguishes "not yet queried" from "queried but not found".

---

## Common Form Mistakes — AVOID THESE

1. **Wrong namespace for layout** — `Grid`, `Section`, `Tabs`, `Fieldset`, `Flex` → `Filament\Schemas\Components\*`, NOT `Filament\Forms\Components\*`. There is no `Split` in schemas: use `Flex`. `Split` exists only as a table column layout, `Filament\Tables\Columns\Layout\Split`.
2. **Wrong namespace for Actions** — `Filament\Forms\Components\Actions\Action` does NOT exist in v5. Use `Filament\Actions\Action` everywhere.
3. **`Filament\Tables\Actions\Action` does NOT exist** — use `Filament\Actions\Action` for ALL actions.
4. **`modifyStateUsing()` does NOT exist in v5** — use model mutators or `->afterStateUpdated()`.
5. **Selectable separators** — every option of a `Select`, `CheckboxList` or `Radio` can be selected and passes validation, also a visual-only one. Never use an empty key (`['' => '── Separator ──']`). Use `['__separator__' => '── Other ──']` + `->disableOptionWhen(fn ($value) => $value === '__separator__')`: it disables the option and makes validation reject it.
6. **Queries and `static $cache` in closures of repeater items** — `->options()`, `->getOptionLabelUsing()`, `->visible()` and similar closures run for every item, so a query inside is an N+1. All items share the closure, so a plain `static $cache = null` gives every item the result of the first one. Load the data once outside the closure, or key the cache by everything the result depends on:
    ```php
    protected static function valueOptions(?int $categoryId): array
    {
        static $cache = [];

        return $cache[$categoryId ?? 0] ??= Value::where('category_id', $categoryId)->pluck('name', 'id')->all();
    }
    ```
    A `static` lives as long as the PHP process. Under Octane or in a queue worker it outlives the request and goes stale.
7. **`$livewire->record` is null on create forms** — always use `$livewire->record?->` with null-safe operator.
8. **Repeater on a `BelongsToMany` relationship deletes shared records** — never bind `Repeater::make()->relationship()` to one. It loads without an error, but it saves to the related model, not to the pivot table:
    - removing an item deletes the related record itself, for every parent that uses it, and can leave their pivot rows behind;
    - editing an item changes the shared record for every parent;
    - adding an item creates a new related record, without its pivot values;
    - edited pivot values are not saved: silently, or with a `MassAssignmentException` when the app prevents silently discarded attributes.

    To only choose records, use `CheckboxList::make()->relationship()` or `Select::make()->multiple()->relationship()`. To edit pivot columns, bind the repeater to a `HasMany` of a pivot model whose table has its own `id`:
    ```php
    // On Order, next to products(): BelongsToMany
    public function orderProducts(): HasMany
    {
        return $this->hasMany(OrderProduct::class);
    }

    class OrderProduct extends Pivot
    {
        public $incrementing = true;
    }

    Repeater::make('orderProducts')
        ->relationship()
        ->schema([
            Select::make('product_id')->options(fn () => Product::pluck('name', 'id'))->required(),
            TextInput::make('quantity')->numeric()->required(),
        ])
    ```
    A repeater without `->relationship()`, where the page itself fills the items and syncs the pivot, is fine too.
9. **`->grid()` vs `->columns()` on Repeater/RepeatableEntry** — `->grid(2)` arranges **items** in 2 columns; `->columns(2)` arranges **fields inside** each item.
10. **Top-level Grid at 50% width** — always add `->columnSpanFull()` to top-level layout components in resource forms.
11. **`->tenantProfile()` requires `EditTenantProfile`, not `Page`** — `->tenantProfile(MyPage::class)` fails with `BadMethodCallException: getLabel does not exist` if `MyPage` extends `Filament\Pages\Page`. The tenant profile page MUST extend `Filament\Pages\Tenancy\EditTenantProfile` and implement `public static function getLabel(): string`. If you just want a link in the tenant menu, use `->tenantMenuItems([Action::make(...)->url(...)])` instead.
12. **Table action method names changed in v5** — `actions()` and `bulkActions()` still exist but are deprecated; use:
    - `->recordActions([...])` — per-row actions (replaces `->actions()`)
    - `->toolbarActions([...])` — toolbar actions, bulk actions included (replaces `->bulkActions()`)
    - `->groupedBulkActions([...])` — shortcut for `->toolbarActions([BulkActionGroup::make([...])])`. Both set the same list, so on one table the later call removes the actions of the earlier one: use only one of them.
13. **Action modal forms use `->schema()` not `->form()`** — `->form()` still works as an alias but `->schema()` is the v5-native API. Use `->schema([...])` in all new code.
14. **`Heroicon` enum for type-safe icons** — instead of string `'heroicon-o-home'`, use `Heroicon::OutlinedHome` from `Filament\Support\Icons\Heroicon`. Both work; enum gives IDE completion and refactor safety.
15. **`Operation` enum for conditional form logic** — instead of `$operation === 'create'`, use `Operation::Create` from `Filament\Support\Enums\Operation`:
    ```php
    use Filament\Support\Enums\Operation;
    TextInput::make('slug')->visibleOn(Operation::Create)
    ```
16. **Two fields with the same name in one schema** — e.g. a `TextInput` and a `Select` both `::make('value')` in a repeater. Even with different `->visible()` conditions they share one state, and the last one overwrites the first. Use unique names and map them in `mutateRelationshipDataBeforeFillUsing()` / `mutateRelationshipDataBeforeCreateUsing()`.

## Safety Rules

- NEVER change working Filament code without checking vendor parent class signature first.
- If CodeRabbit suggests Filament namespace changes, VERIFY with vendor files first.
- On Windows, `shell_exec` with `%` in args fails — use `Process::run()` with array args instead.
- When plucking IDs from BelongsToMany, use `->allRelatedIds()` instead of `->pluck('table_name.id')`. It reads the pivot table, so it does not depend on the related table's name (`CarModel` → `models`).
- Override `getEloquentQuery()` in Resource to eager-load relationships and prevent N+1 on List/Table pages:
  ```php
  public static function getEloquentQuery(): Builder
  {
      return parent::getEloquentQuery()->with(['category', 'tags']);
  }
  ```
- **Never run `filament:cache-components` in local dev** — new components won't be discovered until cache is cleared.
