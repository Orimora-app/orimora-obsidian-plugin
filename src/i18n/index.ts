import en, { type TranslationKey } from './en';
import de from './de';

export type { TranslationKey };

const catalogues: Record<string, Partial<Record<TranslationKey, string>>> = { en, de };

/**
 * Auto-detected once at load. Obsidian stores the app language in
 * `localStorage['language']` (e.g. "de", or absent for English). We map anything
 * starting with "de" to German, everything else to the English baseline. A
 * language change in Obsidian requires an app reload anyway, so detecting once is
 * fine; the try/catch keeps it safe in non-browser contexts (tests/node).
 */
function detectLocale(): 'de' | 'en' {
  try {
    const lang =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem('language')
        : null;
    return lang?.toLowerCase().startsWith('de') ? 'de' : 'en';
  } catch {
    return 'en';
  }
}

const locale = detectLocale();

/**
 * Translate a key, with optional `{placeholder}` interpolation. Falls back to the
 * English baseline when the active locale lacks the key (can't happen for `de`,
 * which is type-checked complete, but keeps third locales safe).
 */
export function t(key: TranslationKey, vars?: Record<string, string | number>): string {
  let s: string = catalogues[locale]?.[key] ?? en[key];
  if (vars) {
    for (const name of Object.keys(vars)) {
      s = s.split(`{${name}}`).join(String(vars[name]));
    }
  }
  return s;
}
