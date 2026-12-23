import * as z from 'zod/mini';
import { logger } from './utils/logger';

export interface OrimoraSettings {
  orimoraUrl: string;
  /** Resolved API-key VALUE (in-memory). With native secret storage it is never persisted here. */
  apiKey: string;
  /** Native-secret-storage handle for the API key (persisted instead of the value). */
  apiKeySecretId: string;
  targetCollectionId: string;
  targetCollectionName: string;
  removeToc: boolean;
  /**
   * Project non-tag frontmatter into a leading `## Metadaten` block on push
   * (and strip it again on pull). When false, frontmatter is dropped (legacy).
   */
  includeMetadataBlock: boolean;
  /** Vault-relative folder where pulled documents are written (ZIP-Pull / Stufe 1). */
  pullFolder: string;
  /** Collection ID to pull from (defaults to targetCollectionId if unset). */
  pullCollectionId: string;
}

export const DEFAULT_SETTINGS: OrimoraSettings = {
  orimoraUrl: '',
  apiKey: '',
  apiKeySecretId: '',
  targetCollectionId: '',
  targetCollectionName: '',
  removeToc: false,
  includeMetadataBlock: true,
  pullFolder: 'Orimora',
  pullCollectionId: '',
};

/** Fixed handle under which the plugin stores the API key in Obsidian's secret storage. */
export const API_KEY_SECRET_ID = 'orimora-api-key';

/**
 * Minimal shape of Obsidian's native `app.secretStorage` (added in 1.11.4).
 * Declared locally so the code compiles regardless of the installed typings,
 * and so tests can inject a fake.
 */
export interface SecretStore {
  getSecret(id: string): string | null;
  setSecret(id: string, secret: string): void;
  listSecrets?(): string[];
}

/**
 * Feature-detects Obsidian's native secret storage. Returns the store when
 * available (Obsidian ≥ 1.11.4), else `null` (older Obsidian → safeStorage
 * fallback path).
 */
export function getSecretStore(
  app: { secretStorage?: unknown } | null | undefined
): SecretStore | null {
  const s = app?.secretStorage as Partial<SecretStore> | undefined;
  if (s && typeof s.getSecret === 'function' && typeof s.setSecret === 'function') {
    return s as SecretStore;
  }
  return null;
}

/**
 * Persisted settings shape — the disk format may carry an encrypted API key
 * alongside (or instead of) a plain one. New saves use only the encrypted
 * field when `safeStorage` is available; plain keys from older versions are
 * migrated transparently on load.
 */
const PersistedSettingsSchema = z.partial(
  z.looseObject({
    orimoraUrl: z._default(z.string(), ''),
    apiKey: z._default(z.string(), ''),
    apiKeyEncrypted: z.optional(z.string()),
    /** Native secret-storage handle (preferred over apiKey/apiKeyEncrypted). */
    apiKeySecretId: z.optional(z.string()),
    targetCollectionId: z._default(z.string(), ''),
    targetCollectionName: z._default(z.string(), ''),
    removeToc: z._default(z.coerce.boolean(), false),
    includeMetadataBlock: z._default(z.coerce.boolean(), true),
    pullFolder: z._default(z.string(), 'Orimora'),
    pullCollectionId: z._default(z.string(), ''),
  })
);

type PersistedSettings = z.infer<typeof PersistedSettingsSchema>;

/**
 * Loads `electron.safeStorage` lazily. Returns `null` outside Electron (tests,
 * CLI). Marked as `unknown` import path so esbuild doesn't try to bundle it —
 * `electron` is already in the externals list.
 */
function loadSafeStorage(): {
  encryptString(s: string): Buffer;
  decryptString(b: Buffer): string;
  isEncryptionAvailable(): boolean;
} | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as {
      safeStorage?: {
        encryptString(s: string): Buffer;
        decryptString(b: Buffer): string;
        isEncryptionAvailable(): boolean;
      };
    };
    return electron.safeStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Parses persisted JSON into a fully typed settings object, applying defaults
 * for missing/invalid fields and migrating an encrypted API key when present.
 *
 * On any structural error (corrupt `data.json`, manipulated keys), returns
 * `DEFAULT_SETTINGS` and logs a warning rather than crashing the plugin.
 */
export function parseSettings(raw: unknown): OrimoraSettings {
  const parseResult = PersistedSettingsSchema.safeParse(raw ?? {});
  if (!parseResult.success) {
    logger.warn('Settings file failed validation; falling back to defaults', parseResult.error);
    return { ...DEFAULT_SETTINGS };
  }

  const data: PersistedSettings = parseResult.data;
  const safeStorage = loadSafeStorage();

  let apiKey = data.apiKey ?? '';
  if (data.apiKeyEncrypted && safeStorage?.isEncryptionAvailable()) {
    try {
      const buffer = Buffer.from(data.apiKeyEncrypted, 'base64');
      apiKey = safeStorage.decryptString(buffer);
    } catch (err) {
      logger.warn('Could not decrypt stored API key; falling back to plain field', err);
    }
  }

  return {
    orimoraUrl: data.orimoraUrl ?? '',
    apiKey,
    apiKeySecretId: data.apiKeySecretId ?? '',
    targetCollectionId: data.targetCollectionId ?? '',
    targetCollectionName: data.targetCollectionName ?? '',
    removeToc: data.removeToc ?? false,
    includeMetadataBlock: data.includeMetadataBlock ?? true,
    pullFolder: data.pullFolder ?? 'Orimora',
    pullCollectionId: data.pullCollectionId ?? '',
  };
}

/**
 * Serialises settings for disk. Encrypts `apiKey` via Electron's
 * OS-keychain-backed `safeStorage` when available; falls back to plain text
 * otherwise (and the UI then warns the user about the file).
 */
export function serialiseSettings(settings: OrimoraSettings): {
  storage: PersistedSettings;
  encrypted: boolean;
} {
  const safeStorage = loadSafeStorage();
  const canEncrypt = safeStorage?.isEncryptionAvailable() === true;

  if (canEncrypt && settings.apiKey) {
    const encryptedBuffer = safeStorage!.encryptString(settings.apiKey);
    return {
      storage: {
        orimoraUrl: settings.orimoraUrl,
        apiKey: '',
        apiKeyEncrypted: encryptedBuffer.toString('base64'),
        targetCollectionId: settings.targetCollectionId,
        targetCollectionName: settings.targetCollectionName,
        removeToc: settings.removeToc,
        includeMetadataBlock: settings.includeMetadataBlock,
        pullFolder: settings.pullFolder,
        pullCollectionId: settings.pullCollectionId,
      },
      encrypted: true,
    };
  }

  return {
    storage: {
      orimoraUrl: settings.orimoraUrl,
      apiKey: settings.apiKey,
      targetCollectionId: settings.targetCollectionId,
      targetCollectionName: settings.targetCollectionName,
      removeToc: settings.removeToc,
      includeMetadataBlock: settings.includeMetadataBlock,
      pullFolder: settings.pullFolder,
      pullCollectionId: settings.pullCollectionId,
    },
    encrypted: false,
  };
}

/** Convenience: detects encryption support so the UI can adjust its warning. */
export function isApiKeyEncryptionAvailable(): boolean {
  return loadSafeStorage()?.isEncryptionAvailable() === true;
}

// ── Native secret storage (Obsidian ≥ 1.11.4) ────────────────────────────────
//
// Preferred over safeStorage: the API key VALUE never touches `data.json` (only
// a handle/id is persisted), so the key no longer travels with a synced/shared
// vault and there is no OS-keychain portability surprise. Falls back to the
// safeStorage/plaintext path (parse/serialiseSettings) on older Obsidian.

/**
 * Loads settings, preferring the native secret store for the API key.
 *
 * Returns `{ settings, needsResave }`. `needsResave === true` means a one-time
 * migration happened — an old plaintext/safeStorage key was moved INTO the
 * secret store — and the caller should immediately persist via
 * `serialiseSettingsWithSecretStore` so the old key is dropped from `data.json`.
 */
export function loadSettingsWithSecretStore(
  raw: unknown,
  store: SecretStore | null
): { settings: OrimoraSettings; needsResave: boolean } {
  const settings = parseSettings(raw);

  if (!store) {
    // No native storage → keep whatever parseSettings resolved (safeStorage/plain).
    return { settings, needsResave: false };
  }

  if (settings.apiKeySecretId) {
    // Native is the source of truth — ignore any legacy fields.
    settings.apiKey = store.getSecret(settings.apiKeySecretId) ?? '';
    return { settings, needsResave: false };
  }

  // No handle yet. If a legacy key was resolved, migrate it into the store.
  if (settings.apiKey) {
    try {
      store.setSecret(API_KEY_SECRET_ID, settings.apiKey);
      settings.apiKeySecretId = API_KEY_SECRET_ID;
      return { settings, needsResave: true };
    } catch (err) {
      logger.warn('Could not migrate API key into native secret storage', err);
    }
  }

  return { settings, needsResave: false };
}

/**
 * Serialises for disk, preferring the native secret store. With a store, writes
 * the key value to the store and persists ONLY the handle (no key in
 * `data.json`, no `apiKeyEncrypted`). Without a store, falls back to
 * `serialiseSettings` (safeStorage/plaintext).
 */
export function serialiseSettingsWithSecretStore(
  settings: OrimoraSettings,
  store: SecretStore | null
): { storage: PersistedSettings; encrypted: boolean; native: boolean } {
  if (!store) {
    return { ...serialiseSettings(settings), native: false };
  }

  const id = settings.apiKeySecretId || API_KEY_SECRET_ID;
  if (settings.apiKey) {
    store.setSecret(id, settings.apiKey);
  }

  return {
    storage: {
      orimoraUrl: settings.orimoraUrl,
      apiKey: '', // never persist the value
      apiKeySecretId: id,
      targetCollectionId: settings.targetCollectionId,
      targetCollectionName: settings.targetCollectionName,
      removeToc: settings.removeToc,
      includeMetadataBlock: settings.includeMetadataBlock,
      pullFolder: settings.pullFolder,
      pullCollectionId: settings.pullCollectionId,
    },
    encrypted: true,
    native: true,
  };
}

export type ApiKeyStorageMode = 'native' | 'safeStorage' | 'plaintext';

/** Describes how the API key is stored, for the settings-tab security notice. */
export function describeApiKeyStorage(store: SecretStore | null): {
  mode: ApiKeyStorageMode;
  message: string;
} {
  if (store) {
    return {
      mode: 'native',
      message:
        "Your API key is stored in Obsidian's secret storage — only a reference is kept in data.json, so the key never travels with a synced or shared vault.",
    };
  }
  if (isApiKeyEncryptionAvailable()) {
    return {
      mode: 'safeStorage',
      message:
        'Your API key is stored encrypted via the OS keychain (Electron safeStorage) and cannot be read on another machine. Update Obsidian to 1.11.4+ to use the native secret storage.',
    };
  }
  return {
    mode: 'plaintext',
    message:
      'The API key is stored in plain text in data.json because neither native secret storage nor the OS keychain is available. Exclude data.json from public cloud sync (iCloud, Dropbox, …).',
  };
}
