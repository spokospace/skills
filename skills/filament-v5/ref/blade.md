# Blade Components & Widget Templates

## Layout & Containers
| Component | Usage |
|-----------|-------|
| `x-filament-widgets::widget` | Widget root wrapper (required, handles grid column) |
| `x-filament::section` | Card container with heading, description, icon, collapsible, aside layout |
| `x-filament::card` | Simplified section wrapper |
| `x-filament::callout` | Alert/callout box with icon, heading, description |
| `x-filament::empty-state` | Empty state UI with icon, heading, description, footer |
| `x-filament::fieldset` | HTML fieldset with legend |
| `x-filament::tabs` | Tab navigation (contained/vertical modes) |

## Buttons & Actions
| Component | Usage |
|-----------|-------|
| `x-filament::button` | Standard button — `size`, `color`, `icon`, `outlined`, loading support |
| `x-filament::icon-button` | Icon-only button — `icon`, `color`, `tooltip`, `badge` |
| `x-filament::actions` | Action group container — `:actions="[$action1]"` |

## Data Display
| Component | Usage |
|-----------|-------|
| `x-filament::badge` | Status badge — `color`, `size`, delete support |
| `x-filament::icon` | SVG icon rendering |
| `x-filament::avatar` | Image avatar |
| `x-filament::breadcrumbs` | Breadcrumb navigation |
| `x-filament::loading-indicator` | Spinner |

## Overlays
| Component | Usage |
|-----------|-------|
| `x-filament::modal` | Modal/slide-over — header, content, footer, sticky modes |
| `x-filament::dropdown` | Dropdown menu — placement, sizing |

## Form Inputs (Blade)
| Component | Usage |
|-----------|-------|
| `x-filament::input` | Text input |
| `x-filament::input.wrapper` | Input wrapper with prefix/suffix |
| `x-filament::input.select` | Select dropdown |
| `x-filament::input.checkbox` | Checkbox |
| `x-filament::input.radio` | Radio button |

## Modern Widget Template Pattern
```blade
<x-filament-widgets::widget>
    <x-filament::section heading="Title" icon="heroicon-o-cog" description="Optional">
        <div class="flex flex-wrap gap-2 mb-4">
            <x-filament::badge color="success" size="sm">Active</x-filament::badge>
        </div>

        <div class="grid grid-cols-2 gap-2">
            <x-filament::button wire:click="action" size="sm" color="gray" icon="heroicon-o-trash">
                Action
            </x-filament::button>
        </div>
    </x-filament::section>
</x-filament-widgets::widget>
```

## Callout in Blade
```blade
<x-filament::callout color="warning" icon="heroicon-o-exclamation-triangle">
    <x-slot name="heading">Warning</x-slot>
    <x-slot name="description">Something needs attention.</x-slot>
</x-filament::callout>
```

## Source Locations
- Support components: `vendor/filament/support/resources/views/components/`
- Widget components: `vendor/filament/widgets/resources/views/`
- Schema components: `vendor/filament/schemas/resources/views/components/`

## Widget Registration

- On the dashboard: `->discoverWidgets()` or `->widgets([...])` in the panel provider.
- On one page only: return the class from `getHeaderWidgets()` / `getFooterWidgets()` of that page.

Livewire finds a widget by its class name, so `Livewire::component()` in `AppServiceProvider` is not needed. Some projects register their widgets there anyway: follow the project.

## Widget Column Layout on Pages

### Page Grid Columns
```php
public function getHeaderWidgetsColumns(): int | array
{
    return [
        'default' => 1,
        'sm' => 3,
    ];
}
```
- An integer value is normalized to `['lg' => $value]` with `['default' => 1]`
- `getColumns()` sets the widget grid only on the `Dashboard` page. On other pages use `getHeaderWidgetsColumns()` / `getFooterWidgetsColumns()`

### Widget Column Span
```php
protected int | string | array $columnSpan = 2;

protected int | string | array $columnSpan = [
    'default' => 'full',
    'sm' => 2,
];
```
- Non-array values are normalized to `['lg' => $value]`
- `'full'` spans all columns at that breakpoint
- **Both page columns and widget spans must use matching breakpoints**

### Supported Breakpoints
Standard Tailwind: `'default'`, `'sm'` (640px), `'md'` (768px), `'lg'` (1024px), `'xl'` (1280px), `'2xl'` (1536px)
Container queries: `'@sm'`, `'@md'`, `'@lg'`, `'@xl'`, `'@2xl'`, `'@3xl'`

### Widget Visibility & discoverWidgets
- `discoverWidgets()` puts **ALL** widgets of the scanned folder on the dashboard, except those with `protected static bool $isDiscovered = false`.
- `canView()` is authorization, not placement. Where Filament renders the widget (dashboard, header, footer), `false` hides it. The widget also checks `canView()` itself and aborts with a 403: on every Livewire update (seen in 5.6 and 5.9), and in newer versions (seen in 5.11 and 5.12) on the first render too, so `@livewire(WidgetClass::class)` in a Blade view then fails the whole page.
- **Never check the page URL or route in `canView()`.** A Livewire update goes to the Livewire endpoint, not to the page, so the first render works and every poll or action after it returns a 403:
  ```php
  // ❌ 403 on every update
  public static function canView(): bool
  {
      return request()->is('admin/site-deploy');
  }

  // ✓ authorization only
  public static function canView(): bool
  {
      return auth()->user()?->isAdmin() ?? false;
  }
  ```
- For page-only widgets: set `$isDiscovered = false`, keep the class out of `->widgets([...])`, and return it from the page's `getHeaderWidgets()` / `getFooterWidgets()`.

### CSS & Caching
```bash
php artisan filament:clear-cached-components && php artisan view:clear
```
With a custom Tailwind theme, also run `npm run build`.
