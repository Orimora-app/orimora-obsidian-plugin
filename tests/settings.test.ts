import {
  parseSettings,
  serialiseSettings,
  DEFAULT_SETTINGS,
  API_KEY_SECRET_ID,
  getSecretStore,
  loadSettingsWithSecretStore,
  serialiseSettingsWithSecretStore,
  type SecretStore,
} from '../src/settings';

function fakeStore(initial: Record<string, string> = {}): SecretStore & {
  data: Record<string, string>;
} {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getSecret: (id) => (id in data ? data[id] : null),
    setSecret: (id, secret) => {
      data[id] = secret;
    },
    listSecrets: () => Object.keys(data),
  };
}

describe('parseSettings', () => {
  it('returns defaults when the persisted blob is null', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('returns defaults when the persisted blob is undefined', () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it('falls back to defaults when given an unexpected type', () => {
    expect(parseSettings('not-an-object')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps known fields and ignores unknown ones', () => {
    const settings = parseSettings({
      orimoraUrl: 'https://wiki.example.com',
      apiKey: 'kb_abc123',
      targetCollectionId: 'uuid-1',
      targetCollectionName: 'Wiki',
      removeToc: true,
      pullFolder: 'Orimora',
      pullCollectionId: 'uuid-2',
      extraIgnoredField: 'whatever',
    });
    expect(settings.orimoraUrl).toBe('https://wiki.example.com');
    expect(settings.apiKey).toBe('kb_abc123');
    expect(settings.targetCollectionId).toBe('uuid-1');
    expect(settings.removeToc).toBe(true);
    expect(settings.pullFolder).toBe('Orimora');
  });

  it('coerces bad types to safe defaults instead of crashing', () => {
    const settings = parseSettings({
      orimoraUrl: 'https://wiki.example.com',
      apiKey: 'kb_abc',
      removeToc: 'yes' as unknown as boolean,
    });
    // `z.coerce.boolean()` treats any non-empty string as `true`.
    expect(typeof settings.removeToc).toBe('boolean');
  });
});

describe('serialiseSettings', () => {
  it('round-trips through parseSettings without loss when encryption is unavailable', () => {
    const input = {
      ...DEFAULT_SETTINGS,
      orimoraUrl: 'https://wiki.example.com',
      apiKey: 'kb_abc123',
      targetCollectionId: 'uuid-1',
      targetCollectionName: 'Wiki',
      pullFolder: 'Notes',
      pullCollectionId: 'uuid-2',
      removeToc: true,
    };
    const { storage } = serialiseSettings(input);
    const parsed = parseSettings(storage);

    // Whether encryption is available depends on the environment; the
    // reload should still recover all logical fields.
    expect(parsed.orimoraUrl).toBe(input.orimoraUrl);
    expect(parsed.apiKey).toBe(input.apiKey);
    expect(parsed.targetCollectionId).toBe(input.targetCollectionId);
    expect(parsed.targetCollectionName).toBe(input.targetCollectionName);
    expect(parsed.pullFolder).toBe(input.pullFolder);
    expect(parsed.pullCollectionId).toBe(input.pullCollectionId);
    expect(parsed.removeToc).toBe(input.removeToc);
  });

  it('does not write the plain apiKey field when encryption is in effect', () => {
    const { storage, encrypted } = serialiseSettings({
      ...DEFAULT_SETTINGS,
      apiKey: 'kb_secret',
    });
    if (encrypted) {
      expect(storage.apiKey).toBe('');
      expect(typeof storage.apiKeyEncrypted).toBe('string');
    } else {
      expect(storage.apiKey).toBe('kb_secret');
      expect(storage.apiKeyEncrypted).toBeUndefined();
    }
  });
});

describe('getSecretStore (feature detection)', () => {
  it('returns null when app has no secretStorage', () => {
    expect(getSecretStore({})).toBeNull();
    expect(getSecretStore(null)).toBeNull();
    expect(getSecretStore({ secretStorage: {} })).toBeNull(); // missing methods
  });

  it('returns the store when get/set are present', () => {
    const store = fakeStore();
    expect(getSecretStore({ secretStorage: store })).toBe(store);
  });
});

describe('native secret storage (Obsidian ≥ 1.11.4)', () => {
  it('serialise writes the value to the store and persists ONLY the handle', () => {
    const store = fakeStore();
    const { storage, native, encrypted } = serialiseSettingsWithSecretStore(
      { ...DEFAULT_SETTINGS, apiKey: 'kb_secret', orimoraUrl: 'https://w.example' },
      store
    );
    expect(native).toBe(true);
    expect(encrypted).toBe(true);
    expect(storage.apiKey).toBe(''); // value never on disk
    expect(storage.apiKeyEncrypted).toBeUndefined();
    expect(storage.apiKeySecretId).toBe(API_KEY_SECRET_ID);
    expect(store.data[API_KEY_SECRET_ID]).toBe('kb_secret'); // value in the store
  });

  it('load resolves the key from the store via the persisted handle', () => {
    const store = fakeStore({ [API_KEY_SECRET_ID]: 'kb_from_store' });
    const { settings, needsResave } = loadSettingsWithSecretStore(
      { orimoraUrl: 'https://w.example', apiKeySecretId: API_KEY_SECRET_ID },
      store
    );
    expect(settings.apiKey).toBe('kb_from_store');
    expect(settings.apiKeySecretId).toBe(API_KEY_SECRET_ID);
    expect(needsResave).toBe(false);
  });

  it('round-trips natively without the value ever touching disk', () => {
    const store = fakeStore();
    const { storage } = serialiseSettingsWithSecretStore(
      { ...DEFAULT_SETTINGS, apiKey: 'kb_roundtrip' },
      store
    );
    const { settings } = loadSettingsWithSecretStore(storage, store);
    expect(settings.apiKey).toBe('kb_roundtrip');
    expect(JSON.stringify(storage)).not.toContain('kb_roundtrip');
  });

  it('migrates a legacy plaintext key into the store and flags a resave', () => {
    const store = fakeStore();
    const { settings, needsResave } = loadSettingsWithSecretStore(
      { orimoraUrl: 'https://w.example', apiKey: 'kb_legacy_plain' }, // old form, no handle
      store
    );
    expect(needsResave).toBe(true);
    expect(settings.apiKeySecretId).toBe(API_KEY_SECRET_ID);
    expect(settings.apiKey).toBe('kb_legacy_plain');
    expect(store.data[API_KEY_SECRET_ID]).toBe('kb_legacy_plain');

    // Re-serialising drops the legacy plaintext from disk.
    const { storage } = serialiseSettingsWithSecretStore(settings, store);
    expect(storage.apiKey).toBe('');
    expect(storage.apiKeySecretId).toBe(API_KEY_SECRET_ID);
  });

  it('falls back to the pure path when no store is available', () => {
    const load = loadSettingsWithSecretStore({ apiKey: 'kb_x' }, null);
    expect(load.needsResave).toBe(false);
    expect(load.settings.apiKey).toBe('kb_x');
    const ser = serialiseSettingsWithSecretStore({ ...DEFAULT_SETTINGS, apiKey: 'kb_x' }, null);
    expect(ser.native).toBe(false);
  });
});
