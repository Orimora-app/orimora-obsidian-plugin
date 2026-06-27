import { App, Modal, Setting } from 'obsidian';
import type { Collection } from '../orimora-client';
import { t } from '../i18n';

export function pickCollection(
  app: App,
  collections: Collection[],
  defaultCollectionId: string
): Promise<string | null> {
  return new Promise((resolve) => {
    new CollectionPickerModal(app, collections, defaultCollectionId, resolve).open();
  });
}

class CollectionPickerModal extends Modal {
  private collections: Collection[];
  private selectedId: string;
  private resolve: (id: string | null) => void;

  constructor(
    app: App,
    collections: Collection[],
    defaultCollectionId: string,
    resolve: (id: string | null) => void
  ) {
    super(app);
    this.collections = collections;
    this.selectedId = defaultCollectionId || (collections[0]?.id ?? '');
    this.resolve = resolve;
  }

  override onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();

    this.titleEl.setText(t('picker.title'));

    new Setting(contentEl)
      .setName(t('picker.collection.name'))
      .setDesc(t('picker.collection.desc'))
      .addDropdown((dropdown) => {
        for (const col of this.collections) {
          dropdown.addOption(col.id ?? '', col.name ?? '');
        }
        dropdown.setValue(this.selectedId);
        dropdown.onChange((value) => {
          this.selectedId = value;
        });
      });

    new Setting(contentEl)
      .addButton((btn) =>
        btn
          .setButtonText(t('btn.push'))
          .setCta()
          .onClick(() => {
            this.resolve(this.selectedId);
            this.close();
          })
      )
      .addButton((btn) =>
        btn.setButtonText(t('btn.cancel')).onClick(() => {
          this.resolve(null);
          this.close();
        })
      );

    this.scope.register([], 'Enter', () => {
      this.resolve(this.selectedId);
      this.close();
    });
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
