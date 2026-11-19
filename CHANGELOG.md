# Changelog

All notable changes to this project will be documented in this file.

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
