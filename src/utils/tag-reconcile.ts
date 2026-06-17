/**
 * Reconcile a note's `tags:` frontmatter with the remote (Orimora) tag set on
 * pull. Guardrails (so the round-trip never churns the user's file):
 *
 *  - Compare as a CASE-INSENSITIVE SET. If the sets are equal, return undefined
 *    → the caller does NOT touch `tags:` (no mtime bump, no casing rewrite).
 *  - When they differ, build the new list from the remote set but PRESERVE the
 *    user's existing casing for any tag whose lowercase already matches (so
 *    `Aufsichtsrat` is never silently rewritten to `aufsichtsrat`).
 *
 * The remote set is already unrestricted-only (the API filters restricted tags),
 * so this never writes a restricted tag name into a vault file.
 */
export function reconcileTags(existing: unknown, remote: string[]): string[] | undefined {
  const existingList = toTagList(existing);
  const existingByLower = new Map(existingList.map((t) => [t.toLowerCase(), t]));
  const remoteLower = remote.map((t) => t.toLowerCase());

  const sameSet =
    existingList.length === remote.length &&
    remoteLower.every((l) => existingByLower.has(l)) &&
    new Set(remoteLower).size === remoteLower.length;

  if (sameSet) return undefined; // no change — leave the file alone

  // Preserve the user's casing where the tag already exists; else take remote.
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of remote) {
    const lower = tag.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(existingByLower.get(lower) ?? tag);
  }
  return result;
}

/** Normalise a frontmatter `tags` value (array, comma string, or single) to a list. */
function toTagList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim()).filter((v) => v.length > 0);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
  }
  return [];
}
