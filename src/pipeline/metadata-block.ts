/**
 * Frontmatter → body "Metadaten" block (push-side projection).
 *
 * Orimora has no per-document metadata store, so rather than silently dropping a
 * note's frontmatter we project the display-relevant fields into a leading
 * `## Metadaten` table + a "Verweise" line of wikilinks. The block is generated
 * fresh on every push (strip-then-regenerate, so it never duplicates) and the
 * pull side strips it again — the Obsidian frontmatter stays the source of truth.
 *
 * This runs BEFORE the WikiLink transformer so the `[[…]]` verweise become real
 * Orimora links, and it emits plain `[[…]]` (never the internal `%%WIKILINK%%`
 * marker) so there is no collision with the resolver.
 */

export const METADATA_HEADING = '## Metadaten';

/** Keys never shown in the block (handled elsewhere or Obsidian-internal). */
const EXCLUDED_KEYS = new Set(['tags', 'aliases', 'aliase', 'cssclasses', 'cssclass', 'position']);

/** Keys rendered as a "Verweise" line of wikilinks rather than a table row. */
const VERWEIS_KEYS = new Set(['verweise_intern', 'verwandte_eg']);

function isExcluded(key: string): boolean {
  const k = key.toLowerCase();
  return k.startsWith('orimora_') || EXCLUDED_KEYS.has(k);
}

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/**
 * Parse frontmatter into fields, handling scalar, inline `[a, b]` and YAML block
 * lists. Preserves key order. Array-valued fields become `string[]`.
 */
export function parseFrontmatterFields(rawContent: string): Array<[string, string | string[]]> {
  const match = FRONTMATTER_REGEX.exec(rawContent);
  if (!match) return [];
  const lines = match[1]!.split('\n');
  const out: Array<[string, string | string[]]> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const colon = line.indexOf(':');
    if (colon < 1 || /^\s/.test(line)) continue; // not a top-level key line
    const key = line.slice(0, colon).trim();
    if (!key) continue;
    const inline = line.slice(colon + 1).trim();

    if (inline.length > 0) {
      const arr = inline.replace(/^\[(.*)\]$/, '$1');
      if (arr !== inline || inline.includes(',')) {
        out.push([key, splitList(arr)]);
      } else {
        out.push([key, stripQuotes(inline)]);
      }
      continue;
    }

    // YAML block list.
    const items: string[] = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const item = /^\s*-\s*(.+?)\s*$/.exec(lines[j]!);
      if (!item) break;
      items.push(stripQuotes(item[1]!));
    }
    i = j - 1;
    out.push([key, items]);
  }
  return out;
}

function splitList(s: string): string[] {
  return s
    .split(',')
    .map((v) => stripQuotes(v.trim()))
    .filter((v) => v.length > 0);
}

function stripQuotes(s: string): string {
  return s
    .trim()
    .replace(/^["'](.*)["']$/, '$1')
    .trim();
}

/** Extract `[[target]]` wikilink targets (or bare values) from a field value. */
function asWikilinkTargets(value: string | string[]): string[] {
  const values = Array.isArray(value) ? value : [value];
  const targets: string[] = [];
  for (const v of values) {
    const matches = [...v.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)];
    if (matches.length > 0) {
      for (const m of matches) targets.push(m[1]!.trim());
    } else if (v.trim().length > 0) {
      targets.push(v.trim());
    }
  }
  return targets;
}

function titleCase(key: string): string {
  return key.charAt(0).toUpperCase() + key.slice(1);
}

function escapeCell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

/**
 * Build the `## Metadaten` block from a note's frontmatter. Returns '' when there
 * is nothing display-worthy (so plain notes get no block). The block ends with a
 * `---` separator and a trailing blank line; the caller prepends it to the body.
 */
export function buildMetadataBlock(rawContent: string): string {
  const fields = parseFrontmatterFields(rawContent);
  const rows: Array<[string, string]> = [];
  const verweise: string[] = [];

  for (const [key, value] of fields) {
    if (isExcluded(key)) continue;
    if (VERWEIS_KEYS.has(key.toLowerCase())) {
      for (const t of asWikilinkTargets(value)) verweise.push(t);
      continue;
    }
    const rendered = Array.isArray(value) ? value.join(', ') : value;
    if (rendered.trim().length === 0) continue;
    rows.push([titleCase(key), rendered]);
  }

  if (rows.length === 0 && verweise.length === 0) return '';

  const parts: string[] = [METADATA_HEADING, ''];
  if (rows.length > 0) {
    parts.push('| Feld | Wert |', '| --- | --- |');
    for (const [k, v] of rows) parts.push(`| ${escapeCell(k)} | ${escapeCell(v)} |`);
    parts.push('');
  }
  if (verweise.length > 0) {
    const unique = [...new Set(verweise)];
    parts.push(`**Verweise:** ${unique.map((t) => `[[${t}]]`).join(' · ')}`, '');
  }
  parts.push('---', '');
  return parts.join('\n');
}

const STRIP_REGEX = /^\s*##\s+Metadaten\b[\s\S]*?\n---[ \t]*\r?\n+/;

/** Remove a leading generated `## Metadaten` block from a body (idempotency). */
export function stripMetadataBlock(body: string): string {
  return body.replace(STRIP_REGEX, '');
}
