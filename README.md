# Orimora for Obsidian

Push notes and folders from your vault to an **Orimora** knowledge base, and pull collections back. The plugin talks to the REST API of the Orimora instance you configure and authenticates with an API key (`kb_…`, created in Orimora under **Settings → Developers**).

You need your own Orimora instance and an API key for it. Without both the plugin does nothing.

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

- Obsidian 1.8.7 or newer, desktop only (1.11.4 or newer to keep the API key in the native secret storage)
- An Orimora instance you can reach from your computer
- An API key with prefix `kb_` (created in Orimora under **Settings → Developers**)

## Installation

### Manual

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/Orimora-app/orimora-obsidian-plugin/releases/latest), or build them with `yarn build` (output in `dist/`)
2. Copy them to `<vault>/.obsidian/plugins/orimora/` (the folder name must match the plugin id `orimora`)
3. Enable **Orimora** under Settings → Community plugins

### Upgrading from 1.x (plugin id `obsidian-orimora`)

Version 2.0.0 renamed the plugin id from `obsidian-orimora` to `orimora`. Obsidian treats that as a different plugin, so settings do not carry over on their own:

1. Disable the old plugin and close Obsidian
2. Rename `<vault>/.obsidian/plugins/obsidian-orimora/` to `<vault>/.obsidian/plugins/orimora/` and replace `main.js`, `manifest.json` and `styles.css` with the 2.0.0 files. If you install 2.0.0 into a fresh folder instead, copy the old `data.json` into it
3. Start Obsidian and enable **Orimora**. Delete the old folder if it still exists
4. Re-assign your hotkeys: the command ids changed (for example `obsidian-orimora:orimora-push-active-file` is now `orimora:push-active-file`), so hotkeys bound to the old ids no longer fire

Notes already pushed keep working: the link to Orimora lives in each note's frontmatter, not in the plugin folder.

## Configuration

1. Open **Settings → Orimora**
2. **Orimora URL** – origin only, e.g. `https://wiki.example.com` (HTTPS strongly recommended; the UI warns when plain HTTP is used outside localhost)
3. **API key** – paste your `kb_…` key
4. **Connect** – validates and loads collections
5. Pick a **default collection**

The settings page shows how the API key is stored; see [Security](#security).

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

To try a build, copy `dist/main.js`, `dist/manifest.json` and `dist/styles.css` to `<vault>/.obsidian/plugins/orimora/`.

### Releasing

Pushing a tag that equals the `version` in `manifest.json` (no `v` prefix, for example `2.0.0`) runs `.github/workflows/release.yml`. It builds, tests and creates a **draft** GitHub release with `main.js`, `manifest.json` and `styles.css` attached. Publish the draft to make the version installable.

## Network use

The plugin connects to exactly one remote service: the Orimora instance whose URL you enter in the settings. It makes no other network requests. There is no telemetry, no analytics, no update check and no advertising.

Requests are made when you act (connect, push, pull), once when Obsidian starts with a configured URL and API key (to load the collection list), and when you open a note that is already linked to an Orimora document (status bar indicator).

| When                                  | Request                                                                  | What leaves your vault                                                       |
| ------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Start, connect, pick a collection     | `GET /api/v1/collections`                                                | Nothing but the API key                                                      |
| Push a note or folder                 | `GET`, `POST`, `PATCH /api/v1/documents`                                 | Title, Markdown content, tags and frontmatter metadata of the notes you push |
| Push a note with embedded images      | `POST /api/attachments.upload`                                           | The image files embedded in the pushed notes                                 |
| Pull a collection                     | `GET /api/v1/collections.export`, `GET /api/v1/documents?updatedSince=…` | The collection id and the time of the last pull                              |
| Open a linked note (status indicator) | `GET /api/v1/documents/<id>`                                             | The id of the Orimora document the note is linked to                         |

Every request carries your API key as a `Bearer` token. An account on the Orimora instance and an API key are required; the plugin has no function without them.

The command-line runner (`yarn sync`, see [CLI / standalone](#cli--standalone)) is a separate developer tool that is not part of the plugin Obsidian loads. It reads a folder you name in `.env` and pushes it to the same API.

## Security

- The API key is sent only to the configured Orimora URL. The plugin warns when that URL is plain `http://` outside loopback.
- On Obsidian 1.11.4 or newer the API key is kept in Obsidian's secret storage and `data.json` holds only a reference to it. On older versions it is stored in `data.json`, encrypted through the OS keychain (Electron `safeStorage`) when that is available and in plain text otherwise. The settings page states which of the three applies.
- All ZIP-pull entry paths are validated against path-traversal (`..`), absolute paths and Windows drive letters before files are written.

## Contributing

Contributions are welcome. Please read the
[contributing guide](https://github.com/Orimora-app/.github/blob/main/CONTRIBUTING.md)
first: open an issue before larger changes, target the `dev` branch and sign off
your commits (`git commit -s`). Security issues are reported privately, see the
[security policy](https://github.com/Orimora-app/.github/blob/main/SECURITY.md).

## License

[MIT](LICENSE)
