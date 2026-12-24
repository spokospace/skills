# Actions — `Filament\Actions`

> **All actions live in `Filament\Actions\*`** — `Filament\Tables\Actions\*` and `Filament\Forms\Actions\*` do not exist in v5.

## Action
```php
Action::make('create')
    ->label('Create')
    ->icon('heroicon-o-plus')
    ->color('primary')
    ->size('sm')
    ->outlined()
    ->tooltip('Create new')
    ->url('/create')
    ->openUrlInNewTab()
    ->action(fn () => ...)
    ->visible(fn () => condition)
    ->disabled(fn () => condition)
```

## ActionGroup
```php
ActionGroup::make([
    Action::make('edit')->icon('heroicon-o-pencil'),
    Action::make('delete')->color('danger')->requiresConfirmation(),
])
    ->label('Actions')
    ->icon('heroicon-o-ellipsis-vertical')
    ->color('gray')
    ->size('sm')
    ->tooltip('More actions')
    ->outlined()
    ->dropdownPlacement('bottom-end')
    ->dropdownWidth('xs')
```

## BulkActions

**IMPORTANT:** Both `BulkAction` and `BulkActionGroup` are in `Filament\Actions`, NOT `Filament\Tables\Actions`.

```php
use Filament\Actions\BulkAction;
use Filament\Actions\BulkActionGroup;

->toolbarActions([
    BulkActionGroup::make([
        DeleteBulkAction::make(),
        BulkAction::make('hide')
            ->label('Hide from catalog')
            ->icon('phosphor-eye-slash')
            ->action(fn (\Illuminate\Database\Eloquent\Collection $records) =>
                $records->each->update(['is_hidden' => true])
            )
            ->deselectRecordsAfterCompletion(),
        BulkAction::make('archive')
            ->requiresConfirmation()
            ->modalHeading('Archive records?')
            ->modalDescription('Are you sure you want to archive these records?')
            ->modalSubmitActionLabel('Yes, archive')
            ->action(fn (\Illuminate\Database\Eloquent\Collection $records) =>
                $records->each->update(['archived_at' => now()])
            ),
    ]),
])
```

## Action Confirmation
```php
Action::make('delete')
    ->requiresConfirmation()
    ->modalHeading('Delete record')
    ->modalDescription('Are you sure?')
    ->modalSubmitActionLabel('Yes, delete')
    ->action(fn () => $this->record->delete())
```

## Action Modals

> **v5: use `->schema()` not `->form()`** — `->form()` is a backwards-compat alias; `->schema()` is the v5-native API.

```php
Action::make('create')
    ->schema([                  // ✓ v5 — use ->schema()
        TextInput::make('name')->required(),
        Select::make('status')->options([...]),
    ])
    ->modalHeading('Create Record')
    ->modalDescription('Fill in the details.')
    ->modalSubmitActionLabel('Create')
    ->modalWidth('lg')          // sm, md, lg, xl, 2xl, 3xl, 4xl, 5xl, 6xl, 7xl
    ->slideOver()
    ->stickyModalHeader()
    ->stickyModalFooter()
    ->closeModalByClickingAway(false)
    ->action(function (array $data) {
        Record::create($data);
    })
```

## Pre-built Actions
```php
CreateAction::make()->model(Post::class)->form([...])
EditAction::make()->form([...])
DeleteAction::make()
ViewAction::make()->infolist([...])
ReplicateAction::make()->excludeAttributes(['slug'])
ImportAction::make()->importer(PostImporter::class)
ExportAction::make()->exporter(PostExporter::class)
```

## Notifications — `Filament\Notifications\Notification`
```php
Notification::make()
    ->success()     // or ->danger(), ->warning(), ->info()
    ->title('Record saved')
    ->body('The record has been updated.')
    ->icon('heroicon-o-check')
    ->duration(5000)
    ->persistent()
    ->actions([
        Action::make('view')->button()->url('/records/1'),
        Action::make('undo')->link()->color('gray')->dispatch('undo'),
    ])
    ->send();

// Database notification
Notification::make()->title('New order')->sendToDatabase($user);

// Broadcast notification
Notification::make()->title('Alert')->broadcast($users);
```
