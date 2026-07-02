# Navigation & Clusters — `Filament\Navigation`, `Filament\Clusters`

## NavigationItem
```php
NavigationItem::make('Dashboard')
    ->url('/admin')
    ->icon('heroicon-o-home')
    ->activeIcon('heroicon-s-home')
    ->group('Main')
    ->sort(1)
    ->badge('New', color: 'success')
    ->isActiveWhen(fn () => request()->is('admin'))
    ->visible(fn () => auth()->user()->isAdmin())
    ->openUrlInNewTab()
    ->childItems([...])
    ->parentItem('Settings')
```

## NavigationGroup
```php
NavigationGroup::make('Settings')
    ->icon('heroicon-o-cog')
    ->collapsible()
    ->collapsed()
    ->items([...])
```

## NavigationBuilder (in PanelProvider)
```php
->navigation(function (NavigationBuilder $builder): NavigationBuilder {
    return $builder
        ->group(NavigationGroup::make('Shop')->items([...]))
        ->item(NavigationItem::make('Dashboard')->url('/admin'));
})
```

## Clusters — `Filament\Clusters\Cluster`

Clusters group related pages under a single navigation item with sub-navigation.

```php
class SettingsCluster extends Cluster
{
    protected static ?string $navigationIcon = 'heroicon-o-cog';
    protected static ?string $navigationLabel = 'Settings';
    protected static ?string $navigationGroup = 'System';
    protected static ?int $navigationSort = 10;
}

// In page classes:
class GeneralSettings extends Page
{
    protected static ?string $cluster = SettingsCluster::class;
}
```

Key methods:
- `getClusteredComponents()` — returns array of page/resource classes
- `shouldRegisterSubNavigation()` — controls sub-nav display
- `getClusterBreadcrumb()` — custom breadcrumb text
