import { Notice } from 'obsidian';
import { t } from '../i18n';

/**
 * A Notice that accumulates log lines (like a mini console).
 * Starts expanded showing the full tree; a toggle collapses it to a single
 * status line.  A dismiss button at the bottom hides it entirely.
 * When the sync finishes a separate coloured toast always appears.
 */
export class SyncLogNotice {
  private notice: Notice;
  private logEl: HTMLElement;
  private compactEl: HTMLElement;
  private toggleBtn: HTMLAnchorElement;
  private footerEl: HTMLElement;
  private expanded = true;
  private dismissed = false;

  constructor(heading: string) {
    this.notice = new Notice('', 0);

    const el = this.notice.containerEl;
    el.empty();
    el.addClass('orimora-sync-log');

    // --- header row: title + expand/collapse toggle ---
    const headerRow = el.createEl('div', { cls: 'orimora-sync-log-header' });

    headerRow.createEl('span', { text: heading, cls: 'orimora-sync-log-title' });

    this.toggleBtn = headerRow.createEl('a', {
      text: t('log.collapse'),
      cls: 'orimora-sync-log-action',
    });
    this.toggleBtn.setAttribute('role', 'button');
    this.toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.setExpanded(!this.expanded);
    });

    // --- compact view: single latest-line (hidden by default) ---
    this.compactEl = el.createEl('div', { cls: 'orimora-sync-log-compact' });
    this.compactEl.hide();

    // --- expanded log area ---
    this.logEl = el.createEl('div', { cls: 'orimora-sync-log-lines' });

    // --- footer: dismiss button ---
    this.footerEl = el.createEl('div', { cls: 'orimora-sync-log-footer' });

    const dismissBtn = this.footerEl.createEl('a', {
      text: t('log.dismiss'),
      cls: 'orimora-sync-log-action',
    });
    dismissBtn.setAttribute('role', 'button');
    dismissBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.dismissed = true;
      this.notice.hide();
    });
  }

  appendLine(msg: string): void {
    if (this.dismissed) return;

    const line = this.logEl.createEl('div');
    line.textContent = msg;
    this.logEl.scrollTop = this.logEl.scrollHeight;

    this.compactEl.textContent = msg;
  }

  /** Hide the log notice and always show a coloured status toast. */
  finish(summary: string, success: boolean): void {
    if (!this.dismissed) {
      this.notice.hide();
    }
    const toast = new Notice(summary, 8000);
    toast.messageEl.addClass(success ? 'orimora-toast-success' : 'orimora-toast-error');
  }

  private setExpanded(expand: boolean): void {
    this.expanded = expand;
    this.logEl.toggle(expand);
    this.compactEl.toggle(!expand);
    this.toggleBtn.textContent = expand ? t('log.collapse') : t('log.expand');
  }
}
