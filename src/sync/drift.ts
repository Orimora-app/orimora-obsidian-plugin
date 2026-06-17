import type { App, TFile } from 'obsidian';

export type DriftState = 'not-linked' | 'in-sync' | 'behind' | 'error';

/**
 * Tolerance (ms) to absorb push round-trip / clock skew between the client and
 * the server, so a note that was just synced isn't flagged as behind.
 */
const SKEW_TOLERANCE_MS = 2000;

/**
 * Pure check: is the remote document newer than our last sync?
 *
 * Returns `true` (behind) iff both timestamps parse and the remote one exceeds
 * the local last-synced time by more than {@link SKEW_TOLERANCE_MS}. Missing or
 * unparseable timestamps → `false` (never raise a false alarm).
 */
export function isRemoteNewer(
  lastSyncedIso: string | undefined,
  remoteUpdatedAtIso: string | undefined
): boolean {
  if (!remoteUpdatedAtIso || !lastSyncedIso) return false;
  const remote = Date.parse(remoteUpdatedAtIso);
  const local = Date.parse(lastSyncedIso);
  if (Number.isNaN(remote) || Number.isNaN(local)) return false;
  return remote > local + SKEW_TOLERANCE_MS;
}

/** Minimal slice of the Orimora client needed for the drift check. */
export interface DriftDocFetcher {
  getDocument(id: string): Promise<{ updatedAt?: string; revision?: number } | null>;
}

/**
 * Decides drift from the available signals, preferring the exact revision
 * comparison and falling back to timestamps when a revision is missing (e.g. an
 * older note synced before revision tracking, or a ZIP-pulled snapshot).
 */
export function computeBehind(
  localRevision: number | undefined,
  remoteRevision: number | undefined,
  lastSyncedIso: string | undefined,
  remoteUpdatedAtIso: string | undefined
): boolean {
  // Exact, clock-independent path.
  if (typeof localRevision === 'number' && typeof remoteRevision === 'number') {
    return remoteRevision > localRevision;
  }
  // Fallback: timestamp comparison with skew tolerance.
  return isRemoteNewer(lastSyncedIso, remoteUpdatedAtIso);
}

/**
 * Determines whether the given note is behind its Orimora counterpart.
 *
 * Reads `orimora_id` (+ `orimora_revision` / `orimora_last_synced`) from the
 * file's cached frontmatter (no disk read), fetches the remote document once,
 * and compares — revision-first, timestamp-fallback. The caller debounces
 * (one request per focus change).
 */
export async function driftStateForFile(
  app: App,
  client: DriftDocFetcher,
  file: TFile
): Promise<DriftState> {
  const fm = app.metadataCache.getFileCache(file)?.frontmatter;
  const orimoraId = typeof fm?.['orimora_id'] === 'string' ? (fm['orimora_id'] as string) : '';
  if (!orimoraId) return 'not-linked';

  const localRevision =
    typeof fm?.['orimora_revision'] === 'number' ? (fm['orimora_revision'] as number) : undefined;
  const lastSynced =
    typeof fm?.['orimora_last_synced'] === 'string'
      ? (fm['orimora_last_synced'] as string)
      : undefined;

  try {
    const doc = await client.getDocument(orimoraId);
    if (!doc) return 'error';
    return computeBehind(localRevision, doc.revision, lastSynced, doc.updatedAt)
      ? 'behind'
      : 'in-sync';
  } catch {
    return 'error';
  }
}
