import { App, TFile } from 'obsidian';
import type { OrimoraFrontmatter } from './pipeline';

export { parseFrontmatter, stripFrontmatter, getOrimoraMeta } from './pipeline';
export type { OrimoraFrontmatter } from './pipeline';

export async function updateOrimoraFrontmatter(
  app: App,
  file: TFile,
  updates: OrimoraFrontmatter
): Promise<void> {
  await app.fileManager.processFrontMatter(file, (fm) => {
    if (updates.orimora_id !== undefined) fm['orimora_id'] = updates.orimora_id;
    if (updates.orimora_collection_id !== undefined)
      fm['orimora_collection_id'] = updates.orimora_collection_id;
    if (updates.orimora_last_synced !== undefined)
      fm['orimora_last_synced'] = updates.orimora_last_synced;
    if (updates.orimora_revision !== undefined) fm['orimora_revision'] = updates.orimora_revision;
  });
}
