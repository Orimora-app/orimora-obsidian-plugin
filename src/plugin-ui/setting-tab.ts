import { App, DropdownComponent, Notice, PluginSettingTab, Setting } from 'obsidian';
import type OrimoraPlugin from './main';
import type { Collection } from '../orimora-client';
import { getSecretStore, describeApiKeyStorage } from '../settings';
import { httpWarningFor } from '../utils/url-validation';
import { t } from '../i18n';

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
          ? t('sec.label.native')
          : t('sec.label.encrypted')
        : t('sec.label.notice'),
    });
    securityNotice.appendText(t(`sec.msg.${storage.mode}`));

    const httpWarningEl = containerEl.createEl('div');
    httpWarningEl.style.cssText =
      'background:var(--background-modifier-error-hover);border-left:3px solid var(--color-red);padding:8px 12px;margin-bottom:16px;border-radius:4px;font-size:0.85em;display:none;';

    const updateHttpWarning = (url: string) => {
      const message = httpWarningFor(url);
      if (message) {
        httpWarningEl.empty();
        httpWarningEl.createEl('strong', { text: t('sec.label.insecure') });
        httpWarningEl.appendText(t('warn.http'));
        httpWarningEl.style.display = '';
      } else {
        httpWarningEl.style.display = 'none';
      }
    };
    updateHttpWarning(this.plugin.settings.orimoraUrl);

    new Setting(containerEl)
      .setName(t('settings.url.name'))
      .setDesc(t('settings.url.desc'))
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
      .setName(t('settings.apiKey.name'))
      .setDesc(t('settings.apiKey.desc'))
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
      .setName(t('settings.test.name'))
      .setDesc(t('settings.test.desc'))
      .addButton((btn) =>
        btn
          .setButtonText(t('btn.connect'))
          .setCta()
          .onClick(async () => {
            btn.setButtonText(t('btn.checking'));
            btn.setDisabled(true);
            const ok = await this.plugin.client.validateAuth();
            btn.setDisabled(false);
            if (ok) {
              btn.setButtonText(t('btn.connected'));
              await this.loadCollections();
            } else {
              btn.setButtonText(t('btn.failed'));
              new Notice(t('notice.connectionFailed'));
            }
          })
      );

    new Setting(containerEl)
      .setName(t('settings.defaultCollection.name'))
      .setDesc(t('settings.defaultCollection.desc'))
      .addDropdown((dropdown) => {
        this.collectionDropdown = dropdown;
        dropdown.addOption('', t('dropdown.connectFirst'));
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
      .setName(t('settings.removeToc.name'))
      .setDesc(t('settings.removeToc.desc'))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.removeToc).onChange(async (value) => {
          this.plugin.settings.removeToc = value;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName(t('settings.metadataBlock.name'))
      .setDesc(t('settings.metadataBlock.desc'))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.includeMetadataBlock).onChange(async (value) => {
          this.plugin.settings.includeMetadataBlock = value;
          await this.plugin.saveSettings();
        })
      );

    // ── Pull ─────────────────────────────────────────────────────────────────
    containerEl.createEl('h3', { text: t('settings.pullSection.title') });
    containerEl.createEl('p', {
      text: t('settings.pullSection.desc'),
      cls: 'setting-item-description',
    });

    new Setting(containerEl)
      .setName(t('settings.pullFolder.name'))
      .setDesc(t('settings.pullFolder.desc'))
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
      .setName(t('settings.pullCollection.name'))
      .setDesc(t('settings.pullCollection.desc'))
      .addDropdown((dropdown) => {
        this.pullCollectionDropdown = dropdown;
        dropdown.addOption('', t('dropdown.sameAsPush'));
        // Populate from cache if already loaded, otherwise show saved ID as fallback
        if (!this.populateCollectionDropdown(dropdown, this.plugin.settings.pullCollectionId)) {
          if (this.plugin.settings.pullCollectionId) {
            dropdown.addOption(
              this.plugin.settings.pullCollectionId,
              t('dropdown.idFallback', { id: this.plugin.settings.pullCollectionId.slice(0, 8) })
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
      .setName(t('settings.incremental.name'))
      .setDesc(t('settings.incremental.desc'))
      .addButton((btn) =>
        btn
          .setButtonText(t('btn.pullChanges'))
          .setCta()
          .onClick(async () => {
            btn.setDisabled(true);
            btn.setButtonText(t('btn.pulling'));
            await this.plugin.pullCollection('selective');
            btn.setDisabled(false);
            btn.setButtonText(t('btn.pullChanges'));
          })
      );

    new Setting(containerEl)
      .setName(t('settings.fullZip.name'))
      .setDesc(t('settings.fullZip.desc'))
      .addButton((btn) =>
        btn.setButtonText(t('btn.fullPull')).onClick(async () => {
          btn.setDisabled(true);
          btn.setButtonText(t('btn.pulling'));
          await this.plugin.pullCollection('zip');
          btn.setDisabled(false);
          btn.setButtonText(t('btn.fullPull'));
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
      new Notice(t('notice.couldNotLoadCollections'));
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

    new Notice(t('notice.collectionsLoaded', { count: collections.length }));
  }
}
