import type { TransformerPlugin, TransformContext } from '../types';

const WIKI_LINK_REGEX = /\[\[([^\]|#]+)(?:#[^\]|]*)?\|?([^\]]*)\]\]/g;
const UNRESOLVED_MARKER_RE = /%%WIKILINK\[([^\]|]*)\|([^\]]*)\]%%/g;

export type WikiLinkResolver = (linkTarget: string) => string | null;

export interface WikiLinkOptions {
  resolve: WikiLinkResolver;
  orimoraUrl?: string;
  /** When true, unresolved links are kept as markers instead of plain text. */
  preserveUnresolved?: boolean;
}

const defaultOptions: WikiLinkOptions = {
  resolve: () => null,
};

function buildHref(orimoraId: string, orimoraUrl?: string): string {
  const base = orimoraUrl?.replace(/\/$/, '');
  return base ? `${base}/doc/${orimoraId}` : `/doc/${orimoraId}`;
}

export function replaceWikiLinks(
  content: string,
  resolve: WikiLinkResolver,
  orimoraUrl?: string,
  preserveUnresolved = false
): string {
  return content.replace(WIKI_LINK_REGEX, (_match, linkTarget: string, alias: string) => {
    const displayText = alias.trim() || linkTarget.trim();
    const orimoraId = resolve(linkTarget.trim());
    if (orimoraId) {
      return `[${displayText}](${buildHref(orimoraId, orimoraUrl)})`;
    }
    if (preserveUnresolved) {
      return `%%WIKILINK[${linkTarget.trim()}|${displayText}]%%`;
    }
    return displayText;
  });
}

/**
 * Replace `%%WIKILINK[target|display]%%` markers with resolved links.
 * Markers that still can't be resolved become plain display text.
 */
export function resolveWikiLinkMarkers(
  content: string,
  resolve: WikiLinkResolver,
  orimoraUrl?: string
): string {
  return content.replace(UNRESOLVED_MARKER_RE, (_match, target: string, display: string) => {
    const orimoraId = resolve(target.trim());
    if (orimoraId) {
      return `[${display}](${buildHref(orimoraId, orimoraUrl)})`;
    }
    return display;
  });
}

export const WikiLinkTransformer: TransformerPlugin<WikiLinkOptions> = (userOpts) => {
  const opts = { ...defaultOptions, ...userOpts };
  return {
    name: 'WikiLinkTransformer',
    transform(ctx: TransformContext): TransformContext {
      return {
        ...ctx,
        content: replaceWikiLinks(
          ctx.content,
          opts.resolve,
          opts.orimoraUrl,
          opts.preserveUnresolved
        ),
      };
    },
  };
};
