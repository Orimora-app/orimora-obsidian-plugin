# obsidian-orimora

Obsidian plugin for **Orimora** (team wiki). Push notes and folders with one action; uses Orimora's REST API (`/api/v1/…`) and a Bearer API key (`kb_…` from **Settings → Developers**).

## Repository / naming (important)

- This folder **`obsidian/`** is part of the **Orimora monorepo** only. **Do not** `git init` here or attach a remote for a different product. There must be **no nested `.git`** under `obsidian/`.
- **Plugin ID** (Obsidian + vault folder name): **`obsidian-orimora`** — not `orimora-sync`, not any third-party plugin id.

## Features

- **Push single note** – Command Palette or right-click menu
- **Push entire folder** – folder structure becomes nested documents in Orimora
- **Pull collections** – ZIP snapshot or incremental, with per-collection folder selection
- **Conflict resolution** – overwrite or duplicate (suffix `-1`, `-2`, …)
- **Smart re-push** – tracked via YAML frontmatter (`orimora_id`, etc.)
- **Image upload** – embedded images go to Orimora (`POST /api/attachments.upload`)
- **Wiki-link resolution** – `[[Note Name]]` → `/doc/…` links when the target was already pushed
- **Callout conversion** – Obsidian callouts → fence-style blocks for the TipTap/Markdown pipeline (nested callouts supported)
- **TOC removal** – optional (settings or `REMOVE_TOC` for CLI)

## Requirements

- Obsidian 1.0+ (desktop only)
- A deployed Orimora instance
- An API key with prefix `kb_` (created in Orimora under **Settings → Developers**)

## Installation

### Manual

1. Build or download `main.js` and `manifest.json` (and `styles.css` if any) from releases or `yarn build`
2. Copy them to `<vault>/.obsidian/plugins/obsidian-orimora/`
3. Enable **Orimora** under Settings → Community plugins

> **Plugin ID:** `obsidian-orimora` (folder name must match). This is a **new** plugin identity; do not mix with any third-party plugin folders.

## Configuration

1. Open **Settings → Orimora**
2. **Orimora URL** – origin only, e.g. `https://wiki.example.com` (HTTPS strongly recommended; the UI warns when plain HTTP is used outside localhost)
3. **API key** – paste your `kb_…` key
4. **Connect** – validates and loads collections
5. Pick a **default collection**

The API key is encrypted with the OS keychain via Electron's `safeStorage` whenever available — the encrypted payload is stored under `apiKeyEncrypted` in `data.json` and cannot be decrypted on another machine. On systems where the keychain is unavailable, the plugin falls back to plain text and the settings page shows a clear warning.

## Usage

- Right-click a Markdown file → **Push to Orimora**, or use the command **Push active file to Orimora**
- Right-click a folder → **Push folder to Orimora**
- Use the **Pull from Orimora (select folders…)** ribbon icon for incremental pulls per collection.

Frontmatter after sync:

```yaml
---
orimora_id: 'uuid-of-document'
orimora_collection_id: 'uuid-of-collection'
orimora_collection_name: 'Optional Collection Name'
orimora_last_synced: '2026-02-20T18:00:00.000Z'
---
```

## CLI / standalone

See `run.ts` and `.env.example`: set `ORIMORA_URL` / `ORIMORA_API_KEY` to your Orimora base URL and `kb_…` key, then `yarn sync`.

## Development

```bash
cd obsidian
yarn install
yarn build
yarn test
```

| Script              | Description                    |
| ------------------- | ------------------------------ |
| `yarn dev`          | Watch build                    |
| `yarn build`        | Type-check + production bundle |
| `yarn test`         | Jest                           |
| `yarn sync`         | CLI folder push (uses `.env`)  |
| `yarn format`       | Prettier write                 |
| `yarn format:check` | Prettier check (CI)            |

Install in Obsidian: copy build output to `.obsidian/plugins/obsidian-orimora/`.

## Security

- Sessions / API keys are sent only over the configured Orimora URL. The plugin warns when that URL is plain `http://` outside loopback.
- The API key is stored in `data.json` in the plugin folder. When the OS keychain is available (macOS, Windows DPAPI, Linux gnome-keyring) the value is encrypted via `safeStorage`; otherwise it falls back to plain text and the UI shows a security notice.
- All ZIP-pull entry paths are validated against path-traversal (`..`), absolute paths and Windows drive letters before files are written.

## License

MIT (see repository).
