# Schema Layouts — `Filament\Schemas\Components`

## Grid
```php
Grid::make(columns: 3)->schema([...])
// columns: int|array — e.g., ['default' => 1, 'sm' => 3]
```

**Resource page form is 2 columns by default** (gotcha). `CreateRecord::defaultForm()`, `EditRecord::defaultForm()`, and `ViewRecord::defaultInfolist()` all call `$schema->columns($this->hasInlineLabels() ? 1 : 2)`. So a top-level `Grid::make(3)` or `Section` placed in `FooResource::form()` takes only **1 of the page's 2 columns** — it renders at 50% width with empty space on the right.

Fix: add `->columnSpanFull()` to any top-level layout component that should span the whole form:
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

Key rules:
- `Grid::make(N)`'s `N` is what *its* children's `columnSpan` is relative to.
- House style: **integer `columnSpan(N)`**, never the responsive-array form. Filament's grid CSS collapses to single column on small screens via container queries.
- To stack two sibling Sections in the same Grid column, wrap them in `Group::make()->columnSpan(N)->schema([Section, Section])`.

Source of truth: `vendor/filament/filament/src/Resources/Pages/EditRecord.php:356`.

## Flex
```php
Flex::make([
    Section::make([...]),
    Section::make([...])->grow(false), // keeps its own width
])
    ->from('md')
    ->alignment(Alignment::Center)
    ->verticalAlignment(VerticalAlignment::Center)
```
Renders children in a flex row, side by side from the `->from()` breakpoint up. Schemas have no `Split` component.

## Section
```php
Section::make('Heading')
    ->description('Optional description')
    ->icon('heroicon-o-cog')
    ->aside()
    ->collapsible()
    ->collapsed()
    ->compact()
    ->divided()
    ->secondary()
    ->headerActions([...])
    ->footerActions([...])
    ->afterHeader([...])
    ->footer([...])
    ->formBefore()
    ->columns(2)
    ->schema([...])
```

## Fieldset
```php
Fieldset::make('Label')->schema([...])->columns(2)
```

## Tabs
```php
Tabs::make('Label')
    ->tabs([
        Tabs\Tab::make('Tab 1')
            ->icon('heroicon-o-user')
            ->badge(5)
            ->badgeColor('success')
            ->schema([...]),
        Tabs\Tab::make('Tab 2')->schema([...]),
    ])
    ->activeTab(2)
    ->persistTabInQueryString('tab')
    ->vertical()
    ->scrollable()
    ->contained(false)
```

## Wizard
```php
Wizard::make([
    Wizard\Step::make('Step 1')
        ->description('Details')
        ->icon('heroicon-o-user')
        ->completedIcon('heroicon-o-check')
        ->schema([...])
        ->afterValidation(fn () => ...),
    Wizard\Step::make('Step 2')->schema([...]),
])
    ->skippable()
    ->startOnStep(2)
    ->persistStepInQueryString('step')
```

## Callout
```php
Callout::make('Important notice')
    ->description('Details here')
    ->success()     // or ->danger(), ->warning(), ->info()
    ->icon('heroicon-o-check')
    ->actions([...])
```

## EmptyState
```php
EmptyState::make('No records found')
    ->description('Create your first record to get started.')
    ->icon('heroicon-o-document')
    ->iconColor('gray')
    ->compact()
    ->footer([Action::make('create')->label('Create Record')])
```

## Common Layout Methods
```php
->columnSpan(2) / ->columnSpanFull()
->columns(2)
->hidden(fn () => condition)
->visible(fn () => condition)
->hiddenOn('create') / ->visibleOn('edit')
```
