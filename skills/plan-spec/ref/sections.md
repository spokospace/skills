# Spec sections by kind of change and kind of repository

Each list is the questions the section has to answer. Skip a question that does not apply; do not write "n/a".

## Which repository is this

Use `stack` from `.ai/agentic.config.json` when it is set (one value or a list). Otherwise detect:

| Sign | Kind |
|---|---|
| `astro.config.*` | Astro site |
| `artisan` and `composer.json` (with `filament/filament`: also the panel questions) | Laravel + Filament |
| a PHP file with a `Plugin Name:` header | WordPress plugin |
| `composer.json` of type `flarum-extension`, or a `flarum/core` dependency | Flarum |

A repository can be two kinds at once (a forum with an Astro front end): add both sections.

## Interface (any repository, when a screen changes)

- Which tasks the user comes to this screen for, most frequent first, and how many steps each takes today and after.
- What is visible without scrolling at 375, 768 and 1440 px.
- The states: first visit with no data, loading, saved, validation error, no permission, a long list.
- What disappears or moves, and why nobody will miss it where it was.
- Keyboard order, headings, labels and what a screen reader announces after an action. Not worse than today is
  the minimum; say what gets better.
- What a mockup has to settle, as a question with two or three variants to compare ("tabs or one page with a
  section menu?"). Record it under Decisions as `owner`: nobody picks a layout from a description.

## Astro site

- Addresses: which URLs appear, change or go away, and the redirect for each one that changes.
- Language versions: which locales get the change, what an untranslated page shows, `hreflang`.
- Search and sharing: title, meta description, canonical, structured data, sitemap, Open Graph image.
- Where the data comes from (CMS, panel, files) and what must happen for a content change to show: a rebuild, a
  cache purge, nothing.
- Accessibility (WCAG 2.1 AA) of the new or changed parts, and the weight they add to the page (scripts, images,
  fonts).

## Laravel + Filament

- Data: tables and columns, the migration and its way back, what happens to existing rows, indexes.
- Permissions: who may see and do what (policies, roles, panel access), and what a user without access sees.
- Work outside the request: queued jobs, scheduled commands, what happens when one fails and how it is retried.
- Panel: resources, pages and actions that change, bulk actions, what is searchable and filterable.
- Outside effects: mail, notifications, external APIs, and how each behaves when the other side is down.

## WordPress plugin

- Versions: the lowest WordPress and PHP still supported, and what the change does on them.
- Stored data: options, post meta, tables and capabilities that are added or changed; what activation,
  deactivation and uninstall do with them; what an update from the previous release needs.
- Entry points: REST routes, abilities or tools, hooks and filters that are added or changed, with the permission
  check for each. Whether sites that already use them keep working.
- Admin screens: only core styles and components, strings translatable, capability for each screen, nonce on
  every form.
- Distribution: what goes into the release archive, what the WordPress.org rules forbid here, changelog entry.

## Flarum

- Extension points used (extenders, events, serializers) and the lowest Flarum version.
- Data: migrations, what happens to existing discussions and users, what uninstalling leaves behind.
- Front end: which parts change in the forum and in the admin panel, and that the JavaScript is rebuilt and the
  cache cleared on deploy.
- Permissions: which group may do it, the default for existing forums.
- Other extensions that touch the same thing and how the two behave together.
