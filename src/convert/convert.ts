/**
 * Core markdown conversion (no Obsidian/App). Used by both plugin and CLI.
 */
import {
  runPipeline,
  createContext,
  FrontmatterTransformer,
  CalloutTransformer,
  WikiLinkTransformer,
  ImageDetector,
  TocRemover,
  type ImageRef,
  type WikiLinkResolver,
  type TransformerInstance,
} from '../pipeline';

export type { WikiLinkResolver };

export interface ConvertContentOptions {
  removeToc?: boolean;
  orimoraUrl?: string;
  preserveUnresolved?: boolean;
  /** Project non-tag frontmatter into a leading `## Metadaten` block. */
  metadataBlock?: boolean;
}

export interface ConvertContentResult {
  markdown: string;
  imageRefs: ImageRef[];
}

export function convertContentToOrimoraMarkdown(
  rawContent: string,
  options: ConvertContentOptions,
  fileName: string,
  filePath: string,
  wikiLinkResolver: WikiLinkResolver
): ConvertContentResult {
  const ctx = createContext(rawContent, fileName, filePath);
  const transformers: TransformerInstance[] = [
    FrontmatterTransformer({ metadataBlock: options.metadataBlock }),
    ...(options.removeToc ? [TocRemover()] : []),
    ImageDetector(),
    WikiLinkTransformer({
      resolve: wikiLinkResolver,
      orimoraUrl: options.orimoraUrl,
      preserveUnresolved: options.preserveUnresolved,
    }),
    CalloutTransformer(),
  ];
  const result = runPipeline(ctx, transformers);
  const imageRefs =
    (result.meta.plugins['ImageDetector']?.['images'] as ImageRef[] | undefined) ?? [];
  return { markdown: result.content, imageRefs };
}
