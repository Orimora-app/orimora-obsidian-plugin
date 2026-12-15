import { Menu, Notice, Plugin, TFile, TFolder } from 'obsidian';
import { OrimoraClient } from '../orimora-client';
import type { Collection } from '../orimora-client';
import { PushEngine } from '../push-engine';
import { pullCollectionZip, pullCollectionSelective } from '../pull-engine';
import {
  DEFAULT_SETTINGS,
  OrimoraSettings,
  getSecretStore,
  loadSettingsWithSecretStore,
  serialiseSettingsWithSecretStore,
} from '../settings';
import { OrimoraSettingTab } from './setting-tab';
import { pickCollection } from './collection-picker-modal';
import { pickPullJobs } from './pull-picker-modal';
import { driftStateForFile, type DriftState } from '../sync/drift';
import { logger } from '../utils/logger';
import { t } from '../i18n';

export default class OrimoraPlugin extends Plugin {
  override settings: OrimoraSettings = DEFAULT_SETTINGS;
  client!: OrimoraClient;
  cachedCollections: Collection[] = [];
  private engine!: PushEngine;
  private driftStatusEl: HTMLElement | null = null;
  private driftTimer: number | null = null;

  override async onload(): Promise<void> {
    await this.loadSettings();
    this.rebuildClient();

    this.addSettingTab(new OrimoraSettingTab(this.app, this));

    if (this.settings.orimoraUrl && this.settings.apiKey) {
      void this.refreshCollections();
    }

    this.addCommand({
      id: 'push-active-file',
      name: t('cmd.pushActiveFile'),
      checkCallback: (checking: boolean) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== 'md') return false;
        if (!checking) {
          void this.pushFileWithPicker(file);
        }
        return true;
      },
    });

    this.addCommand({
      id: 'push-folder',
      name: t('cmd.pushFolder'),
      callback: () => {
        const file = this.app.workspace.getActiveFile();
        if (!file) return;
        const folder = file.parent;
        if (folder instanceof TFolder) {
          void this.pushFolderWithPicker(folder);
        }
      },
    });

    this.addCommand({
      id: 'pull-collection',
      name: t('cmd.pullZip'),
      callback: () => void this.pullCollection('zip'),
    });

    this.addCommand({
      id: 'pull-selective',
      name: t('cmd.pullSelective'),
      callback: () => void this.pullCollection('selective'),
    });

    this.addCommand({
      id: 'pull-with-picker',
      name: t('cmd.pullPicker'),
      callback: () => void this.pullWithPicker(),
    });

    // Ribbon: opens folder picker; uses incremental pull per collection
    this.addRibbonIcon('download', t('cmd.pullPicker'), () => void this.pullWithPicker());

    this.registerEvent(
      this.app.workspace.on('file-menu', (menu: Menu, abstractFile) => {
        if (abstractFile instanceof TFile && abstractFile.extension === 'md') {
          menu.addItem((item) => {
            item
              .setTitle(t('menu.pushFile'))
              .setIcon('upload')
              .onClick(() => void this.pushFileWithPicker(abstractFile));
          });
        }

        if (abstractFile instanceof TFolder) {
          menu.addItem((item) => {
            item
              .setTitle(t('menu.pushFolder'))
              .setIcon('folder-up')
              .onClick(() => void this.pushFolderWithPicker(abstractFile));
          });
        }
      })
    );

    // (b) Passive drift indicator: shows whether the active note's Orimora
    // counterpart is newer than the local copy. Re-checks on note switch
    // (debounced) and via a command; click runs an incremental pull.
    this.driftStatusEl = this.addStatusBarItem();
    this.driftStatusEl.addClass('orimora-drift-status');
    this.registerDomEvent(this.driftStatusEl, 'click', () => void this.pullCollection('selective'));
    this.register(() => this.clearDriftTimer());
    this.setDriftStatus('not-linked');

    this.addCommand({
      id: 'check-sync-state',
      name: t('cmd.checkSyncState'),
      callback: () => this.scheduleDriftCheck(0),
    });

    this.registerEvent(
      this.app.workspace.on('active-leaf-change', () => this.scheduleDriftCheck())
    );
    this.registerEvent(this.app.workspace.on('file-open', () => this.scheduleDriftCheck()));
    this.app.workspace.onLayoutReady(() => this.scheduleDriftCheck());
  }

  /** Debounced trigger for the active-note drift check. */
  private scheduleDriftCheck(delayMs = 400): void {
    this.clearDriftTimer();
    this.driftTimer = window.setTimeout(() => {
      this.driftTimer = null;
      void this.refreshDriftStatus();
    }, delayMs);
  }

  private clearDriftTimer(): void {
    if (this.driftTimer === null) return;
    window.clearTimeout(this.driftTimer);
    this.driftTimer = null;
  }

  /** Fetches the active note's remote state and updates the status bar. */
  private async refreshDriftStatus(): Promise<void> {
    if (!this.driftStatusEl) return;
    const file = this.app.workspace.getActiveFile();
    if (!file || file.extension !== 'md' || !this.settings.orimoraUrl || !this.settings.apiKey) {
      this.setDriftStatus('not-linked');
      return;
    }
    this.setDriftStatus('checking');
    try {
      const state = await driftStateForFile(this.app, this.client, file);
      this.setDriftStatus(state);
    } catch {
      this.setDriftStatus('error');
    }
  }

  private setDriftStatus(state: DriftState | 'checking'): void {
    const el = this.driftStatusEl;
    if (!el) return;
    const map: Record<string, { text: string; title: string; show: boolean }> = {
      'not-linked': { text: '', title: '', show: false },
      checking: { text: t('drift.checking.text'), title: t('drift.checking.title'), show: true },
      'in-sync': { text: t('drift.inSync.text'), title: t('drift.inSync.title'), show: true },
      behind: {
        text: t('drift.behind.text'),
        title: t('drift.behind.title'),
        show: true,
      },
      error: {
        text: t('drift.error.text'),
        title: t('drift.error.title'),
        show: true,
      },
    };
    const cfg = map[state] ?? map['not-linked'];
    el.setText(cfg.text);
    el.setAttribute('aria-label', cfg.title);
    el.title = cfg.title;
    el.toggle(cfg.show);
  }

  async pushFileWithPicker(file: TFile): Promise<void> {
    const collectionId = await this.resolveCollectionId();
    if (!collectionId) return;
    void this.engine.pushFile(file, collectionId);
  }

  async pushFolderWithPicker(folder: TFolder): Promise<void> {
    const collectionId = await this.resolveCollectionId();
    if (!collectionId) return;
    void this.engine.pushFolder(folder, collectionId);
  }

  private async resolveCollectionId(): Promise<string | null> {
    if (this.settings.targetCollectionId) {
      return this.settings.targetCollectionId;
    }

    if (this.cachedCollections.length === 0) {
      await this.refreshCollections();
    }

    if (this.cachedCollections.length === 0) {
      new Notice(t('notice.noCollectionsAvailable'));
      return null;
    }

    return pickCollection(this.app, this.cachedCollections, '');
  }

  async pullCollection(mode: 'zip' | 'selective' = 'selective'): Promise<void> {
    const {
      orimoraUrl,
      apiKey,
      pullFolder,
      pullCollectionId,
      targetCollectionId,
      targetCollectionName,
    } = this.settings;

    if (!orimoraUrl || !apiKey) {
      new Notice(t('notice.setUrlKeyFirst'));
      return;
    }

    const collectionId = pullCollectionId || targetCollectionId;
    if (!collectionId) {
      new Notice(t('notice.noPullCollection'));
      return;
    }

    const folder = pullFolder || 'Orimora';
    const collectionName = targetCollectionName ?? undefined;
    const modeLabel = mode === 'zip' ? t('mode.zip') : t('mode.incremental');

    const notice = new Notice(t('pull.starting', { mode: modeLabel }), 0);
    const lines: string[] = [];

    const pullOpts = {
      pullFolder: folder,
      orimoraUrl,
      apiKey,
      collectionId,
      collectionName,
      includeMetadataBlock: this.settings.includeMetadataBlock,
    };
    const onProgress = (msg: string) => {
      lines.push(msg);
      notice.setMessage(`${t('pull.heading', { mode: modeLabel })}\n${lines.slice(-4).join('\n')}`);
    };

    try {
      const result =
        mode === 'zip'
          ? await pullCollectionZip(this.app, pullOpts, onProgress)
          : await pullCollectionSelective(
              this.app,
              { ...pullOpts, fallbackToZip: true },
              onProgress
            );

      notice.hide();

      const errors =
        result.errors.length > 0 ? t('pull.errorsSuffix', { count: result.errors.length }) : '';
      const summary = t('pull.complete', {
        mode: modeLabel,
        written: result.written,
        skipped: result.skipped,
        errors,
      });
      new Notice(summary, 6000);

      if (result.errors.length > 0) {
        logger.error('Pull errors', result.errors);
      }
    } catch (err) {
      notice.hide();
      const msg = err instanceof Error ? err.message : String(err);
      new Notice(t('pull.failed', { mode: modeLabel, msg }), 8000);
      logger.error('Pull failed', err);
    }
  }

  /** Opens the folder-picker modal and then runs an incremental pull per selected collection. */
  async pullWithPicker(): Promise<void> {
    const { orimoraUrl, apiKey, pullFolder, targetCollectionName } = this.settings;

    if (!orimoraUrl || !apiKey) {
      new Notice(t('notice.setUrlKeyFirst'));
      return;
    }

    if (this.cachedCollections.length === 0) {
      new Notice(t('notice.loadingCollections'), 2000);
      await this.refreshCollections();
    }

    if (this.cachedCollections.length === 0) {
      new Notice(t('notice.noCollectionsFound'));
      return;
    }

    const jobs = await pickPullJobs(this.app, this.cachedCollections, pullFolder || 'Orimora');
    if (!jobs || jobs.length === 0) return;

    const modeLabel = t('mode.incremental');
    const notice = new Notice(t('pull.startingMulti', { mode: modeLabel, count: jobs.length }), 0);
    const allLines: string[] = [];

    for (const job of jobs) {
      const collectionName = job.collectionName || targetCollectionName || undefined;
      const pullOpts = {
        pullFolder: job.pullFolder,
        orimoraUrl,
        apiKey,
        collectionId: job.collectionId,
        collectionName,
        includeMetadataBlock: this.settings.includeMetadataBlock,
      };

      const onProgress = (msg: string) => {
        allLines.push(msg);
        notice.setMessage(
          `${t('pull.heading', { mode: modeLabel })}\n${allLines.slice(-5).join('\n')}`
        );
      };

      try {
        const result = await pullCollectionSelective(
          this.app,
          { ...pullOpts, fallbackToZip: true },
          onProgress
        );
        const errors =
          result.errors.length > 0 ? t('pull.errorsSuffix', { count: result.errors.length }) : '';
        allLines.push(
          t('pull.lineOk', {
            name: job.collectionName,
            written: result.written,
            skipped: result.skipped,
            errors,
          })
        );
        if (result.errors.length > 0) {
          logger.error(`Pull errors for "${job.collectionName}"`, result.errors);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        allLines.push(t('pull.lineFail', { name: job.collectionName, msg }));
        logger.error(`Pull failed for "${job.collectionName}"`, err);
      }
    }

    notice.hide();
    new Notice(allLines.slice(-jobs.length).join('\n'), 8000);
  }

  async refreshCollections(): Promise<void> {
    const collections = await this.client.listCollections();
    this.cachedCollections = collections ?? [];
  }

  async loadSettings(): Promise<void> {
    const raw = await this.loadData();
    const store = getSecretStore(this.app);
    const { settings, needsResave } = loadSettingsWithSecretStore(raw, store);
    this.settings = settings;
    // One-time migration of a legacy plaintext/safeStorage key into native
    // secret storage → persist immediately so data.json drops the old key.
    if (needsResave) await this.saveSettings();
  }

  async saveSettings(): Promise<void> {
    const store = getSecretStore(this.app);
    const { storage } = serialiseSettingsWithSecretStore(this.settings, store);
    await this.saveData(storage);
    this.rebuildClient();
  }

  rebuildClient(): void {
    this.client = new OrimoraClient(this.settings.orimoraUrl, this.settings.apiKey);
    this.engine = new PushEngine(this.app, this.client, this.settings);
  }
}
