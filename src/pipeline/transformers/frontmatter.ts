import type { TransformerPlugin, TransformContext } from '../types';
import { buildMetadataBlock, stripMetadataBlock } from '../metadata-block';

export interface FrontmatterOptions {
  /** When true, project non-tag frontmatter into a leading `## Metadaten` block. */
  metadataBlock?: boolean;
}

export interface OrimoraFrontmatter {
  orimora_id?: string;
  orimora_collection_id?: string;
  orimora_last_synced?: string;
  /** Remote revision at last sync — exact, clock-independent drift signal. */
  orimora_revision?: number;
}

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/**
 * Parses YAML frontmatter as raw strings — every field stays a string, no
 * coercion to numbers/booleans. Use this when downstream code stores values
 * back into other formats (e.g. ZIP-Pull frontmatter writeback) and a
 * coerced value would be incorrect (e.g. a numeric document title).
 */
export function parseFrontmatterRaw(content: string): {
  body: string;
  fields: Record<string, string>;
} {
  const match = FRONTMATTER_REGEX.exec(content);
  if (!match) return { body: content, fields: {} };

  const fields: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx < 1) continue;
    const key = line.slice(0, colonIdx).trim();
    if (!key) continue;
    const value = line
      .slice(colonIdx + 1)
      .trim()
      .replace(/^"(.*)"$/, '$1')
      .replace(/^'(.*)'$/, '$1');
    fields[key] = value;
  }

  return { body: content.slice(match[0].length), fields };
}

/**
 * Parses YAML frontmatter with light type coercion — `true`/`false` become
 * booleans, pure-numeric values become numbers, everything else stays a
 * string with surrounding quotes stripped.
 */
export function parseFrontmatter(content: string): { meta: Record<string, unknown>; body: string } {
  const { body, fields } = parseFrontmatterRaw(content);
  const meta: Record<string, unknown> = {};

  for (const [key, raw] of Object.entries(fields)) {
    if (raw === 'true') meta[key] = true;
    else if (raw === 'false') meta[key] = false;
    else if (raw !== '' && !isNaN(Number(raw)) && /^-?\d+(\.\d+)?$/.test(raw)) {
      meta[key] = Number(raw);
    } else {
      meta[key] = raw;
    }
  }

  return { meta, body };
}

export function stripFrontmatter(content: string): string {
  return content.replace(FRONTMATTER_REGEX, '');
}

/** Reads Orimora-specific frontmatter fields from a Markdown string. */
export function getOrimoraMeta(content: string): OrimoraFrontmatter {
  const { meta } = parseFrontmatter(content);
  return {
    orimora_id: meta['orimora_id'] as string | undefined,
    orimora_collection_id: meta['orimora_collection_id'] as string | undefined,
    orimora_last_synced: meta['orimora_last_synced'] as string | undefined,
    orimora_revision:
      typeof meta['orimora_revision'] === 'number'
        ? (meta['orimora_revision'] as number)
        : undefined,
  };
}

export const FrontmatterTransformer: TransformerPlugin<FrontmatterOptions> = (opts) => ({
  name: 'FrontmatterTransformer',
  transform(ctx: TransformContext): TransformContext {
    const { meta, body } = parseFrontmatter(ctx.content);
    // Project frontmatter into a leading `## Metadaten` block when enabled.
    // strip-then-(re)build keeps it idempotent across repeated pushes; an empty
    // block (nothing display-worthy) collapses to just stripping any stale one.
    // Runs before the WikiLink transformer so verweise `[[…]]` resolve to links.
    const content = opts?.metadataBlock
      ? buildMetadataBlock(ctx.content) + stripMetadataBlock(body)
      : body;
    return {
      ...ctx,
      content,
      meta: {
        ...ctx.meta,
        frontmatter: meta,
        plugins: {
          ...ctx.meta.plugins,
          FrontmatterTransformer: { hadFrontmatter: body !== ctx.content },
        },
      },
    };
  },
});
