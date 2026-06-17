/**
 * Pull Engine – Orimora → Obsidian (Stufe 1 + Stufe 2).
 *
 * Stufe 1 (ZIP-Pull): Downloads a full collection snapshot as a Markdown ZIP
 * from `/api/v1/collections.export`, extracts each .md file, and writes Orimora
 * frontmatter fields (`orimora_id`, `orimora_collection_id`, `orimora_last_synced`).
 *
 * Stufe 2 (Selective Pull): Uses the REST API (`GET /api/v1/documents?updatedSince=`)
 * to fetch only documents changed since the last successful pull, matches them to
 * existing vault files by `orimora_id` frontmatter, and updates only those files.
 * Falls back to full ZIP-Pull when no files with `orimora_id` exist yet.
 */

import { App, TFile, requestUrl } from 'obsidian';
import { unzip, strFromU8 } from 'fflate';
import { getOrimoraMeta } from './frontmatter';
import { parseFrontmatterRaw, stripMetadataBlock } from './pipeline';
import { logger } from './utils/logger';
import { safeJoinVaultPath, stripLeadingTitle, mapLimit } from './utils/pull-helpers';
import { reconcileTags } from './utils/tag-reconcile';

export { safeJoinVaultPath, stripLeadingTitle, mapLimit };

/** Max number of vault files read in parallel during scan (avoids fd exhaustion). */
const SCAN_CONCURRENCY = 8;

/** Max size in bytes accepted for the ZIP response (32 MB). */
const MAX_ZIP_BYTES = 32 * 1024 * 1024;

/**
 * Extracts only the origin (scheme + host + port) from a URL.
 * Strips any path, trailing slashes, or query strings the user may have
 * accidentally included in the "Orimora URL" setting.
 *
 * Example: "https://orimora.com/home" → "https://orimora.com"
 */
function normalizeBaseUrl(raw: string): string {
  try {
    return new URL(raw).origin;
  } catch {
    return raw.replace(/\/$/, '');
  }
}

export interface PullOptions {
  /** Vault-relative path of the folder to write files into. */
  pullFolder: string;
  /** Base URL of the Orimora instance (e.g. https://wiki.example.com) */
  orimoraUrl: string;
  /** API key for the Orimora API. */
  apiKey: string;
  /** UUID of the collection to pull. */
  collectionId: string;
  /** Collection name — stored in frontmatter for informational purposes. */
  collectionName?: string;
}

export interface PullResult {
  written: number;
  skipped: number;
  errors: string[];
}

/** Promise-wrapped fflate.unzip — runs off the main thread when fflate uses workers. */
function unzipAsync(data: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    unzip(data, (err, files) => {
      if (err) reject(err);
      else resolve(files);
    });
  });
}

/**
 * Download, extract, and write a collection ZIP into the vault.
 *
 * Progress is emitted via `onProgress` (single-line status messages).
 * Throws if the HTTP request fails or the ZIP cannot be parsed.
 */
export async function pullCollectionZip(
  app: App,
  opts: PullOptions,
  onProgress?: (msg: string) => void
): Promise<PullResult> {
  const { pullFolder, orimoraUrl, apiKey, collectionId, collectionName } = opts;
  const result: PullResult = { written: 0, skipped: 0, errors: [] };

  // ── 1. Download ZIP ──────────────────────────────────────────────────────
  const url = `${normalizeBaseUrl(orimoraUrl)}/api/v1/collections.export?id=${encodeURIComponent(collectionId)}&format=zip`;

  onProgress?.('Downloading collection…');

  const response = await requestUrl({
    url,
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    throw: false,
  });

  if (response.status !== 200) {
    throw new Error(`Server returned HTTP ${response.status}. Check collection ID and API key.`);
  }

  const arrayBuffer = response.arrayBuffer;
  if (arrayBuffer.byteLength > MAX_ZIP_BYTES) {
    throw new Error(
      `ZIP too large (${(arrayBuffer.byteLength / 1024 / 1024).toFixed(1)} MB, max 32 MB).`
    );
  }

  onProgress?.(`Downloaded ${(arrayBuffer.byteLength / 1024).toFixed(0)} KB`);

  // ── 2. Extract ZIP (async; off-main-thread when worker available) ────────
  let zipFiles: Record<string, Uint8Array>;
  try {
    zipFiles = await unzipAsync(new Uint8Array(arrayBuffer));
  } catch (err) {
    throw new Error(`Failed to parse ZIP: ${err instanceof Error ? err.message : String(err)}`);
  }

  const mdEntries = Object.entries(zipFiles).filter(
    ([name]) => !name.endsWith('/') && name.toLowerCase().endsWith('.md')
  );

  if (mdEntries.length === 0) {
    throw new Error('No Markdown files found in the ZIP.');
  }

  onProgress?.(`Found ${mdEntries.length} document(s)`);

  // ── 3. Ensure pull folder exists ─────────────────────────────────────────
  const folder = pullFolder.replace(/\/$/, '');
  const folderExists = app.vault.getAbstractFileByPath(folder);
  if (!folderExists) {
    await app.vault.createFolder(folder);
    onProgress?.(`Created folder: ${folder}`);
  }

  // ── 4. Write files ───────────────────────────────────────────────────────
  const syncedAt = new Date().toISOString();

  for (const [zipPath, data] of mdEntries) {
    const vaultPath = safeJoinVaultPath(folder, zipPath);
    if (!vaultPath) {
      result.errors.push(`${zipPath}: rejected (unsafe path)`);
      result.skipped++;
      onProgress?.(`  ✗ ${zipPath}: unsafe path — rejected`);
      continue;
    }

    try {
      const rawContent = strFromU8(data);
      const { body, fields } = parseFrontmatterRaw(rawContent);
      const orimoraId = fields['id'] ?? null;
      const cleanBody = body.trimStart();

      const parts = vaultPath.split('/');
      for (let i = 1; i < parts.length - 1; i++) {
        const dirPath = parts.slice(0, i + 1).join('/');
        if (!app.vault.getAbstractFileByPath(dirPath)) {
          await app.vault.createFolder(dirPath);
        }
      }

      const existing = app.vault.getAbstractFileByPath(vaultPath);
      let file: TFile;

      if (existing instanceof TFile) {
        await app.vault.modify(existing, cleanBody);
        file = existing;
      } else {
        file = await app.vault.create(vaultPath, cleanBody);
      }

      await app.fileManager.processFrontMatter(file, (fm) => {
        if (fields['title']) fm['title'] = fields['title'];
        if (orimoraId) fm['orimora_id'] = orimoraId;
        fm['orimora_collection_id'] = collectionId;
        if (collectionName) fm['orimora_collection_name'] = collectionName;
        fm['orimora_last_synced'] = syncedAt;
      });

      result.written++;
      onProgress?.(`  ✓ ${zipPath}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      result.errors.push(`${zipPath}: ${msg}`);
      result.skipped++;
      onProgress?.(`  ✗ ${zipPath}: ${msg}`);
    }
  }

  return result;
}

// ── Stufe 2: Selective Pull ────────────────────────────────────────────────────

export interface SelectivePullOptions extends PullOptions {
  /**
   * When `true`, automatically fall back to a full ZIP-Pull if no vault files
   * with `orimora_id` frontmatter are found in the target folder (first-run
   * detection). Default: `true`.
   */
  fallbackToZip?: boolean;
  /**
   * When `true`, strip the leading `## Metadaten` block from pulled bodies (the
   * push-side projection) so the Obsidian frontmatter stays the source of truth.
   * Mirrors the push setting; default off (leave bodies untouched).
   */
  includeMetadataBlock?: boolean;
}

interface RemoteDoc {
  id: string;
  title: string;
  collectionId: string | null;
  updatedAt: string;
  markdownText: string;
  /** Monotonic revision — recorded into frontmatter for exact drift detection. */
  revision?: number;
  /** Unrestricted tag names (round-tripped into the `tags:` frontmatter). */
  tags?: string[];
}

/**
 * Selective Pull (Stufe 2).
 *
 * Scans the vault folder for files with `orimora_id` frontmatter, determines
 * the most recent `orimora_last_synced` timestamp, then fetches only the
 * documents changed since that timestamp via `/api/v1/documents?updatedSince=`.
 *
 * Falls back to a full ZIP-Pull if no synced files exist yet (first run).
 */
export async function pullCollectionSelective(
  app: App,
  opts: SelectivePullOptions,
  onProgress?: (msg: string) => void
): Promise<PullResult> {
  const {
    pullFolder,
    orimoraUrl,
    apiKey,
    collectionId,
    collectionName,
    fallbackToZip = true,
  } = opts;
  const result: PullResult = { written: 0, skipped: 0, errors: [] };
  const folder = pullFolder.replace(/\/$/, '');

  // ── 1. Scan vault for existing synced files ──────────────────────────────
  onProgress?.('Scanning vault for synced files…');

  const existingFiles = app.vault.getFiles().filter((f) => f.path.startsWith(`${folder}/`));

  const idToFile = new Map<string, TFile>();
  let mostRecentSync: Date | null = null;

  await mapLimit(existingFiles, SCAN_CONCURRENCY, async (file) => {
    try {
      const cachedFm = app.metadataCache.getCache(file.path)?.frontmatter;
      const orimoraId =
        typeof cachedFm?.['orimora_id'] === 'string' ? cachedFm['orimora_id'] : null;

      let lastSynced: string | undefined;
      if (orimoraId) {
        lastSynced =
          typeof cachedFm?.['orimora_last_synced'] === 'string'
            ? cachedFm['orimora_last_synced']
            : undefined;
      } else {
        const raw = await app.vault.cachedRead(file);
        const meta = getOrimoraMeta(raw);
        if (!meta.orimora_id) return;
        idToFile.set(meta.orimora_id, file);
        lastSynced = meta.orimora_last_synced;
      }

      if (orimoraId) idToFile.set(orimoraId, file);

      if (lastSynced) {
        const d = new Date(lastSynced);
        if (!isNaN(d.getTime()) && (!mostRecentSync || d > mostRecentSync)) {
          mostRecentSync = d;
        }
      }
    } catch {
      // Unreadable files are skipped silently
    }
  });

  onProgress?.(`Found ${idToFile.size} previously synced file(s)`);

  // ── 2. Fall back to ZIP-Pull if no synced files exist ────────────────────
  if (idToFile.size === 0 && fallbackToZip) {
    onProgress?.('No synced files found — falling back to full ZIP-Pull…');
    return pullCollectionZip(app, opts, onProgress);
  }

  // ── 3. Fetch changed documents from REST API ─────────────────────────────
  const since = mostRecentSync ? (mostRecentSync as Date).toISOString() : new Date(0).toISOString();

  onProgress?.(`Fetching changes since ${since.slice(0, 16).replace('T', ' ')}…`);

  const base = normalizeBaseUrl(orimoraUrl);
  const url =
    `${base}/api/v1/documents` +
    `?collectionId=${encodeURIComponent(collectionId)}` +
    `&updatedSince=${encodeURIComponent(since)}` +
    `&format=markdown` +
    `&limit=500`;

  const response = await requestUrl({
    url,
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    throw: false,
  });

  if (response.status !== 200) {
    throw new Error(`API returned HTTP ${response.status}. Check API key and URL.`);
  }

  const parsed = response.json as { data?: RemoteDoc[] };
  const remoteDocs: RemoteDoc[] = parsed?.data ?? [];

  if (remoteDocs.length === 0) {
    onProgress?.('Nothing changed since last sync.');
    return result;
  }

  onProgress?.(`${remoteDocs.length} document(s) changed — applying updates…`);

  // ── 4. Apply updates (skip if local file is newer) ──────────────────────
  const syncedAt = new Date().toISOString();

  for (const doc of remoteDocs) {
    const rawBody = doc.markdownText ?? '';
    // Strip the push-side `## Metadaten` block so the Obsidian frontmatter stays
    // the source of truth (gated by the same setting as the push projection).
    const bodyText = opts.includeMetadataBlock ? stripMetadataBlock(rawBody) : rawBody;
    const dedupedBody = stripLeadingTitle(bodyText, doc.title);
    const cleanBody = `# ${doc.title}\n\n${dedupedBody}`.trimEnd() + '\n';

    const safeName = doc.title
      .replace(/[/\\:*?"<>|]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);

    try {
      let file = idToFile.get(doc.id);

      if (file) {
        const localMtime = file.stat.mtime;
        const cachedFm = app.metadataCache.getCache(file.path)?.frontmatter;
        const lastSyncedRaw =
          typeof cachedFm?.['orimora_last_synced'] === 'string'
            ? cachedFm['orimora_last_synced']
            : '';
        const lastSynced = lastSyncedRaw ? new Date(lastSyncedRaw).getTime() : 0;
        const remoteUpdated = new Date(doc.updatedAt).getTime();

        if (localMtime > lastSynced && localMtime > remoteUpdated) {
          result.skipped++;
          onProgress?.(`  ⏭ ${safeName} (local is newer — skipped)`);
          continue;
        }

        // Idempotency: skip the write when the body matches the existing
        // file content (sans frontmatter). Avoids touching mtime and
        // triggering downstream sync tools on a no-op.
        const currentRaw = await app.vault.cachedRead(file);
        const { body: currentBody } = parseFrontmatterRaw(currentRaw);
        if (currentBody.replace(/^\s+|\s+$/g, '') === cleanBody.replace(/^\s+|\s+$/g, '')) {
          result.skipped++;
          onProgress?.(`  ⏭ ${safeName} (unchanged)`);
          continue;
        }

        await app.vault.modify(file, cleanBody);
      } else {
        const folderExists = app.vault.getAbstractFileByPath(folder);
        if (!folderExists) await app.vault.createFolder(folder);

        const targetPath = safeJoinVaultPath(folder, `${safeName}.md`);
        if (!targetPath) {
          result.errors.push(`${safeName}: rejected (unsafe path)`);
          result.skipped++;
          continue;
        }

        file = await app.vault.create(targetPath, cleanBody);
        idToFile.set(doc.id, file);
      }

      await app.fileManager.processFrontMatter(file, (fm) => {
        fm['title'] = doc.title;
        fm['orimora_id'] = doc.id;
        fm['orimora_collection_id'] = collectionId;
        if (collectionName) fm['orimora_collection_name'] = collectionName;
        fm['orimora_last_synced'] = syncedAt;
        if (typeof doc.revision === 'number') fm['orimora_revision'] = doc.revision;
        // Round-trip tags back into `tags:` — only when the set actually changed
        // (case-insensitive), preserving the user's casing to avoid churn.
        const nextTags = reconcileTags(fm['tags'], doc.tags ?? []);
        if (nextTags !== undefined) fm['tags'] = nextTags;
      });

      result.written++;
      onProgress?.(`  ✓ ${safeName}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      result.errors.push(`${safeName}: ${msg}`);
      result.skipped++;
      onProgress?.(`  ✗ ${safeName}: ${msg}`);
      logger.error(`Pull failed for "${safeName}"`, err);
    }
  }

  return result;
}
