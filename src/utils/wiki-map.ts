import { getOrimoraMeta } from '../pipeline';

/**
 * Builds a map from document basename (without .md) to its orimora_id
 * by parsing frontmatter from each file's content.
 */
export function buildWikiMapFromFiles(
  files: { path: string; content: string }[]
): Map<string, string> {
  const map = new Map<string, string>();
  for (const { path: filePath, content } of files) {
    const meta = getOrimoraMeta(content);
    if (meta.orimora_id) {
      const name = filePath.replace(/\.md$/, '').split('/').pop() ?? '';
      map.set(name, meta.orimora_id);
    }
  }
  return map;
}
