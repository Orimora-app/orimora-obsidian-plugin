/**
 * Pure helper functions for the pull engine. Kept in a dedicated module so
 * tests can import them without pulling the whole obsidian/fflate dependency
 * graph (which jest can't resolve outside the plugin runtime).
 */

/**
 * Validates that a ZIP entry path stays within the target folder when joined.
 * Rejects path-traversal (`..`), absolute paths, and Windows drive letters.
 *
 * Returns the cleaned, vault-relative path on success or `null` if unsafe.
 */
export function safeJoinVaultPath(folder: string, entryPath: string): string | null {
  if (!entryPath || entryPath.includes('\0')) return null;

  const normalized = entryPath.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+/, '');

  if (normalized.startsWith('../') || normalized === '..' || normalized.includes('/../')) {
    return null;
  }

  if (/^[a-zA-Z]:/.test(normalized)) return null;

  const segments = normalized.split('/');
  if (segments.some((s) => s === '..' || s === '.')) return null;

  const cleanedFolder = folder.replace(/\/+$/, '');
  return cleanedFolder ? `${cleanedFolder}/${normalized}` : normalized;
}

/**
 * Strips a leading H1 from `body` if it matches `title`. Prevents duplicated
 * titles when the API already includes "# Title" inside `markdownText`.
 */
export function stripLeadingTitle(body: string, title: string): string {
  const trimmed = body.replace(/^\s+/, '');
  const escapedTitle = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').trim();
  const re = new RegExp(`^#\\s+${escapedTitle}\\s*\\n+`);
  return trimmed.replace(re, '');
}

/**
 * Iterate `items` with at most `concurrency` parallel `fn` invocations.
 */
export async function mapLimit<T>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const workers = new Array(Math.min(concurrency, items.length)).fill(0).map(async () => {
    while (true) {
      const i = cursor++;
      if (i >= items.length) return;
      await fn(items[i]);
    }
  });
  await Promise.all(workers);
}
