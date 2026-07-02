# Infolist Entries — `Filament\Infolists\Components`

## TextEntry
```php
TextEntry::make('title')
    ->badge()->color('success')
    ->icon('heroicon-o-check')
    ->iconColor('success')
    ->copyable()
    ->weight(FontWeight::Bold)
    ->size(TextSize::Large)
    ->fontFamily(FontFamily::Mono)
    ->lineClamp(3)
    ->bulleted()
    ->listWithLineBreaks()
    ->limitList(3)
    ->prose()
    ->formatStateUsing(fn ($state) => strtoupper($state))
```

## IconEntry
```php
IconEntry::make('is_active')
    ->boolean()
    ->trueIcon('heroicon-o-check-circle')->trueColor('success')
    ->falseIcon('heroicon-o-x-circle')->falseColor('danger')
    ->size(IconSize::Large)
```

## ImageEntry
```php
ImageEntry::make('avatar')
    ->circular()->square()
    ->imageSize(40)
    ->disk('public')
    ->stacked()
    ->overlap(4)->ring(2)
    ->limit(3)->limitedRemainingText()
    ->defaultImageUrl('/placeholder.png')
```

## RepeatableEntry
```php
use Filament\Infolists\Components\RepeatableEntry;
use Filament\Infolists\Components\RepeatableEntry\TableColumn;

RepeatableEntry::make('comments')
    ->schema([
        TextEntry::make('author.name'),
        TextEntry::make('title'),
        TextEntry::make('content')->columnSpan(2),
    ])
    ->columns(2)      // grid inside each item
    ->grid(2)         // grid layout for items (cards in columns)
    ->contained(false)

// Table layout
RepeatableEntry::make('items')
    ->table([
        TableColumn::make('Author')
            ->hiddenHeaderLabel()
            ->wrapHeader()
            ->alignment(Alignment::Center)
            ->width('200px'),
        TableColumn::make('Title'),
    ])
    ->schema([
        TextEntry::make('author'),
        TextEntry::make('title'),
    ])
```

**IMPORTANT:** `->grid()` controls how **items** (cards) are arranged. `->columns()` controls the grid **inside** each item. Same distinction as in Repeater.

## Other Entries
```php
ColorEntry::make('color')->copyable()
KeyValueEntry::make('meta')->keyLabel('Key')->valueLabel('Value')
```

## Common Entry Methods
```php
->label('Label')
->columnSpan(2) / ->columnSpanFull()
->hidden(fn () => condition)
->placeholder('N/A')
->tooltip('More info')
```
