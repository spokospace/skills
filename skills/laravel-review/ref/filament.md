# filament-v5 — Filament v5 forms, widgets, actions, schema

> The sibling `filament-v5` skill is the authoritative Filament v5 namespace/API reference — this checklist covers review-finding patterns only.

Domain: Filament v5 forms, widgets, actions, schema. Stack-version-specific.

Checklist (assume Filament v5; adjust if manifest says v3/v4):

- **Namespace consistency** (Medium): `use Filament\Notifications\Notification;` then `Notification::make()` — not FQCN `\Filament\Notifications\Notification::make()` mid-file. Pick one per class.
- **`->minLength(N)` over `->rules(['min:N'])`** (High): `min:30` validates numeric strings as numbers — `'123'` passes despite 3 chars. Use `->minLength()` on TextInput / `->minLength()` from form builder API.
- **Validation bypassed by auto-save** (High): if auto-save writes directly via Eloquent (e.g., `$record->update($data)`), Filament form validation never runs. Either call `->validate()` first or move validation to Eloquent observer / FormRequest.
- **Notification dedup ID** (Medium): debounced auto-save `Notification::make()->send()` per keystroke spams. Add `->id($field.'-'.$lang)` so subsequent sends replace existing.
- **Notification body uses raw field key** (Low): `"Field {$key} saved"` shows `seo_description` not `Description SEO`. Use `$component->getLabel()` or a key→label map.
- **Widget `getCount()` ↔ widget query mismatch** (Medium): badge says "12" but widget filters to `seo_score > 0` showing 4. Make `getCount()` mirror the widget query.
- **Trait reuse**: if `App\Filament\Concerns\ManagesTranslations` (or similar shared trait) exists, new resource Pages should use it instead of duplicating. Search for trait first; flag duplicated logic. (High)
- **`View::make('key')` without `->view('blade.path')`** (High): in v5, `View::make()` arg is the component key, not the Blade path. Must chain `->view('partials.foo')`.
- **Action `mountUsing()` callback receives action's form, not page Schema** (High): typing `function (Schemas $schema) { $schema->fill(...) }` won't work — receive the action's form/schema explicitly.
- **`Hidden::make()` for array state** (High): hidden inputs are string-backed → "Array to string conversion" on dehydrate. Use non-dehydrated state or `dehydrateStateUsing`.
- **`throw new Cancel`** requires `use Filament\Actions\Cancel;` import (or correct namespace per version).
- **`TextEntry::color()` closure receives `$state`** (Medium): closure signature is `(string $state)` not `($record)`. Typing `$record->sender_type` throws.
- **`Hidden::make()->dehydrated(false)`** for read-only computed fields. (Low)
- **Repeater bound to a `BelongsToMany`** (Critical): `Repeater::make('tags')->relationship()` saves to the related model, not to the pivot table. Removing an item deletes the shared record for every parent, and edited pivot values are not saved. **How to check**: for every `Repeater` with `->relationship()`, open the relation on the model; it must be a `HasMany` or `MorphMany`. **Fix**: a `HasMany` of a pivot model whose table has its own `id`, with `$incrementing = true`; or `CheckboxList` / `Select::make()->multiple()` when there are no pivot columns to edit.
- **Page URL or route checked in a widget's `canView()`** (High): the widget checks `canView()` again on every Livewire update, and that request goes to the Livewire endpoint, so every poll or action returns a 403. Keep only authorization in `canView()`; place a page-only widget with `$isDiscovered = false` and the page's `getHeaderWidgets()`.
- **Index page over-eager-loads heavy relations** (Medium): `with(['attachments', 'messages'])` in `getEloquentQuery()` loads them on the index where only a count is shown. Use `withCount()` on index, move heavy `with()` to view-page query.
