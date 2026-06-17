import { App, Modal, Notice, Setting } from 'obsidian';
import type { Collection } from '../orimora-client';

export interface PullJob {
  collectionId: string;
  collectionName: string;
  pullFolder: string;
}

/**
 * Opens the pull picker modal and returns the selected PullJobs, or null if cancelled.
 */
export function pickPullJobs(
  app: App,
  collections: Collection[],
  defaultFolder: string
): Promise<PullJob[] | null> {
  return new Promise((resolve) => {
    new PullPickerModal(app, collections, defaultFolder, resolve).open();
  });
}

/**
 * Scans the Obsidian metadata cache (no I/O) to find the vault folder
 * where files for each collection are stored.
 *
 * Returns a map: collectionId → vault-relative folder path.
 */
function detectFoldersFromCache(app: App): Map<string, string> {
  const map = new Map<string, string>();
  for (const file of app.vault.getFiles()) {
    if (file.extension !== 'md') continue;
    const fm = app.metadataCache.getCache(file.path)?.frontmatter;
    const colId = fm?.orimora_collection_id as string | undefined;
    if (colId && !map.has(colId)) {
      map.set(colId, file.parent?.path ?? '');
    }
  }
  return map;
}

interface JobState {
  enabled: boolean;
  folder: string;
  name: string;
}

class PullPickerModal extends Modal {
  private jobs: Map<string, JobState> = new Map();
  private resolve: (jobs: PullJob[] | null) => void;

  constructor(
    app: App,
    collections: Collection[],
    defaultFolder: string,
    resolve: (jobs: PullJob[] | null) => void
  ) {
    super(app);
    this.resolve = resolve;

    const detected = detectFoldersFromCache(app);

    for (const col of collections) {
      const id = col.id ?? '';
      if (!id) continue;
      this.jobs.set(id, {
        enabled: true,
        folder: detected.get(id) ?? defaultFolder,
        name: col.name ?? id,
      });
    }
  }

  override onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    this.titleEl.setText('Pull from Orimora');

    if (this.jobs.size === 0) {
      contentEl.createEl('p', {
        text: 'No collections available. Connect and load collections in plugin settings first.',
        cls: 'setting-item-description',
      });
      new Setting(contentEl).addButton((btn) =>
        btn.setButtonText('Close').onClick(() => {
          this.resolve(null);
          this.close();
        })
      );
      return;
    }

    contentEl.createEl('p', {
      text: 'Select collections to pull. The folder path shows where files will be written — auto-detected from existing synced files or the default pull folder from settings.',
      cls: 'setting-item-description',
    });

    for (const [id, job] of this.jobs) {
      const setting = new Setting(contentEl)
        .setName(job.name)
        .setDesc(`Folder: ${job.folder || '(vault root)'}`)
        .addToggle((toggle) => {
          toggle.setValue(job.enabled);
          toggle.onChange((v) => {
            const j = this.jobs.get(id);
            if (j) j.enabled = v;
          });
        })
        .addText((text) => {
          text
            .setPlaceholder('Orimora')
            .setValue(job.folder)
            .onChange((v) => {
              const j = this.jobs.get(id);
              if (j) {
                j.folder = v.trim().replace(/\/$/, '');
                setting.setDesc(`Folder: ${j.folder || '(vault root)'}`);
              }
            });
          text.inputEl.style.width = '180px';
        });
    }

    contentEl.createEl('hr');

    new Setting(contentEl)
      .addButton((btn) =>
        btn
          .setButtonText('Pull selected')
          .setCta()
          .onClick(() => {
            const selected: PullJob[] = [];
            for (const [id, job] of this.jobs) {
              if (!job.enabled) continue;
              if (!job.folder.trim() && job.folder !== '') {
                new Notice(`Orimora: Folder path for "${job.name}" is required.`);
                return;
              }
              selected.push({
                collectionId: id,
                collectionName: job.name,
                pullFolder: job.folder,
              });
            }
            if (selected.length === 0) {
              new Notice('Orimora: No collections selected.');
              return;
            }
            this.resolve(selected);
            this.close();
          })
      )
      .addButton((btn) =>
        btn.setButtonText('Cancel').onClick(() => {
          this.resolve(null);
          this.close();
        })
      );

    this.scope.register([], 'Escape', () => {
      this.resolve(null);
      this.close();
    });
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
