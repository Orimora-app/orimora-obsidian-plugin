import { App, DropdownComponent, Notice, PluginSettingTab, Setting } from 'obsidian';
import type OrimoraPlugin from './main';
import type { Collection } from '../orimora-client';
import { getSecretStore, describeApiKeyStorage } from '../settings';
import { httpWarningFor } from '../utils/url-validation';

export class OrimoraSettingTab extends PluginSettingTab {
  plugin: OrimoraPlugin;
  private collectionDropdown: DropdownComponent | null = null;
  private pullCollectionDropdown: DropdownComponent | null = null;

  constructor(app: App, plugin: OrimoraPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  override display(): void {
    const { containerEl } = this;
    containerEl.empty();
    this.collectionDropdown = null;
    this.pullCollectionDropdown = null;

    const storage = describeApiKeyStorage(getSecretStore(this.app));
    const secure = storage.mode !== 'plaintext';
    const securityNotice = containerEl.createEl('div', { cls: 'callout' });
    securityNotice.style.cssText = secure
      ? 'background:var(--background-modifier-success-hover, var(--background-modifier-success));border-left:3px solid var(--color-green);padding:8px 12px;margin-bottom:16px;border-radius:4px;font-size:0.85em;'
      : 'background:var(--background-modifier-error-hover);border-left:3px solid var(--color-orange);padding:8px 12px;margin-bottom:16px;border-radius:4px;font-size:0.85em;';
    securityNotice.createEl('strong', {
      text: secure
        ? storage.mode === 'native'
          ? 'API key in secret storage: '
          : 'API key is encrypted: '
        : 'Security notice: ',
    });
    securityNotice.appendText(storage.message);

    const httpWarningEl = containerEl.createEl('div');
    httpWarningEl.style.cssText =
      'background:var(--background-modifier-error-hover);border-left:3px solid var(--color-red);padding:8px 12px;margin-bottom:16px;border-radius:4px;font-size:0.85em;display:none;';

    const updateHttpWarning = (url: string) => {
      const message = httpWarningFor(url);
      if (message) {
        httpWarningEl.empty();
        httpWarningEl.createEl('strong', { text: 'Insecure connection: ' });
        httpWarningEl.appendText(message);
        httpWarningEl.style.display = '';
      } else {
        httpWarningEl.style.display = 'none';
      }
    };
    updateHttpWarning(this.plugin.settings.orimoraUrl);

    new Setting(containerEl)
      .setName('Orimora URL')
      .setDesc(
        'Origin of your Orimora deployment (same as in the browser), e.g. https://wiki.example.com'
      )
      .addText((text) =>
        text
          .setPlaceholder('https://wiki.example.com')
          .setValue(this.plugin.settings.orimoraUrl)
          .onChange(async (value) => {
            const raw = value.trim().replace(/\/$/, '');
            try {
              this.plugin.settings.orimoraUrl = new URL(raw).origin;
            } catch {
              this.plugin.settings.orimoraUrl = raw;
            }
            updateHttpWarning(this.plugin.settings.orimoraUrl);
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('API key')
      .setDesc('Orimora API key (Settings → Developers); prefix kb_')
      .addText((text) => {
        text
          .setPlaceholder('kb_…')
          .setValue(this.plugin.settings.apiKey)
          .onChange(async (value) => {
            this.plugin.settings.apiKey = value.trim();
            await this.plugin.saveSettings();
          });
        text.inputEl.type = 'password';
      });

    new Setting(containerEl)
      .setName('Test connection')
      .setDesc('Verify API key and load collections')
      .addButton((btn) =>
        btn
          .setButtonText('Connect')
          .setCta()
          .onClick(async () => {
            btn.setButtonText('Checking…');
            btn.setDisabled(true);
            const ok = await this.plugin.client.validateAuth();
            btn.setDisabled(false);
            if (ok) {
              btn.setButtonText('✓ Connected');
              await this.loadCollections();
            } else {
              btn.setButtonText('✗ Failed');
              new Notice('Connection failed. Check URL and API key.');
            }
          })
      );

    new Setting(containerEl)
      .setName('Default Collection')
      .setDesc('Documents will be pushed to this collection by default')
      .addDropdown((dropdown) => {
        this.collectionDropdown = dropdown;
        dropdown.addOption('', '— Connect first —');
        if (this.plugin.settings.targetCollectionId) {
          dropdown.addOption(
            this.plugin.settings.targetCollectionId,
            this.plugin.settings.targetCollectionName || this.plugin.settings.targetCollectionId
          );
          dropdown.setValue(this.plugin.settings.targetCollectionId);
        }
        // Populate from cache if already loaded
        this.populateCollectionDropdown(dropdown, this.plugin.settings.targetCollectionId);
        dropdown.onChange(async (value) => {
          const selected = this.plugin.cachedCollections.find((c) => c.id === value);
          this.plugin.settings.targetCollectionId = value;
          this.plugin.settings.targetCollectionName = selected?.name ?? '';
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('Remove table of contents')
      .setDesc('Strip TOC blocks (lists of [[#section]] links) before pushing')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.removeToc).onChange(async (value) => {
          this.plugin.settings.removeToc = value;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName('Sync frontmatter as a metadata block')
      .setDesc(
        'Project non-tag frontmatter into a "## Metadaten" table (with verweise as links) at the top of the document on push, and strip it again on pull. When off, frontmatter is dropped on push.'
      )
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.includeMetadataBlock).onChange(async (value) => {
          this.plugin.settings.includeMetadataBlock = value;
          await this.plugin.saveSettings();
        })
      );

    // ── Pull ─────────────────────────────────────────────────────────────────
    containerEl.createEl('h3', { text: 'Pull from Orimora' });
    containerEl.createEl('p', {
      text: 'Two pull modes are available. Incremental pull fetches only documents changed since the last sync — ideal for daily use. Full ZIP snapshot downloads the entire collection and overwrites all local files — useful for first-time setup or after bulk changes.',
      cls: 'setting-item-description',
    });

    new Setting(containerEl)
      .setName('Pull folder')
      .setDesc('Vault-relative folder path where pulled documents are stored (created if missing)')
      .addText((text) =>
        text
          .setPlaceholder('Orimora')
          .setValue(this.plugin.settings.pullFolder)
          .onChange(async (value) => {
            this.plugin.settings.pullFolder = value.trim().replace(/\/$/, '');
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('Pull collection')
      .setDesc('Collection to pull from. Defaults to the Push default collection if left empty.')
      .addDropdown((dropdown) => {
        this.pullCollectionDropdown = dropdown;
        dropdown.addOption('', '— same as Push collection —');
        // Populate from cache if already loaded, otherwise show saved ID as fallback
        if (!this.populateCollectionDropdown(dropdown, this.plugin.settings.pullCollectionId)) {
          if (this.plugin.settings.pullCollectionId) {
            dropdown.addOption(
              this.plugin.settings.pullCollectionId,
              `ID: ${this.plugin.settings.pullCollectionId.slice(0, 8)}… (connect to load names)`
            );
          }
        }
        dropdown.setValue(this.plugin.settings.pullCollectionId);
        dropdown.onChange(async (value) => {
          this.plugin.settings.pullCollectionId = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('Incremental pull (recommended)')
      .setDesc(
        'Fetch only documents changed since the last sync. Falls back to full ZIP on first run.'
      )
      .addButton((btn) =>
        btn
          .setButtonText('Pull changes')
          .setCta()
          .onClick(async () => {
            btn.setDisabled(true);
            btn.setButtonText('Pulling…');
            await this.plugin.pullCollection('selective');
            btn.setDisabled(false);
            btn.setButtonText('Pull changes');
          })
      );

    new Setting(containerEl)
      .setName('Full ZIP snapshot')
      .setDesc('Download the complete collection and overwrite all local files.')
      .addButton((btn) =>
        btn.setButtonText('Full pull').onClick(async () => {
          btn.setDisabled(true);
          btn.setButtonText('Pulling…');
          await this.plugin.pullCollection('zip');
          btn.setDisabled(false);
          btn.setButtonText('Full pull');
        })
      );
  }

  /**
   * Populates a dropdown with cached collections.
   * Returns true if any collections were added (cache was populated).
   */
  private populateCollectionDropdown(dropdown: DropdownComponent, selectedId: string): boolean {
    const collections = this.plugin.cachedCollections;
    if (collections.length === 0) return false;
    const selectEl = dropdown.selectEl;
    // Clear existing options except the first placeholder
    while (selectEl.options.length > 1) selectEl.remove(1);
    for (const col of collections) {
      if (!col.id) continue;
      const opt = document.createElement('option');
      opt.value = col.id;
      opt.text = col.name ?? col.id;
      opt.selected = col.id === selectedId;
      selectEl.appendChild(opt);
    }
    return true;
  }

  async loadCollections(): Promise<void> {
    await this.plugin.refreshCollections();
    const collections = this.plugin.cachedCollections;

    if (collections.length === 0) {
      new Notice('Could not load collections.');
      return;
    }

    // Update Default Collection dropdown
    if (this.collectionDropdown) {
      this.populateCollectionDropdown(
        this.collectionDropdown,
        this.plugin.settings.targetCollectionId
      );
      this.collectionDropdown.onChange(async (value) => {
        const selected = collections.find((c: Collection) => c.id === value);
        this.plugin.settings.targetCollectionId = value;
        this.plugin.settings.targetCollectionName = selected?.name ?? '';
        await this.plugin.saveSettings();
      });
    }

    // Update Pull collection dropdown
    if (this.pullCollectionDropdown) {
      this.populateCollectionDropdown(
        this.pullCollectionDropdown,
        this.plugin.settings.pullCollectionId
      );
    }

    new Notice(`${collections.length} collection(s) loaded.`);
  }
}
