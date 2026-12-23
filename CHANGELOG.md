# Changelog

All notable changes to this project will be documented in this file.

## [2.0.0] – 2026-12-15

Prepares the plugin for the Obsidian community directory. Two changes break existing installs; see “Upgrading from 1.x” in the README.

### Breaking

- **Plugin id is now `orimora`** (was `obsidian-orimora`). The directory does not accept ids that contain “obsidian”, and an id cannot be changed after publication. Obsidian treats the new id as a different plugin: the plugin folder is `.obsidian/plugins/orimora/`, and settings are not migrated automatically. To keep them, rename `.obsidian/plugins/obsidian-orimora/` to `.obsidian/plugins/orimora/` (or copy its `data.json` into the new folder) while Obsidian is closed, then enable **Orimora** again. Pushed notes stay linked, because the link lives in each note's frontmatter.
- **Command ids lost their `orimora-` prefix**, since Obsidian already prefixes them with the plugin id: `push-active-file`, `push-folder`, `pull-collection`, `pull-selective`, `pull-with-picker`, `check-sync-state`. Hotkeys bound to the old ids must be assigned again.
- **Obsidian 1.8.7 or newer is required** (was declared as 1.0.0). The sync log already relied on `Notice.containerEl` / `Notice.messageEl` from 1.8.7, so older versions failed on push.

### Changed

- Styles moved from inline assignments into `styles.css`, built on Obsidian's CSS variables, so themes and snippets can adjust them. Releases now ship `styles.css` next to `main.js` and `manifest.json`.
- The “Pull from Orimora” section in the settings uses Obsidian's own heading style.
- The status bar click handler and the drift-check timer are released when the plugin is disabled.
- The plugin no longer offers an `info` log level; the console shows warnings and errors only, prefixed `[orimora]`.
- Manifest description rewritten to the directory's rules.
- Settings are validated with zod 4 (`zod/mini`), which closes GHSA-mrhx-c7xc-m3w5 and shrinks `main.js` from 252 kB to 169 kB.

### Added

- Release workflow: pushing a tag equal to the manifest version creates a draft GitHub release with `main.js`, `manifest.json` and `styles.css`.
- README: “Network use” disclosure and upgrade instructions.

## [1.9.1] – 2026-11-19

- **Push refusals are explained:** when the server refuses a push because replacing the document would lose content the Markdown form cannot carry, the plugin now shows that reason instead of a generic failure.

## [1.9.0] – 2026-06-27

- **Internationalisation (English + German):** all user-facing strings — commands, settings, modals, notices, the drift status bar and progress logs — now go through a small `t()` layer (`src/i18n/`). The language follows Obsidian's app language automatically (anything starting with `de` → German), falling back to English. The German catalogue is type-checked against the English keys, so a missing translation is a build error.
- **Drift indicator (status bar):** the active note now shows its Orimora sync state — `Orimora ✓` (up to date), `Orimora ↓ newer` (a newer version exists on the server; click to pull), `Orimora …` (checking) or `Orimora ?` (offline / not found). Re-checks on note switch (debounced, one request per focus) and via the command **“Check Orimora sync state of active note”**. The comparison is **revision-first**: pull and push now record the remote `orimora_revision` in the note frontmatter, so drift is detected by exact, clock-independent revision comparison; it falls back to an `updatedAt` vs `orimora_last_synced` timestamp check (with skew tolerance) for notes synced before revision tracking or via a ZIP snapshot.
- **API key in native Obsidian secret storage** (`app.secretStorage`, Obsidian ≥ 1.11.4): the key value is stored in Obsidian's secret storage and only a handle (`apiKeySecretId`) is kept in `data.json` — so the key no longer travels with a synced or shared vault, and there is no OS-keychain portability surprise. Existing plaintext / `safeStorage`-encrypted keys are migrated into the secret store transparently on first load (and dropped from `data.json`). On Obsidian < 1.11.4 the previous `safeStorage`/plaintext path remains as a graceful fallback. The settings-tab security notice now reflects the active storage mode.
- **Plugin identity:** id **`obsidian-orimora`**, display name **Orimora**; lives only in the Orimora monorepo (`obsidian/`). No nested repo under `obsidian/`.
- Command IDs: `orimora-push-active-file`, `orimora-push-folder` (no legacy command ids).

## [1.8.0] – 2026-03-16

### Added / Changed – Major refactor by [@matthias-feddersen](https://github.com/matthias-feddersen)

A huge thank you to **Matthias Feddersen** for his substantial contribution to this release.
He refactored large parts of the codebase and added significant new capabilities:

- Modular pipeline architecture for Markdown transformers
- Improved callout conversion (info, warning, success, tip)
- Optional table-of-contents removal (plugin setting + `REMOVE_TOC` CLI env var)
- CLI runner (`npm run sync`) to push folders without Obsidian
- Auto-generated, fully typed REST API client via Orval + OpenAPI spec
- Adapter pattern separating Obsidian and Node.js environments
- Comprehensive test suite (Jest) covering pipeline, callouts, frontmatter, images, TOC, wiki-links, document tree, folder sync
- Fix: internal wiki-links resolved correctly
- Fix: empty pages no longer disrupt folder/document tree structure
- Improved sync progress display and logging
- Prettier formatting setup

## [1.7.0] – 2026-03-?

- i18n: All UI strings switched to English

## [1.6.0] – 2026-03-?

- fix: Image upload fully repaired

## [1.5.1] – 2026-03-?

- fix: Two-step image upload – documentId known before upload

## [1.5.0] – 2026-03-?

- security: Audit corrections (all 8 points addressed)

## [1.4.0] – 2026-03-?

- feat: Nested folder structure via `parentDocumentId`

## [1.3.1] – 2026-03-?

- fix: Conflict modal also triggered when `orimora_id` is already known

## [1.3.0] – 2026-03-?

- feat: Conflict modal with overwrite / duplicate-suffix option

## [1.2.0] – 2026-03-?

- feat: Duplicate handling via `documents.search`

## [1.1.1] – 2026-03-?

- fix: `validateConfig` no longer checks `targetCollectionId`

## [1.1.0] – 2026-03-?

- feat: Collection-Picker modal + collections cached on startup

## [1.0.0] – 2026-02-20

- Initial release: full plugin foundation implemented
