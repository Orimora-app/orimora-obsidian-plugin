import { App, Notice, TFile, TFolder } from 'obsidian';
import { OrimoraClient } from './orimora-client';
import { LossyMarkdownReplaceError } from './orimora-api/api-base';
import { OrimoraSettings } from './settings';
import { syncDocument, syncFolder } from './sync';
import type { SyncOptions } from './sync';
import { createObsidianSyncEnv, buildWikiLinkResolver } from './adapters/obsidian';
import { resolveConflict, resolveFolderConflictStrategy } from './plugin-ui/conflict-modal';
import { SyncLogNotice } from './plugin-ui/sync-log-notice';
import { getErrorMessage } from './utils/errors';
import { logger } from './utils/logger';
import { t } from './i18n';

export class PushEngine {
  private app: App;
  private client: OrimoraClient;
  private settings: OrimoraSettings;

  constructor(app: App, client: OrimoraClient, settings: OrimoraSettings) {
    this.app = app;
    this.client = client;
    this.settings = settings;
  }

  private buildOptions(
    collectionId: string,
    folderConflictStrategy: 'overwrite' | 'duplicate'
  ): SyncOptions {
    return {
      orimoraUrl: this.settings.orimoraUrl,
      apiKey: this.settings.apiKey,
      collectionId,
      removeToc: this.settings.removeToc,
      indexAsFolder: true,
      folderConflictStrategy,
      metadataBlock: this.settings.includeMetadataBlock,
    };
  }

  async pushFile(file: TFile, collectionId?: string): Promise<void> {
    if (!this.validateConfig()) return;

    const targetCollection = collectionId ?? this.settings.targetCollectionId;
    const notice = new Notice(t('push.pushing', { name: file.basename }), 0);

    try {
      const options = this.buildOptions(targetCollection, 'overwrite');
      const env = createObsidianSyncEnv({
        app: this.app,
        api: this.client,
        getWikiResolverForSingleFile: () => buildWikiLinkResolver(this.app),
        resolveConflict: (title) => resolveConflict(this.app, title),
        onProgress: (msg) => {
          notice.setMessage(msg);
        },
      });

      const fd = { path: file.path, basename: file.basename, _file: file };
      const result = await syncDocument(options, env, fd);

      notice.hide();
      if (result) {
        new Notice(t('push.ok', { name: file.basename }), 5000);
      }
    } catch (e) {
      notice.hide();
      if (e instanceof LossyMarkdownReplaceError) {
        // Not a failure to fix by retrying — the server protected content that
        // a Markdown push cannot carry.
        new Notice(t('push.lossyBlocked', { types: e.types.join(', ') }), 12000);
      } else {
        new Notice(t('push.failed', { msg: getErrorMessage(e) }), 8000);
      }
      logger.error('pushFile error', e);
    }
  }

  async pushFolder(folder: TFolder, collectionId?: string): Promise<void> {
    if (!this.validateConfig()) return;

    const targetCollection = collectionId ?? this.settings.targetCollectionId;
    const folderStrategy = await resolveFolderConflictStrategy(this.app);
    if (folderStrategy === 'cancel') return;

    const log = new SyncLogNotice(t('push.folderHeading', { name: folder.name }));

    const options = this.buildOptions(targetCollection, folderStrategy);
    const env = createObsidianSyncEnv({
      app: this.app,
      api: this.client,
      onProgress: (msg) => log.appendLine(msg),
    });

    try {
      const result = await syncFolder(options, env, folder.path);
      const ok = result.failed === 0;
      const summary = ok
        ? t('push.summaryOk', { count: result.success })
        : t('push.summaryMixed', { success: result.success, failed: result.failed });
      log.finish(summary, ok);
    } catch (e) {
      log.finish(t('push.failed', { msg: getErrorMessage(e) }), false);
      logger.error('pushFolder error', e);
    }
  }

  private validateConfig(): boolean {
    if (!this.settings.orimoraUrl || !this.settings.apiKey) {
      new Notice(t('notice.configureUrlKey'));
      return false;
    }
    return true;
  }
}
