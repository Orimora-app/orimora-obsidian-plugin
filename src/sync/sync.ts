import { getOrimoraMeta, resolveWikiLinkMarkers } from '../pipeline';
import { buildDocumentTree } from '../pipeline';
import type { DocNode } from '../pipeline';
import { convertContentToOrimoraMarkdown } from '../convert';
import { getErrorMessage } from '../utils/errors';
import { parseFrontmatterTags } from '../utils/frontmatter-tags';
import { logger } from '../utils/logger';
import type {
  SyncOptions,
  SyncEnv,
  SyncResult,
  SyncDocumentResult,
  ConflictResolution,
} from './types';

/** A document returned by the API that has all required identity fields. */
interface IdentifiedDocument {
  id: string;
  collectionId: string;
  /** Revision at this point — recorded into frontmatter for exact drift detection. */
  revision?: number;
}

/**
 * Validates that the document has the identity fields we need to keep working
 * with it. Throws a descriptive error otherwise — easier to diagnose than the
 * cascade of `Cannot read properties of undefined` we'd get from an `!`.
 */
function ensureIdentified(
  doc: { id?: string | null; collectionId?: string | null; revision?: number } | null,
  context: string
): IdentifiedDocument {
  if (!doc || !doc.id || !doc.collectionId) {
    throw new Error(`${context}: API response is missing id or collectionId`);
  }
  return { id: doc.id, collectionId: doc.collectionId, revision: doc.revision };
}

async function findAvailableTitle(
  api: SyncEnv['api'],
  baseTitle: string,
  collectionId: string,
  parentDocumentId?: string
): Promise<string> {
  const MAX_ATTEMPTS = 50;
  let counter = 1;
  let candidate = `${baseTitle}-${counter}`;
  while (
    counter <= MAX_ATTEMPTS &&
    (await api.searchDocumentByTitle(candidate, collectionId, parentDocumentId))
  ) {
    counter++;
    candidate = `${baseTitle}-${counter}`;
  }
  return candidate;
}

/**
 * Sync a single document. Used for one-file push and as the inner step for folder sync.
 */
export async function syncDocument(
  options: SyncOptions,
  env: SyncEnv,
  fd: { path: string; basename: string },
  parentDocumentId?: string
): Promise<SyncDocumentResult | null> {
  const rawContent = await env.readFile(fd);
  const meta = getOrimoraMeta(rawContent);
  // Flat `tags:` frontmatter → Orimora tags. undefined = no `tags:` key (leave
  // tags untouched); [] = present-but-empty (clear). Only the primary create/
  // update carries them; the image re-upload update leaves them untouched.
  const fmTags = parseFrontmatterTags(rawContent);
  const wikiResolver = env.getWikiResolver();
  const { markdown, imageRefs } = convertContentToOrimoraMarkdown(
    rawContent,
    {
      removeToc: options.removeToc,
      orimoraUrl: options.orimoraUrl,
      preserveUnresolved: options.preserveUnresolved,
      metadataBlock: options.metadataBlock,
    },
    fd.basename,
    fd.path,
    wikiResolver
  );

  const collectionId = options.collectionId;
  let knownDoc = meta.orimora_id ? await env.api.getDocument(meta.orimora_id) : null;
  if (knownDoc && knownDoc.collectionId !== collectionId) {
    knownDoc = null;
  }
  const duplicate = knownDoc
    ? ensureIdentified(knownDoc, 'Existing document')
    : ((await env.api.searchDocumentByTitle(fd.basename, collectionId, parentDocumentId)) ?? null);

  let identified: IdentifiedDocument;
  let action: 'created' | 'updated';
  let resolution: ConflictResolution = 'overwrite';

  if (duplicate) {
    const dupId = ensureIdentified(duplicate, 'Duplicate document');

    if (env.resolveConflict) {
      resolution = await env.resolveConflict(fd.basename);
      if (resolution === 'cancel') return null;
    } else {
      resolution = options.folderConflictStrategy;
    }

    if (resolution === 'overwrite') {
      const updated = await env.api.updateDocument({
        id: dupId.id,
        title: fd.basename,
        text: markdown,
        publish: true,
        tags: fmTags,
      });
      if (!updated) throw new Error(`Update failed for "${fd.basename}"`);
      // Use the UPDATE response (post-write) so the recorded revision is the
      // new one, not the stale pre-update value from the conflict lookup.
      identified = ensureIdentified(updated, 'Update result');
      action = 'updated';
    } else {
      const uniqueTitle = await findAvailableTitle(
        env.api,
        fd.basename,
        collectionId,
        parentDocumentId
      );
      const created = await env.api.createDocument({
        title: uniqueTitle,
        text: markdown,
        collectionId,
        publish: true,
        parentDocumentId,
        tags: fmTags,
      });
      identified = ensureIdentified(created, `Create failed for "${uniqueTitle}"`);
      action = 'created';
    }
  } else {
    const created = await env.api.createDocument({
      title: fd.basename,
      text: markdown,
      collectionId,
      publish: true,
      parentDocumentId,
      tags: fmTags,
    });
    identified = ensureIdentified(created, `Create failed for "${fd.basename}"`);
    action = 'created';
  }

  let finalMarkdown = markdown;
  let imagesUploaded = 0;
  if (imageRefs.length > 0) {
    for (const ref of imageRefs) {
      const resolved = env.resolveImage(fd, ref);
      if (!resolved) {
        finalMarkdown = finalMarkdown.replace(
          ref.placeholder,
          `*(Image not found: ${ref.imageName})*`
        );
        continue;
      }
      const bytes = await env.readImageBytes(resolved.pathOrKey);
      const attachment = await env.api.createAttachment({
        name: resolved.fileName,
        contentType: resolved.contentType,
        size: bytes.byteLength,
        documentId: identified.id,
      });
      if (!attachment?.uploadUrl || !attachment.form) {
        finalMarkdown = finalMarkdown.replace(
          ref.placeholder,
          `*(Upload failed: ${resolved.fileName})*`
        );
        continue;
      }
      const publicUrl = await env.api.uploadAttachmentToStorage(
        attachment.uploadUrl,
        attachment.form,
        bytes,
        resolved.contentType
      );
      if (publicUrl) {
        const alt = resolved.fileName.replace(/\.[^.]+$/, '');
        finalMarkdown = finalMarkdown.replace(ref.placeholder, `![${alt}](${publicUrl})`);
        imagesUploaded++;
      } else {
        finalMarkdown = finalMarkdown.replace(
          ref.placeholder,
          `*(Upload failed: ${resolved.fileName})*`
        );
      }
    }
    const reuploaded = await env.api.updateDocument({
      id: identified.id,
      title: fd.basename,
      text: finalMarkdown,
      publish: true,
    });
    // The image re-write bumps the revision again — record the latest.
    if (reuploaded?.revision !== undefined) identified.revision = reuploaded.revision;
  }

  await env.writeFrontmatter(fd, identified.id, identified.collectionId, identified.revision);

  const imageStats =
    imageRefs.length > 0 ? { uploaded: imagesUploaded, total: imageRefs.length } : undefined;

  return {
    documentId: identified.id,
    collectionId: identified.collectionId,
    action,
    imageStats,
    finalMarkdown,
  };
}

/**
 * Sync a full folder: build tree from listed files, then sync each document in order.
 */
export async function syncFolder(
  options: SyncOptions,
  env: SyncEnv,
  rootPath: string
): Promise<SyncResult> {
  const files = await env.listMarkdownFiles(rootPath);
  if (files.length === 0) {
    env.onProgress?.('No markdown files found.');
    return { success: 0, failed: 0, total: 0 };
  }

  env.onProgress?.(`Found ${files.length} markdown file(s)`);
  env.onProgress?.(`Index as folder: ${options.indexAsFolder}`);

  const relativePaths = files.map((f) => f.relativePath ?? f.path);
  const tree = buildDocumentTree(relativePaths, {
    indexAsFolder: options.indexAsFolder,
  });

  const contentMap = new Map<string, string>();
  for (const fd of files) {
    const key = fd.relativePath ?? fd.path;
    contentMap.set(key, await env.readFile(fd));
  }
  const filesWithContent = files.map((fd) => {
    const key = fd.relativePath ?? fd.path;
    const content = contentMap.get(key);
    if (content === undefined) {
      throw new Error(`Internal error: missing content for ${key}`);
    }
    return { path: key, content };
  });
  const wikiResolver = env.getWikiResolver(filesWithContent);

  const fdByRelativePath = new Map<string, (typeof files)[0]>();
  for (const fd of files) {
    fdByRelativePath.set(fd.relativePath ?? fd.path, fd);
  }

  const result: SyncResult = { success: 0, failed: 0, total: files.length };

  const pass1Options: SyncOptions = { ...options, preserveUnresolved: true };
  const envWithResolver: SyncEnv = {
    ...env,
    getWikiResolver: () => wikiResolver,
  };

  const syncedDocs: { title: string; documentId: string; finalMarkdown: string }[] = [];

  /** Counts the document-bearing nodes in a subtree (for accurate skip reporting). */
  function countDescendantDocs(n: DocNode): number {
    let total = 0;
    for (const child of n.children) {
      if (child.filePath) total++;
      total += countDescendantDocs(child);
    }
    return total;
  }

  async function syncNode(
    node: DocNode,
    parentDocumentId: string | undefined,
    depth: number
  ): Promise<void> {
    const indent = '  '.repeat(depth);
    const prefix = node.isFolder ? '[D] ' : '';
    let nextParentId = parentDocumentId;

    if (node.filePath) {
      const fd = fdByRelativePath.get(node.filePath);
      if (fd) {
        const effectiveFd = node.isFolder ? { ...fd, basename: node.title } : fd;
        try {
          const res = await syncDocument(
            pass1Options,
            envWithResolver,
            effectiveFd,
            parentDocumentId
          );
          if (res) {
            nextParentId = res.documentId;
            result.success++;
            if (res.finalMarkdown) {
              syncedDocs.push({
                title: effectiveFd.basename,
                documentId: res.documentId,
                finalMarkdown: res.finalMarkdown,
              });
            }
            let detail: string = res.action;
            if (res.imageStats) {
              detail += ` (${res.imageStats.uploaded}/${res.imageStats.total} images)`;
            }
            env.onProgress?.(`${indent}${prefix}${node.title}… ${detail} ✓`);
          }
        } catch (e) {
          result.failed++;
          const msg = getErrorMessage(e);
          env.onProgress?.(`${indent}${prefix}${node.title}… ✗ ${msg}`);
          logger.error(`Failed to push "${fd.path}"`, e);
        }
      }
    } else if (node.isFolder && node.children.length > 0) {
      try {
        const existing = await env.api.searchDocumentByTitle(
          node.title,
          options.collectionId,
          parentDocumentId
        );
        if (existing?.id) {
          nextParentId = existing.id;
          env.onProgress?.(`${indent}${prefix}${node.title}… exists ✓`);
        } else {
          const created = await env.api.createDocument({
            title: node.title,
            text: '',
            collectionId: options.collectionId,
            publish: true,
            parentDocumentId,
          });
          if (created?.id) {
            nextParentId = created.id;
            env.onProgress?.(`${indent}${prefix}${node.title}… created ✓`);
          }
        }
      } catch (e) {
        const msg = getErrorMessage(e);
        env.onProgress?.(`${indent}${prefix}${node.title}… ✗ ${msg}`);
        logger.error(`Failed to create folder "${node.title}"`, e);
      }
    }

    // A2 fail-fast-parent: if this node has children, they need THIS node's
    // Orimora document as their parent. When we did not establish one
    // (`nextParentId` is still the incoming parent — create/find failed or was
    // rate-limited), recursing would silently re-parent the whole subtree onto
    // the grandparent (broken hierarchy). Skip it instead and count the loss so
    // the failure is visible rather than producing a misplaced tree.
    if (node.children.length > 0 && nextParentId === parentDocumentId) {
      const lost = countDescendantDocs(node);
      if (lost > 0) result.failed += lost;
      env.onProgress?.(
        `${indent}${prefix}${node.title}… ✗ parent not created — skipping ${lost} descendant doc(s)`
      );
      logger.error(
        `Skipping subtree of "${node.title}" — parent document was not established (would otherwise re-parent onto the grandparent)`
      );
      return;
    }

    for (const child of node.children) {
      await syncNode(child, nextParentId, depth + 1);
    }
  }

  for (const root of tree) {
    await syncNode(root, undefined, 0);
  }

  // Pass 2: resolve any %%WIKILINK[target|display]%% markers left from pass 1.
  // Build a complete resolver that includes all newly created documents.
  const MARKER_RE = /%%WIKILINK\[/;
  const docsWithMarkers = syncedDocs.filter((d) => MARKER_RE.test(d.finalMarkdown));

  if (docsWithMarkers.length > 0) {
    const completeMap = new Map<string, string>();
    for (const d of syncedDocs) {
      completeMap.set(d.title, d.documentId);
    }
    const completeResolver = (target: string) =>
      wikiResolver(target) ?? completeMap.get(target) ?? null;

    env.onProgress?.('Resolving cross-references…');
    for (const doc of docsWithMarkers) {
      const resolved = resolveWikiLinkMarkers(
        doc.finalMarkdown,
        completeResolver,
        options.orimoraUrl
      );
      if (resolved !== doc.finalMarkdown) {
        try {
          await env.api.updateDocument({
            id: doc.documentId,
            title: doc.title,
            text: resolved,
            publish: true,
          });
          env.onProgress?.(`  ${doc.title}… links updated ✓`);
        } catch (e) {
          const msg = getErrorMessage(e);
          env.onProgress?.(`  ${doc.title}… link update ✗ ${msg}`);
        }
      }
    }
  }

  return result;
}
