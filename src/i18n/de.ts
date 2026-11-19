import type { TranslationKey } from './en';

// Deutsch. Als Record<TranslationKey, string> getypt → fehlt ein Schlüssel, bricht
// der Build (Key-Parität erzwungen). Siehe en.ts für die Baseline/Platzhalter.
const de: Record<TranslationKey, string> = {
  // Befehle + Kontextmenüs
  'cmd.pushActiveFile': 'Aktive Datei zu Orimora pushen',
  'cmd.pushFolder': 'Ordner zu Orimora pushen',
  'cmd.pullZip': 'Collection von Orimora holen (ZIP-Snapshot)',
  'cmd.pullSelective': 'Geänderte Dokumente von Orimora holen (inkrementell)',
  'cmd.pullPicker': 'Von Orimora holen (Ordner auswählen…)',
  'cmd.checkSyncState': 'Orimora-Sync-Status der aktiven Notiz prüfen',
  'menu.pushFile': 'Zu Orimora pushen',
  'menu.pushFolder': 'Ordner zu Orimora pushen',

  // Drift-Statusleiste
  'drift.checking.text': 'Orimora: …',
  'drift.checking.title': 'Prüfe Orimora-Sync-Status…',
  'drift.inSync.text': 'Orimora ✓',
  'drift.inSync.title': 'Aktuell mit Orimora',
  'drift.behind.text': 'Orimora ↓ neuer',
  'drift.behind.title': 'Auf Orimora existiert eine neuere Version — klicken zum Holen',
  'drift.error.text': 'Orimora ?',
  'drift.error.title': 'Orimora konnte nicht geprüft werden (offline oder Dokument nicht gefunden)',

  // Pull-Ablauf
  'mode.zip': 'ZIP-Snapshot',
  'mode.incremental': 'inkrementell',
  'pull.starting': 'Orimora: Starte {mode}-Pull…',
  'pull.startingMulti': 'Orimora: Starte {mode}-Pull für {count} Collection(s)…',
  'pull.heading': 'Orimora-Pull ({mode})',
  'pull.complete':
    'Orimora {mode}-Pull abgeschlossen: {written} geschrieben, {skipped} übersprungen{errors}.',
  'pull.errorsSuffix': ', {count} Fehler',
  'pull.failed': 'Orimora {mode}-Pull fehlgeschlagen: {msg}',
  'pull.lineOk': '✓ {name}: {written} geschrieben, {skipped} übersprungen{errors}',
  'pull.lineFail': '✗ {name}: {msg}',

  // Hinweise
  'notice.noCollectionsAvailable': 'Orimora: Keine Collections verfügbar. URL und API-Key prüfen.',
  'notice.setUrlKeyFirst': 'Orimora: Zuerst URL und API-Key in den Einstellungen setzen.',
  'notice.noPullCollection':
    'Orimora: Keine Collection für den Pull konfiguriert. In Einstellungen → Pull-Collection setzen.',
  'notice.loadingCollections': 'Orimora: Lade Collections…',
  'notice.noCollectionsFound': 'Orimora: Keine Collections gefunden. URL und API-Key prüfen.',
  'notice.connectionFailed': 'Verbindung fehlgeschlagen. URL und API-Key prüfen.',
  'notice.couldNotLoadCollections': 'Collections konnten nicht geladen werden.',
  'notice.collectionsLoaded': '{count} Collection(s) geladen.',
  'notice.configureUrlKey': 'Orimora: URL und API-Key in den Einstellungen konfigurieren.',
  'notice.folderRequired': 'Orimora: Ordnerpfad für „{name}“ ist erforderlich.',
  'notice.noCollectionsSelected': 'Orimora: Keine Collections ausgewählt.',

  // Einstellungen — Sicherheitsbanner
  'sec.label.native': 'API-Key im Secret Storage: ',
  'sec.label.encrypted': 'API-Key ist verschlüsselt: ',
  'sec.label.notice': 'Sicherheitshinweis: ',
  'sec.label.insecure': 'Unsichere Verbindung: ',
  'sec.msg.native':
    'Dein API-Key liegt im Secret Storage von Obsidian — in data.json wird nur eine Referenz gespeichert, der Key wandert also nie mit einem synchronisierten oder geteilten Vault mit.',
  'sec.msg.safeStorage':
    'Dein API-Key wird verschlüsselt über den OS-Schlüsselbund (Electron safeStorage) gespeichert und kann auf einem anderen Rechner nicht gelesen werden. Aktualisiere Obsidian auf 1.11.4+, um den nativen Secret Storage zu nutzen.',
  'sec.msg.plaintext':
    'Der API-Key liegt im Klartext in data.json, weil weder der native Secret Storage noch der OS-Schlüsselbund verfügbar ist. Schließe data.json von öffentlicher Cloud-Synchronisierung aus (iCloud, Dropbox, …).',
  'warn.http':
    'Klartext-HTTP erkannt — dein API-Key würde unverschlüsselt übertragen. Nutze HTTPS, außer dies ist ein privates localhost-Setup.',

  // Einstellungen — Felder
  'settings.url.name': 'Orimora-URL',
  'settings.url.desc':
    'Ursprung deiner Orimora-Installation (wie im Browser), z. B. https://wiki.example.com',
  'settings.apiKey.name': 'API-Key',
  'settings.apiKey.desc': 'Orimora-API-Key (Einstellungen → Entwickler); Präfix kb_',
  'settings.test.name': 'Verbindung testen',
  'settings.test.desc': 'API-Key prüfen und Collections laden',
  'settings.defaultCollection.name': 'Standard-Collection',
  'settings.defaultCollection.desc': 'Dokumente werden standardmäßig in diese Collection gepusht',
  'settings.removeToc.name': 'Inhaltsverzeichnis entfernen',
  'settings.removeToc.desc':
    'TOC-Blöcke (Listen von [[#abschnitt]]-Links) vor dem Pushen entfernen',
  'settings.metadataBlock.name': 'Frontmatter als Metadaten-Block synchronisieren',
  'settings.metadataBlock.desc':
    'Nicht-Tag-Frontmatter beim Pushen in eine „## Metadaten“-Tabelle (mit verweise als Links) am Dokumentanfang projizieren und beim Pull wieder entfernen. Wenn aus, wird Frontmatter beim Pushen verworfen.',
  'settings.pullSection.title': 'Von Orimora holen',
  'settings.pullSection.desc':
    'Es gibt zwei Pull-Modi. Der inkrementelle Pull holt nur seit dem letzten Sync geänderte Dokumente — ideal für den täglichen Einsatz. Der volle ZIP-Snapshot lädt die gesamte Collection und überschreibt alle lokalen Dateien — nützlich für die Ersteinrichtung oder nach Massenänderungen.',
  'settings.pullFolder.name': 'Pull-Ordner',
  'settings.pullFolder.desc':
    'Vault-relativer Ordnerpfad, in dem geholte Dokumente gespeichert werden (wird angelegt, falls fehlend)',
  'settings.pullCollection.name': 'Pull-Collection',
  'settings.pullCollection.desc':
    'Collection, aus der geholt wird. Standard ist die Push-Standard-Collection, wenn leer.',
  'settings.incremental.name': 'Inkrementeller Pull (empfohlen)',
  'settings.incremental.desc':
    'Nur seit dem letzten Sync geänderte Dokumente holen. Beim ersten Lauf Rückfall auf vollen ZIP.',
  'settings.fullZip.name': 'Voller ZIP-Snapshot',
  'settings.fullZip.desc': 'Die komplette Collection laden und alle lokalen Dateien überschreiben.',

  // Dropdown-Platzhalter
  'dropdown.connectFirst': '— zuerst verbinden —',
  'dropdown.sameAsPush': '— wie Push-Collection —',
  'dropdown.idFallback': 'ID: {id}… (verbinden, um Namen zu laden)',

  // Buttons
  'btn.connect': 'Verbinden',
  'btn.checking': 'Prüfe…',
  'btn.connected': '✓ Verbunden',
  'btn.failed': '✗ Fehlgeschlagen',
  'btn.pullChanges': 'Änderungen holen',
  'btn.pulling': 'Hole…',
  'btn.fullPull': 'Voller Pull',
  'btn.push': 'Pushen',
  'btn.cancel': 'Abbrechen',
  'btn.close': 'Schließen',
  'btn.pullSelected': 'Auswahl holen',
  'btn.overwrite': 'Überschreiben',
  'btn.createDuplicate': 'Duplikat erstellen',
  'btn.overwriteAll': 'Alle überschreiben',
  'btn.createDuplicates': 'Duplikate erstellen',

  // Collection-Picker-Modal
  'picker.title': 'Ziel-Collection auswählen',
  'picker.collection.name': 'Collection',
  'picker.collection.desc': 'Wohin soll das Dokument gepusht werden?',

  // Pull-Picker-Modal
  'pullPicker.title': 'Von Orimora holen',
  'pullPicker.noCollections':
    'Keine Collections verfügbar. Zuerst in den Plugin-Einstellungen verbinden und Collections laden.',
  'pullPicker.intro':
    'Wähle die zu holenden Collections. Der Ordnerpfad zeigt, wohin die Dateien geschrieben werden — automatisch erkannt aus vorhandenen synchronisierten Dateien oder dem Standard-Pull-Ordner aus den Einstellungen.',
  'pullPicker.folderLabel': 'Ordner: {folder}',
  'pullPicker.vaultRoot': '(Vault-Wurzel)',

  // Konflikt-Modal
  'conflict.doc.heading': 'Dokument existiert bereits',
  'conflict.doc.message': '„{title}“ existiert bereits in Orimora. Was möchtest du tun?',
  'conflict.folder.heading': 'Konfliktstrategie für Ordner-Push',
  'conflict.folder.message':
    'Was soll passieren, wenn ein Dokument mit gleichem Titel bereits im Workspace existiert?',

  // Sync-Log-Notice
  'log.collapse': '▾ einklappen',
  'log.expand': '▸ ausklappen',
  'log.dismiss': 'Schließen',

  // Push-Engine
  'push.pushing': 'Pushe „{name}“…',
  'push.ok': '✓ „{name}“ gepusht',
  'push.lossyBlocked':
    'Orimora hat den Push abgelehnt: Das Dokument enthält Inhalte, die Markdown nicht abbilden kann ({types}) — ein Push würde sie löschen. Bearbeite dieses Dokument stattdessen in Orimora.',
  'push.failed': '✗ Push fehlgeschlagen: {msg}',
  'push.folderHeading': 'Pushe {name}…',
  'push.summaryOk': '✓ {count} Datei(en) erfolgreich gepusht',
  'push.summaryMixed': '✓ {success} gepusht, ✗ {failed} fehlgeschlagen',
};

export default de;
