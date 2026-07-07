# migrations-data — migrations, soft-delete & external resource cleanup

Domain: migrations + soft-delete cleanup + external resource cleanup. These produce most Critical findings — schema bugs are hard to revert in prod.

Checklist:

- **FK type/sign mismatch** (Critical): if a migration adds a FK column, verify referenced table's PK is the same type and signedness. `prcodes.id` as `increments()` (unsigned int) requires FK as `unsignedInteger`/`unsignedBigInteger`, not signed `integer`.
- **`down()` actually reverses `up()`** (High): If `up()` calls a helper, `down()` should call the inverse, not the same helper. Look for symmetric reversal.
- **Hardcoded entity_id in data migrations** (High): `Page::where('id', 5)` in a migration is brittle across environments where IDs drifted. Prefer business keys: `Page::where('slug', 'homepage')`.
- **Locale columns varchar < 10** (Medium): `code varchar(4)` truncates `pt-BR`, `zh-Hant`. Standard is varchar(10).
- **NULL columns in unique indexes** (High): SQL treats NULL as distinct, so `unique(['field_a', 'locale'])` with nullable `locale` stops de-duplicating. Either NOT NULL or use a different uniqueness strategy.
- **Prefix index used as uniqueness contract** (High): `unique on url(255)` lets long URLs sharing first 255 chars violate. Use SHA-256 column for full-string uniqueness.
- **`DB::table()->update()` in migrations** (High): bypasses Eloquent observers + cache. Stale cached values stay until TTL. Either touch cache invalidation or use Eloquent.
- **Soft-delete + external resource cleanup hook** (Critical): `static::deleting(fn ($model) => Storage::disk('cdn')->delete(...))` fires on soft delete too — restore is impossible. Gate with `$model->isForceDeleting()` or move to `forceDeleted` hook.
- **Missing index on FK / lookup columns** (Medium): `where('user_id', $id)` without index → table scan on growth. Add `$table->index('user_id')`.
- **Schema docs ↔ migration drift** (High): if the PR touches schema documentation (markdown docs like `docs/schema.md`, `docs/db.md`, `README.md` schema sections, dbdocs/DBdiagram exports, `@OA` schema annotations) AND the column shapes / uniqueness / indexes / migration filenames described don't match what migrations in `database/migrations/*.php` actually produce — flag the mismatch. Common drifts:
  - Doc says `locale varchar(10)` but migration uses `$table->string('locale', 5)`
  - Doc claims column is `unique` but migration only has `$table->index(...)` (or uniqueness is enforced via a separate hash column like `url_hash` while `url` itself has a non-unique prefix `index('url', length: 255)`)
  - Doc references migration filenames (e.g. `2026_05_04_000001_align_locale_column_widths_to_varchar_10`) that don't exist in `database/migrations/`
  - Doc mentions a column or index that hasn't been migrated yet, or describes a default value that differs from the migration's `->default(...)`

  **How to check**: when the diff touches a `.md` file or `@OA` schema block describing a table, use `Read` to open both the doc paragraph AND the actual `database/migrations/*<table_name>*.php` file(s) and compare line-by-line. Also `Bash`: `ls database/migrations/ | grep <referenced_name>` to verify referenced migration filenames exist. Report the exact column / constraint / filename mismatch and propose either updating the doc to reflect the real schema or adding the missing migration. Do NOT trust doc claims at face value — always cross-check against migration code.
