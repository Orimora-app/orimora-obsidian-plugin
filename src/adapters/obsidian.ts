import { App, TFile, TFolder } from 'obsidian';
import type { WikiLinkResolver } from '../pipeline';
import { updateOrimoraFrontmatter } from '../frontmatter';
import { getContentType } from '../utils/content-type';
import { buildWikiMapFromFiles } from '../utils/wiki-map';
import type { SyncEnv, FileDescriptor } from '../sync';
import type { IOrimoraApi } from '../orimora-api/types';

interface ObsidianFd extends FileDescriptor {
  _file: TFile;
}

function collectMarkdownFiles(folder: TFolder): TFile[] {
  const files: TFile[] = [];
  for (const child of folder.children) {
    if (child instanceof TFile && child.extension === 'md') {
      files.push(child);
    } else if (child instanceof TFolder) {
      files.push(...collectMarkdownFiles(child));
    }
  }
  return files;
}

/**
 * Builds a wiki-link resolver that uses Obsidian's metadata cache (public API).
 *
 * The resolver looks up `[[Target]]` against the metadata cache; when the
 * referenced note has an `orimora_id` in its cached frontmatter, that ID is
 * returned. No file I/O — purely cache lookups, so safe to call synchronously.
 */
export function buildWikiLinkResolver(app: App): WikiLinkResolver {
  return (linkTarget: string) => {
    const targetFile = app.metadataCache.getFirstLinkpathDest(linkTarget, '');
    if (!(targetFile instanceof TFile)) return null;

    const fm = app.metadataCache.getCache(targetFile.path)?.frontmatter;
    const orimoraId = fm?.['orimora_id'];
    return typeof orimoraId === 'string' && orimoraId.length > 0 ? orimoraId : null;
  };
}

export interface ObsidianSyncEnvOptions {
  app: App;
  api: IOrimoraApi;
  /** For single-file sync, pass a resolver that uses app (e.g. from metadataCache). */
  getWikiResolverForSingleFile?: () => (target: string) => string | null;
  resolveConflict?: (title: string) => Promise<'overwrite' | 'duplicate' | 'cancel'>;
  onProgress?: (message: string) => void;
}

export function createObsidianSyncEnv(options: ObsidianSyncEnvOptions): SyncEnv {
  const { app, api, getWikiResolverForSingleFile, resolveConflict, onProgress } = options;

  // Each call to `getWikiResolver` creates a fresh closure-bound map; no
  // state is shared between sync runs.
  return {
    api,
    async listMarkdownFiles(rootPath: string) {
      const folder = app.vault.getAbstractFileByPath(rootPath);
      if (!(folder instanceof TFolder)) return [];
      const files = collectMarkdownFiles(folder);
      return files.map((file) => {
        const relativePath = rootPath
          ? file.path.slice(rootPath.length).replace(/^\//, '')
          : file.path;
        return {
          path: file.path,
          basename: file.basename,
          relativePath,
          _file: file,
        } satisfies ObsidianFd;
      });
    },
    async readFile(fd) {
      const file = (fd as ObsidianFd)._file;
      return file ? app.vault.cachedRead(file) : '';
    },
    getWikiResolver(filesWithContent) {
      if (filesWithContent) {
        const wikiMap = buildWikiMapFromFiles(filesWithContent);
        return (target: string) => wikiMap.get(target) ?? null;
      }
      if (getWikiResolverForSingleFile) {
        return getWikiResolverForSingleFile();
      }
      return () => null;
    },
    resolveImage(fd, imageRef) {
      const file = (fd as ObsidianFd)._file;
      if (!file) return null;
      const decoded = decodeURIComponent(imageRef.imageName);
      const imageFile =
        app.metadataCache.getFirstLinkpathDest(decoded, file.path) ??
        app.vault.getAbstractFileByPath(decoded) ??
        app.vault.getAbstractFileByPath(imageRef.imageName);
      if (!(imageFile instanceof TFile)) return null;
      return {
        placeholder: imageRef.placeholder,
        pathOrKey: imageFile.path,
        fileName: imageFile.name,
        contentType: getContentType(imageFile.extension),
      };
    },
    async readImageBytes(pathOrKey: string) {
      const file = app.vault.getAbstractFileByPath(pathOrKey);
      if (!(file instanceof TFile)) throw new Error(`File not found: ${pathOrKey}`);
      return app.vault.readBinary(file);
    },
    async writeFrontmatter(fd, orimoraId, collectionId, revision) {
      const file = (fd as ObsidianFd)._file;
      if (!file) return;
      await updateOrimoraFrontmatter(app, file, {
        orimora_id: orimoraId,
        orimora_collection_id: collectionId,
        orimora_last_synced: new Date().toISOString(),
        ...(revision !== undefined ? { orimora_revision: revision } : {}),
      });
    },
    resolveConflict,
    onProgress,
  };
}
