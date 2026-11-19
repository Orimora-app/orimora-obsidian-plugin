// English baseline for the Orimora Obsidian plugin. `de.ts` is typed against these
// keys (Record<TranslationKey, string>), so a missing German string is a COMPILE
// error — that is our key-parity guarantee. `{name}`-style placeholders are filled
// by t(key, { name }).
const en = {
  // Commands + context menus
  'cmd.pushActiveFile': 'Push active file to Orimora',
  'cmd.pushFolder': 'Push folder to Orimora',
  'cmd.pullZip': 'Pull collection from Orimora (ZIP snapshot)',
  'cmd.pullSelective': 'Pull changed documents from Orimora (incremental)',
  'cmd.pullPicker': 'Pull from Orimora (select folders…)',
  'cmd.checkSyncState': 'Check Orimora sync state of active note',
  'menu.pushFile': 'Push to Orimora',
  'menu.pushFolder': 'Push folder to Orimora',

  // Drift status bar
  'drift.checking.text': 'Orimora: …',
  'drift.checking.title': 'Checking Orimora sync state…',
  'drift.inSync.text': 'Orimora ✓',
  'drift.inSync.title': 'Up to date with Orimora',
  'drift.behind.text': 'Orimora ↓ newer',
  'drift.behind.title': 'A newer version exists on Orimora — click to pull changes',
  'drift.error.text': 'Orimora ?',
  'drift.error.title': 'Could not check Orimora (offline, or document not found)',

  // Pull flow
  'mode.zip': 'ZIP snapshot',
  'mode.incremental': 'incremental',
  'pull.starting': 'Orimora: Starting {mode} pull…',
  'pull.startingMulti': 'Orimora: Starting {mode} pull for {count} collection(s)…',
  'pull.heading': 'Orimora Pull ({mode})',
  'pull.complete': 'Orimora {mode} pull complete: {written} written, {skipped} skipped{errors}.',
  'pull.errorsSuffix': ', {count} errors',
  'pull.failed': 'Orimora {mode} pull failed: {msg}',
  'pull.lineOk': '✓ {name}: {written} written, {skipped} skipped{errors}',
  'pull.lineFail': '✗ {name}: {msg}',

  // Notices
  'notice.noCollectionsAvailable': 'Orimora: No collections available. Check URL and API key.',
  'notice.setUrlKeyFirst': 'Orimora: Set URL and API key in Settings first.',
  'notice.noPullCollection':
    'Orimora: No collection configured for pull. Set it in Settings → Pull Collection.',
  'notice.loadingCollections': 'Orimora: Loading collections…',
  'notice.noCollectionsFound': 'Orimora: No collections found. Check URL and API key.',
  'notice.connectionFailed': 'Connection failed. Check URL and API key.',
  'notice.couldNotLoadCollections': 'Could not load collections.',
  'notice.collectionsLoaded': '{count} collection(s) loaded.',
  'notice.configureUrlKey': 'Orimora: Configure URL and API key in settings.',
  'notice.folderRequired': 'Orimora: Folder path for "{name}" is required.',
  'notice.noCollectionsSelected': 'Orimora: No collections selected.',

  // Settings — security banners
  'sec.label.native': 'API key in secret storage: ',
  'sec.label.encrypted': 'API key is encrypted: ',
  'sec.label.notice': 'Security notice: ',
  'sec.label.insecure': 'Insecure connection: ',
  'sec.msg.native':
    "Your API key is stored in Obsidian's secret storage — only a reference is kept in data.json, so the key never travels with a synced or shared vault.",
  'sec.msg.safeStorage':
    'Your API key is stored encrypted via the OS keychain (Electron safeStorage) and cannot be read on another machine. Update Obsidian to 1.11.4+ to use the native secret storage.',
  'sec.msg.plaintext':
    'The API key is stored in plain text in data.json because neither native secret storage nor the OS keychain is available. Exclude data.json from public cloud sync (iCloud, Dropbox, …).',
  'warn.http':
    'Plain HTTP detected — your API key will be transmitted unencrypted. Use HTTPS unless this is a private localhost setup.',

  // Settings — fields
  'settings.url.name': 'Orimora URL',
  'settings.url.desc':
    'Origin of your Orimora deployment (same as in the browser), e.g. https://wiki.example.com',
  'settings.apiKey.name': 'API key',
  'settings.apiKey.desc': 'Orimora API key (Settings → Developers); prefix kb_',
  'settings.test.name': 'Test connection',
  'settings.test.desc': 'Verify API key and load collections',
  'settings.defaultCollection.name': 'Default Collection',
  'settings.defaultCollection.desc': 'Documents will be pushed to this collection by default',
  'settings.removeToc.name': 'Remove table of contents',
  'settings.removeToc.desc': 'Strip TOC blocks (lists of [[#section]] links) before pushing',
  'settings.metadataBlock.name': 'Sync frontmatter as a metadata block',
  'settings.metadataBlock.desc':
    'Project non-tag frontmatter into a "## Metadaten" table (with verweise as links) at the top of the document on push, and strip it again on pull. When off, frontmatter is dropped on push.',
  'settings.pullSection.title': 'Pull from Orimora',
  'settings.pullSection.desc':
    'Two pull modes are available. Incremental pull fetches only documents changed since the last sync — ideal for daily use. Full ZIP snapshot downloads the entire collection and overwrites all local files — useful for first-time setup or after bulk changes.',
  'settings.pullFolder.name': 'Pull folder',
  'settings.pullFolder.desc':
    'Vault-relative folder path where pulled documents are stored (created if missing)',
  'settings.pullCollection.name': 'Pull collection',
  'settings.pullCollection.desc':
    'Collection to pull from. Defaults to the Push default collection if left empty.',
  'settings.incremental.name': 'Incremental pull (recommended)',
  'settings.incremental.desc':
    'Fetch only documents changed since the last sync. Falls back to full ZIP on first run.',
  'settings.fullZip.name': 'Full ZIP snapshot',
  'settings.fullZip.desc': 'Download the complete collection and overwrite all local files.',

  // Dropdown placeholders
  'dropdown.connectFirst': '— Connect first —',
  'dropdown.sameAsPush': '— same as Push collection —',
  'dropdown.idFallback': 'ID: {id}… (connect to load names)',

  // Buttons
  'btn.connect': 'Connect',
  'btn.checking': 'Checking…',
  'btn.connected': '✓ Connected',
  'btn.failed': '✗ Failed',
  'btn.pullChanges': 'Pull changes',
  'btn.pulling': 'Pulling…',
  'btn.fullPull': 'Full pull',
  'btn.push': 'Push',
  'btn.cancel': 'Cancel',
  'btn.close': 'Close',
  'btn.pullSelected': 'Pull selected',
  'btn.overwrite': 'Overwrite',
  'btn.createDuplicate': 'Create duplicate',
  'btn.overwriteAll': 'Overwrite all',
  'btn.createDuplicates': 'Create duplicates',

  // Collection picker modal
  'picker.title': 'Select target collection',
  'picker.collection.name': 'Collection',
  'picker.collection.desc': 'Where should the document be pushed to?',

  // Pull picker modal
  'pullPicker.title': 'Pull from Orimora',
  'pullPicker.noCollections':
    'No collections available. Connect and load collections in plugin settings first.',
  'pullPicker.intro':
    'Select collections to pull. The folder path shows where files will be written — auto-detected from existing synced files or the default pull folder from settings.',
  'pullPicker.folderLabel': 'Folder: {folder}',
  'pullPicker.vaultRoot': '(vault root)',

  // Conflict modal
  'conflict.doc.heading': 'Document already exists',
  'conflict.doc.message': '"{title}" already exists in Orimora. What would you like to do?',
  'conflict.folder.heading': 'Conflict strategy for folder push',
  'conflict.folder.message':
    'What should happen when a document with the same title already exists in the workspace?',

  // Sync log notice
  'log.collapse': '▾ collapse',
  'log.expand': '▸ expand',
  'log.dismiss': 'Dismiss',

  // Push engine
  'push.pushing': 'Pushing "{name}"…',
  'push.ok': '✓ "{name}" pushed',
  'push.lossyBlocked':
    'Orimora refused this push: the document contains content Markdown cannot represent ({types}), and pushing would delete it. Edit this document in Orimora instead.',
  'push.failed': '✗ Push failed: {msg}',
  'push.folderHeading': 'Pushing {name}…',
  'push.summaryOk': '✓ {count} file(s) successfully pushed',
  'push.summaryMixed': '✓ {success} pushed, ✗ {failed} failed',
} as const;

export type TranslationKey = keyof typeof en;
export default en;
