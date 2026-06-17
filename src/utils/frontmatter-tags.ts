/**
 * Extracts the `tags:` field from a note's YAML frontmatter as a flat string
 * list. Handles the three common Obsidian forms:
 *
 *   tags: Funktion, Methode, Aufsichtsrat      (comma string)
 *   tags: [Funktion, Methode]                  (inline array)
 *   tags:                                       (YAML block list)
 *     - Funktion
 *     - Methode
 *
 * Returns:
 *   - `undefined` when there is NO `tags:` key at all → caller must not touch
 *     the document's tags (safe default for notes that never use tags).
 *   - `[]` when `tags:` is present but empty → caller clears the tags.
 *   - the trimmed, de-duplicated, non-empty values otherwise.
 *
 * Only the frontmatter `tags:` field is considered — inline `#hashtags` in the
 * body are intentionally out of scope.
 */
export function parseFrontmatterTags(rawContent: string): string[] | undefined {
  const fm = extractFrontmatterBlock(rawContent);
  if (fm === null) return undefined;

  const lines = fm.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = /^tags\s*:(.*)$/i.exec(lines[i]!);
    if (!m) continue;

    const inline = m[1]!.trim();
    if (inline.length > 0) {
      // Inline array `[a, b]` or comma string `a, b`.
      const body = inline.replace(/^\[(.*)\]$/, '$1');
      return normalize(body.split(','));
    }

    // YAML block list — collect following `  - value` lines.
    const items: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const item = /^\s*-\s*(.+?)\s*$/.exec(lines[j]!);
      if (!item) break;
      items.push(item[1]!);
    }
    return normalize(items);
  }

  return undefined; // no `tags:` key
}

/** Returns the content between the leading `---` fences, or null if absent. */
function extractFrontmatterBlock(rawContent: string): string | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(rawContent);
  return match ? match[1]! : null;
}

function normalize(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const cleaned = v
      .trim()
      .replace(/^["'](.*)["']$/, '$1')
      .trim();
    if (cleaned.length === 0) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}
