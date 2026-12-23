# Form Fields — `Filament\Forms\Components`

## TextInput
```php
TextInput::make('name')
    ->email() / ->password() / ->tel() / ->url() / ->numeric() / ->integer()
    ->minValue(0)->maxValue(100)
    ->mask('999-999-9999')
    ->prefix('$')->suffix('.00')
    ->prefixIcon('heroicon-o-currency-dollar')
    ->placeholder('Enter...')
    ->readOnly()
    ->revealable()
    ->copyable()
    ->minLength(3)->maxLength(255)
```

## Select
```php
Select::make('status')
    ->options(['draft' => 'Draft', 'published' => 'Published'])
    ->searchable()
    ->preload()
    ->native(false)
    ->multiple()
    ->relationship('category', 'name')
    ->createOptionForm([...])
    ->editOptionForm([...])
    ->optionsLimit(50)
    ->getSearchResultsUsing(fn (string $search) => ...)
```

## Toggle
```php
Toggle::make('is_active')
    ->inline()
    ->onColor('success')->offColor('danger')
    ->onIcon('heroicon-o-check')->offIcon('heroicon-o-x-mark')
```

## Checkbox / CheckboxList
```php
Checkbox::make('agree')->inline()->accepted()

CheckboxList::make('technologies')
    ->options([...])
    ->bulkToggleable()
    ->searchable()
    ->columns(2)
    ->descriptions([...])
```

## Radio / ToggleButtons
```php
Radio::make('status')
    ->options([...])
    ->inline()
    ->boolean('Yes', 'No')
    ->descriptions(['opt1' => 'Description'])

ToggleButtons::make('status')
    ->options([...])
    ->icons([...])
    ->colors([...])
    ->grouped()
    ->inline()
    ->boolean('Yes', 'No')
```

## Textarea / RichEditor
```php
Textarea::make('description')
    ->rows(5)->cols(20)
    ->autosize()
    ->minLength(10)->maxLength(1000)

RichEditor::make('content')
    ->tools(['bold', 'italic', 'link', 'heading', 'bullet-list', 'ordered-list'])
    ->fileAttachmentsDisk('public')
```

## FileUpload
```php
FileUpload::make('avatar')
    ->image()
    ->avatar()
    ->maxSize(1024)
    ->acceptedFileTypes(['image/png', 'image/jpeg'])
    ->imageAspectRatio('16 / 9')
    ->hasImageEditor()
    ->hasCircleCropper()
    ->downloadable()
    ->previewable()
    ->reorderable()
    ->multiple()
    ->panelLayout('compact')
```

## DateTimePicker
```php
DateTimePicker::make('published_at')
    ->native(false)
    ->format('Y-m-d H:i')
    ->displayFormat('d/m/Y H:i')
    ->timezone('Europe/Warsaw')
    ->minDate(now())
    ->maxDate(now()->addYear())
    ->withoutSeconds()
    ->withoutTime()
    ->withoutDate()
    ->closeOnDateSelection()
    ->firstDayOfWeek(1)
```

## Repeater
```php
Repeater::make('items')
    ->schema([...])
    ->addable()->deletable()->reorderable()
    ->reorderableWithDragAndDrop()
    ->reorderableWithButtons()
    ->collapsible()->collapsed()
    ->compact()
    ->cloneable()
    ->itemLabel(fn (array $state) => $state['name'] ?? 'Item')
    ->itemNumbers()
    ->simple(TextInput::make('name'))
    ->minItems(1)->maxItems(10)
    ->defaultItems(3)
    ->relationship('items') // HasMany or MorphMany; a BelongsToMany deletes shared records, see mistake 8 in SKILL.md
    ->orderColumn('sort')
    ->columns(2)      // grid layout for fields INSIDE each item
    ->grid(2)         // grid layout for ITEMS themselves (cards in columns)
    ->extraItemActions([...])
    ->disableOptionsWhenSelectedInSiblingRepeaterItems()
```

**IMPORTANT:** `->grid()` controls how repeater **items** (cards) are arranged. `->columns()` controls the grid layout **inside** each item. These are different things.

### Repeater in Table Layout
```php
use Filament\Forms\Components\Repeater\TableColumn;

Repeater::make('items')
    ->table([
        TableColumn::make('Name')
            ->hiddenHeaderLabel()
            ->markAsRequired()
            ->wrapHeader()
            ->alignment(Alignment::Start)
            ->width('200px'),
        TableColumn::make('Value'),
    ])
    ->schema([
        TextInput::make('name'),
        TextInput::make('value'),
    ])
    ->compact()
```

## KeyValue
```php
KeyValue::make('meta')
    ->keyLabel('Property')->valueLabel('Value')
    ->keyPlaceholder('Key')->valuePlaceholder('Value')
    ->addable()->deletable()->reorderable()
```

## TagsInput
```php
TagsInput::make('tags')
    ->suggestions(['Laravel', 'Filament', 'Livewire'])
    ->separator(',')
    ->reorderable()
    ->color('primary')
    ->tagPrefix('#')
```

## ColorPicker
```php
ColorPicker::make('color')->rgba()  // or ->hex(), ->hsl(), ->rgb()
```

## Hidden
```php
Hidden::make('user_id')->default(auth()->id())
```

## Builder (block editor)
```php
Builder::make('content')
    ->blocks([
        Builder\Block::make('heading')->schema([TextInput::make('text')]),
        Builder\Block::make('paragraph')->schema([RichEditor::make('text')]),
        Builder\Block::make('image')->schema([FileUpload::make('url')->image()]),
    ])
    ->addable()->deletable()->reorderable()
    ->reorderableWithDragAndDrop()
    ->collapsible()->collapsed()
    ->cloneable()
    ->blockLabels()->blockNumbers()->blockIcons()
    ->blockPreviews()
    ->blockPickerColumns(2)
```

## Slider
```php
Slider::make('price')
    ->range(0, 1000)
    ->step(10)
    ->tooltips()
    ->pips(PipsMode::Range)
    ->fillTrack()
    ->vertical()
```

## CodeEditor
```php
CodeEditor::make('code')
    ->language(Language::Php)
```

## MarkdownEditor
```php
MarkdownEditor::make('content')
    ->toolbarButtons(['bold', 'italic', 'link', 'heading', 'bulletList', 'orderedList', 'attachFiles'])
    ->fileAttachmentsDisk('public')
    ->minLength(10)->maxLength(5000)
```

## Common Field Methods
```php
->label('Label')
->helperText('Help text')
->hint('Hint')->hintIcon('heroicon-o-question-mark-circle')
->required()->rules(['min:3'])
->default('value')
->disabled()->hidden()
->visible(fn () => condition)
->live()
->afterStateUpdated(fn ($state) => ...)
->columnSpan(2) / ->columnSpanFull()
->columns(2)
```

## State Transformation — What ACTUALLY Exists in v5

**⚠️ CRITICAL: `modifyStateUsing()` does NOT exist in Filament v5.** Data transformation belongs in the Model, not the form layer.

**Valid approaches:**

1. **Model mutator (BEST):**
   ```php
   public function setFieldNameAttribute(mixed $value): void
   {
       $this->attributes['field_name'] = strtoupper(str_replace(' ', '', (string) $value));
   }
   ```

2. **`->afterStateUpdated()` for side effects only** — updates UI but does NOT persist unless you call `$component->state()`:
   ```php
   TextInput::make('code')
       ->afterStateUpdated(function ($state, $set) {
           $set('code', strtoupper($state));
       }),
   ```

**KEY POINT:** The form's job is UI feedback. The model's job is data integrity. Model mutator fires for ALL paths (form, API, seeder, direct assignment).
