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

export default class OrimoraPlugin extends Plugin {
  settings: OrimoraSettings = DEFAULT_SETTINGS;
  client!: OrimoraClient;
  cachedCollections: Collection[] = [];
  private engine!: PushEngine;
  private driftStatusEl: HTMLElement | null = null;
  private driftTimer: ReturnType<typeof setTimeout> | null = null;

  override async onload(): Promise<void> {
    await this.loadSettings();
    this.rebuildClient();

    this.addSettingTab(new OrimoraSettingTab(this.app, this));

    if (this.settings.orimoraUrl && this.settings.apiKey) {
      void this.refreshCollections();
    }

    this.addCommand({
      id: 'orimora-push-active-file',
      name: 'Push active file to Orimora',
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
      id: 'orimora-push-folder',
      name: 'Push folder to Orimora',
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
      id: 'orimora-pull-collection',
      name: 'Pull collection from Orimora (ZIP snapshot)',
      callback: () => void this.pullCollection('zip'),
    });

    this.addCommand({
      id: 'orimora-pull-selective',
      name: 'Pull changed documents from Orimora (incremental)',
      callback: () => void this.pullCollection('selective'),
    });

    this.addCommand({
      id: 'orimora-pull-with-picker',
      name: 'Pull from Orimora (select folders…)',
      callback: () => void this.pullWithPicker(),
    });

    // Ribbon: opens folder picker; uses incremental pull per collection
    this.addRibbonIcon(
      'download',
      'Pull from Orimora (select folders…)',
      () => void this.pullWithPicker()
    );

    this.registerEvent(
      this.app.workspace.on('file-menu', (menu: Menu, abstractFile) => {
        if (abstractFile instanceof TFile && abstractFile.extension === 'md') {
          menu.addItem((item) => {
            item
              .setTitle('Push to Orimora')
              .setIcon('upload')
              .onClick(() => void this.pushFileWithPicker(abstractFile));
          });
        }

        if (abstractFile instanceof TFolder) {
          menu.addItem((item) => {
            item
              .setTitle('Push folder to Orimora')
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
    this.driftStatusEl.style.cursor = 'pointer';
    this.driftStatusEl.addEventListener('click', () => void this.pullCollection('selective'));
    this.setDriftStatus('not-linked');

    this.addCommand({
      id: 'orimora-check-sync-state',
      name: 'Check Orimora sync state of active note',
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
    if (this.driftTimer) clearTimeout(this.driftTimer);
    this.driftTimer = setTimeout(() => void this.refreshDriftStatus(), delayMs);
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
      checking: { text: 'Orimora: …', title: 'Checking Orimora sync state…', show: true },
      'in-sync': { text: 'Orimora ✓', title: 'Up to date with Orimora', show: true },
      behind: {
        text: 'Orimora ↓ newer',
        title: 'A newer version exists on Orimora — click to pull changes',
        show: true,
      },
      error: {
        text: 'Orimora ?',
        title: 'Could not check Orimora (offline, or document not found)',
        show: true,
      },
    };
    const cfg = map[state] ?? map['not-linked'];
    el.setText(cfg.text);
    el.setAttribute('aria-label', cfg.title);
    el.title = cfg.title;
    el.style.display = cfg.show ? '' : 'none';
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
      new Notice('Orimora: No collections available. Check URL and API key.');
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
      new Notice('Orimora: Set URL and API key in Settings first.');
      return;
    }

    const collectionId = pullCollectionId || targetCollectionId;
    if (!collectionId) {
      new Notice(
        'Orimora: No collection configured for pull. Set it in Settings → Pull Collection.'
      );
      return;
    }

    const folder = pullFolder || 'Orimora';
    const collectionName = targetCollectionName ?? undefined;
    const modeLabel = mode === 'zip' ? 'ZIP snapshot' : 'incremental';

    const notice = new Notice(`Orimora: Starting ${modeLabel} pull…`, 0);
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
      notice.setMessage(`Orimora Pull (${modeLabel})\n${lines.slice(-4).join('\n')}`);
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

      const summary = `Orimora ${modeLabel} pull complete: ${result.written} written, ${result.skipped} skipped${result.errors.length ? `, ${result.errors.length} errors` : ''}.`;
      new Notice(summary, 6000);

      if (result.errors.length > 0) {
        logger.error('Pull errors', result.errors);
      }
    } catch (err) {
      notice.hide();
      const msg = err instanceof Error ? err.message : String(err);
      new Notice(`Orimora ${modeLabel} pull failed: ${msg}`, 8000);
      logger.error('Pull failed', err);
    }
  }

  /** Opens the folder-picker modal and then runs an incremental pull per selected collection. */
  async pullWithPicker(): Promise<void> {
    const { orimoraUrl, apiKey, pullFolder, targetCollectionName } = this.settings;

    if (!orimoraUrl || !apiKey) {
      new Notice('Orimora: Set URL and API key in Settings first.');
      return;
    }

    if (this.cachedCollections.length === 0) {
      new Notice('Orimora: Loading collections…', 2000);
      await this.refreshCollections();
    }

    if (this.cachedCollections.length === 0) {
      new Notice('Orimora: No collections found. Check URL and API key.');
      return;
    }

    const jobs = await pickPullJobs(this.app, this.cachedCollections, pullFolder || 'Orimora');
    if (!jobs || jobs.length === 0) return;

    const modeLabel = 'incremental';
    const notice = new Notice(
      `Orimora: Starting ${modeLabel} pull for ${jobs.length} collection(s)…`,
      0
    );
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
        notice.setMessage(`Orimora Pull (${modeLabel})\n${allLines.slice(-5).join('\n')}`);
      };

      try {
        const result = await pullCollectionSelective(
          this.app,
          { ...pullOpts, fallbackToZip: true },
          onProgress
        );
        allLines.push(
          `✓ ${job.collectionName}: ${result.written} written, ${result.skipped} skipped` +
            (result.errors.length ? `, ${result.errors.length} errors` : '')
        );
        if (result.errors.length > 0) {
          logger.error(`Pull errors for "${job.collectionName}"`, result.errors);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        allLines.push(`✗ ${job.collectionName}: ${msg}`);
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
