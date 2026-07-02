# Table — Columns & Filters

## Columns — `Filament\Tables\Columns`

```php
TextColumn::make('title')
    ->badge()->color('success')
    ->icon('heroicon-o-check')->iconColor('success')
    ->description('Subtitle')
    ->weight(FontWeight::Bold)->size(TextSize::Large)
    ->fontFamily(FontFamily::Mono)
    ->lineClamp(2)
    ->copyable()
    ->searchable()->sortable()
    ->bulleted()
    ->listWithLineBreaks()
    ->limitList(3)->expandableLimitedList()
    ->rowIndex()
    ->formatStateUsing(fn ($state) => strtoupper($state))
    ->url(fn ($record) => route('posts.show', $record))
    ->toggleable(isToggledHiddenByDefault: true)
    ->wrap()

IconColumn::make('is_active')
    ->boolean()
    ->trueIcon('heroicon-o-check-circle')->trueColor('success')
    ->falseIcon('heroicon-o-x-circle')->falseColor('danger')

ImageColumn::make('avatar')
    ->circular()->square()
    ->imageSize(40)
    ->stacked()->overlap(4)->ring(2)
    ->limit(3)->limitedRemainingText()
    ->defaultImageUrl('/placeholder.png')

ToggleColumn::make('is_active')
SelectColumn::make('status')
    ->options([...])->searchable()
TextInputColumn::make('sort')
    ->type('number')
CheckboxColumn::make('is_featured')

ColorColumn::make('color')->copyable()
TagsColumn::make('tags')
BadgeColumn::make('status')
BooleanColumn::make('is_active')   // alias for IconColumn->boolean()
```

### Common Column Methods
```php
->label('Label')
->searchable()->sortable()
->toggleable(isToggledHiddenByDefault: false)
->hidden(fn () => condition)
->alignment(Alignment::Center)
->wrap()
->width('200px')
->extraAttributes(['class' => 'custom'])
->tooltip('More info')
```

## Filters — `Filament\Tables\Filters`

```php
SelectFilter::make('status')
    ->options(['draft' => 'Draft', 'published' => 'Published'])
    ->multiple()
    ->searchable()
    ->preload()
    ->native(false)
    ->relationship('category', 'name')
    ->attribute('status')

TernaryFilter::make('is_active')
    ->trueLabel('Active')
    ->falseLabel('Inactive')
    ->boolean()
    ->nullable()

Filter::make('created_at')
    ->form([DatePicker::make('from'), DatePicker::make('until')])
    ->query(fn (Builder $query, array $data) => $query
        ->when($data['from'], fn ($q, $date) => $q->whereDate('created_at', '>=', $date))
        ->when($data['until'], fn ($q, $date) => $q->whereDate('created_at', '<=', $date)))

TrashedFilter::make()
```
