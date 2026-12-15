# Obsidian-Integration (`orimora`)

> Gilt für `orimora-obsidian-plugin/**`. Übersetzt aus `.cursor/rules/obsidian-sync.mdc`.

## Identität

- **Plugin-ID:** `orimora` (Vault-Ordner `.obsidian/plugins/orimora/`). Bis 1.9.1 hieß sie
  `obsidian-orimora`; die ID darf laut Community-Verzeichnis kein „obsidian“ enthalten und ist
  nach Veröffentlichung nicht mehr änderbar.
- **Eigenständiges Git-Repo:** `Orimora-app/orimora-obsidian-plugin` (Branch-Flow `dev` →
  `main`). Orimora ist **kein** Monorepo — jedes Teilprojekt ist ein **separates** Repo unter
  der GitHub-Org `Orimora-app`:
  - App + Docs → `orimora` (Ordner `Orimora-App/`)
  - Homepage → `orimora-homepage`
  - WordPress-Importer → `orimora-wordpress-importer`
  - Kirby-Importer → `orimora-kirby-importer`
  - n8n-Node → `n8n-nodes-orimora`
  - Obsidian-Plugin → `orimora-obsidian-plugin` (dieses Repo)
    Der lokale Ordner `Orimora/` ist nur eine Sammel-Ablage (selbst kein Repo). Push immer ins
    jeweilige Projekt-Repo, **nicht** ins App-Repo. Nicht mit Drittanbieter-Plugins verwechseln.
- Push (Obsidian → Orimora) und manueller Pull (Orimora → Vault), siehe „Kein automatischer 2-Way Sync“.

## Architektur

- Pipeline: Transformer-Chain auf Markdown (WikiLinks, Images, Callouts, Frontmatter,
  TOC-Remover).
- Two-Pass Sync: erst anlegen, dann Cross-References auflösen.
- HTTP: direkter REST-Client in `orimora-client.ts` → `/api/v1/*`, `attachments.upload`
  (Orval-Client ist Legacy/optional).

## API (Orimora)

- `GET/POST /api/v1/collections`, `GET/PATCH/DELETE /api/v1/documents`,
  `GET /api/v1/documents?collectionId=…`
- `POST /api/attachments.upload` (multipart, Bearer `kb_…`)

## Frontmatter-Contract (bestehend)

```yaml
---
orimora_id: <uuid>
orimora_collection_id: <uuid>
orimora_last_synced: <iso>
---
```

## i18n (Grundstandard, EN + DE)

- Keine hartkodierten User-Strings. Alles über `t(key, vars?)` aus `src/i18n/`.
- Kataloge `src/i18n/en.ts` (Baseline) + `de.ts`. **`de.ts` ist als
  `Record<TranslationKey, string>` getypt** → fehlt ein Key, bricht der Build
  (Key-Parität erzwungen, kein Tooling nötig).
- Obsidian hat **keine** offizielle Plugin-i18n-API; De-facto-Standard ist die
  App-Sprache aus `localStorage['language']`. Genau das macht `detectLocale()`
  (alles mit `de`-Präfix → Deutsch, sonst EN), einmalig beim Laden, mit try/catch
  für Nicht-Browser-Kontexte (Tests). Kein eigener Sprach-Schalter — folgt der App.
- Platzhalter im Format `{name}`, gefüllt via `t(key, { name })`.

## Kein automatischer 2-Way Sync

Push (Obsidian → Orimora) und Pull (Orimora → Vault: ZIP-Snapshot oder inkrementell) werden
beide nur vom Nutzer ausgelöst. Es gibt kein Hintergrund-Polling, keinen Webhook und kein
automatisches Zusammenführen; die Drift-Anzeige in der Statusleiste liest nur den Stand der
aktiven Notiz und schreibt nichts.
