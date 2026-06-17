import { syncFolder } from '../src/sync/sync';
import type { SyncOptions, SyncEnv, FileDescriptor } from '../src/sync/types';
import type { IOrimoraApi, Collection, Document } from '../src/orimora-api/types';

type CreatedRecord = { title: string; parentDocumentId?: string; text: string; tags?: string[] };
type UpdatedRecord = { id: string; title: string; text: string };
type FakeApi = IOrimoraApi & { created: CreatedRecord[]; updated: UpdatedRecord[] };

function makeFakeApi(): FakeApi {
  let nextId = 1;
  const docs = new Map<string, Document>();

  const api: FakeApi = {
    created: [],
    updated: [],
    async validateAuth() {
      return 'Test User';
    },
    async listCollections(): Promise<Collection[] | null> {
      return [];
    },
    async getDocument(id: string) {
      return docs.get(id) ?? null;
    },
    async createDocument(params: Parameters<IOrimoraApi['createDocument']>[0]) {
      const doc: Document = {
        id: `doc-${nextId++}`,
        title: params.title,
        text: params.text,
        collectionId: params.collectionId,
        parentDocumentId: params.parentDocumentId,
      };
      docs.set(doc.id!, doc);
      api.created.push({
        title: params.title,
        parentDocumentId: params.parentDocumentId,
        text: params.text,
        tags: params.tags,
      });
      return doc;
    },
    async updateDocument(params: Parameters<IOrimoraApi['updateDocument']>[0]) {
      const doc = docs.get(params.id);
      if (!doc) return null;
      doc.title = params.title;
      doc.text = params.text;
      api.updated.push({ id: params.id, title: params.title, text: params.text });
      return doc;
    },
    async searchDocumentByTitle(_title: string, _collectionId: string, _parentDocumentId?: string) {
      return null;
    },
    async createAttachment() {
      return null;
    },
    async uploadAttachmentToStorage() {
      return null;
    },
  };
  return api;
}

function makeEnv(api: IOrimoraApi, fileContents: Record<string, string>): SyncEnv {
  const files: FileDescriptor[] = Object.keys(fileContents).map((relPath) => ({
    path: relPath,
    basename: relPath.split('/').pop()!.replace(/\.md$/, ''),
    relativePath: relPath,
  }));

  return {
    api,
    async listMarkdownFiles() {
      return files;
    },
    async readFile(fd) {
      return fileContents[fd.relativePath ?? fd.path] ?? '';
    },
    getWikiResolver() {
      return () => null;
    },
    resolveImage() {
      return null;
    },
    async readImageBytes() {
      return new ArrayBuffer(0);
    },
    async writeFrontmatter() {},
  };
}

const defaultOptions: SyncOptions = {
  orimoraUrl: 'https://example.com',
  apiKey: 'test-key',
  collectionId: 'col-1',
  removeToc: false,
  indexAsFolder: true,
  folderConflictStrategy: 'overwrite',
};

describe('syncFolder', () => {
  it("index.md files should use the folder name as document title, not 'index'", async () => {
    const api = makeFakeApi();
    const env = makeEnv(api, {
      'Export/index.md': '# Export content',
      'Export/Buchhaltung/index.md': '# Buchhaltung content',
      'Export/Buchhaltung/Einleitung.md': '# Einleitung',
    });

    await syncFolder(defaultOptions, env, '/root');

    const titles = api.created.map((d) => d.title);
    expect(titles).toContain('Export');
    expect(titles).toContain('Buchhaltung');
    expect(titles).toContain('Einleitung');
    expect(titles).not.toContain('index');
  });

  it('folder hierarchy should be preserved via parentDocumentId', async () => {
    const api = makeFakeApi();
    const env = makeEnv(api, {
      'Export/index.md': '# Export',
      'Export/Buchhaltung/index.md': '# Buchhaltung',
      'Export/Buchhaltung/Einleitung.md': '# Einleitung',
    });

    await syncFolder(defaultOptions, env, '/root');

    const exportDoc = api.created.find((d) => d.title === 'Export')!;
    expect(exportDoc.parentDocumentId).toBeUndefined();

    const buchDoc = api.created.find((d) => d.title === 'Buchhaltung')!;
    expect(buchDoc.parentDocumentId).toBeDefined();

    const einleitungDoc = api.created.find((d) => d.title === 'Einleitung')!;
    expect(einleitungDoc.parentDocumentId).toBeDefined();
    expect(einleitungDoc.parentDocumentId).not.toEqual(exportDoc.parentDocumentId);
  });

  it('folders without index.md should create placeholder documents to preserve hierarchy', async () => {
    const api = makeFakeApi();
    const env = makeEnv(api, {
      'Export/index.md': '# Export',
      'Export/Rechnungsportal/Ablastungen.md': '# Ablastungen',
    });

    await syncFolder(defaultOptions, env, '/root');

    const titles = api.created.map((d) => d.title);
    expect(titles).toContain('Export');
    expect(titles).toContain('Rechnungsportal');
    expect(titles).toContain('Ablastungen');

    const rechnungsportal = api.created.find((d) => d.title === 'Rechnungsportal')!;
    expect(rechnungsportal).toBeDefined();

    const ablastungen = api.created.find((d) => d.title === 'Ablastungen')!;
    expect(ablastungen.parentDocumentId).toBeDefined();
  });

  it('deeply nested folders without index.md create proper chain of placeholders', async () => {
    const api = makeFakeApi();
    const env = makeEnv(api, {
      'A/B/C/leaf.md': '# leaf',
    });

    await syncFolder(defaultOptions, env, '/root');

    const titles = api.created.map((d) => d.title);
    expect(titles).toEqual(expect.arrayContaining(['A', 'B', 'C', 'leaf']));

    const aDoc = api.created.find((d) => d.title === 'A')!;
    const bDoc = api.created.find((d) => d.title === 'B')!;
    const cDoc = api.created.find((d) => d.title === 'C')!;
    const leafDoc = api.created.find((d) => d.title === 'leaf')!;

    expect(aDoc.parentDocumentId).toBeUndefined();
    expect(bDoc.parentDocumentId).toBeDefined();
    expect(cDoc.parentDocumentId).toBeDefined();
    expect(leafDoc.parentDocumentId).toBeDefined();
  });

  it('resolves cross-references between new documents in pass 2', async () => {
    const api = makeFakeApi();
    const env = makeEnv(api, {
      'Alpha.md': 'See [[Beta]] for details',
      'Beta.md': 'Back to [[Alpha]]',
    });

    await syncFolder(defaultOptions, env, '/root');

    const alphaCreated = api.created.find((d) => d.title === 'Alpha')!;
    const betaCreated = api.created.find((d) => d.title === 'Beta')!;

    // Pass 1: both docs created but wiki links unresolved (no prior orimora_id)
    // Pass 2: markers resolved with the newly created document IDs
    expect(api.updated.length).toBeGreaterThan(0);

    // Find the final text for each doc (last update or created text)
    const alphaFinal = api.updated.find((u) => u.title === 'Alpha')?.text ?? alphaCreated.text;
    const betaFinal = api.updated.find((u) => u.title === 'Beta')?.text ?? betaCreated.text;

    // Both should contain resolved links (full URLs, not markers or plain text)
    expect(alphaFinal).toContain('https://example.com/doc/');
    expect(betaFinal).toContain('https://example.com/doc/');
    expect(alphaFinal).not.toContain('%%WIKILINK');
    expect(betaFinal).not.toContain('%%WIKILINK');
  });

  it('A2: a folder whose creation fails does not re-parent its subtree onto the grandparent', async () => {
    const api = makeFakeApi();
    const realCreate = api.createDocument.bind(api);
    // Simulate a rate-limited / failed folder creation for "B".
    api.createDocument = (async (params: Parameters<IOrimoraApi['createDocument']>[0]) => {
      if (params.title === 'B') return null;
      return realCreate(params);
    }) as IOrimoraApi['createDocument'];

    const env = makeEnv(api, { 'A/B/C/leaf.md': '# leaf' });
    const result = await syncFolder(defaultOptions, env, '/root');

    const titles = api.created.map((d) => d.title);
    expect(titles).toContain('A'); // grandparent created fine
    // B failed → its subtree must be SKIPPED, never re-parented onto A.
    expect(titles).not.toContain('C');
    expect(titles).not.toContain('leaf');
    // The lost descendant document is counted as a failure, not silently dropped.
    expect(result.failed).toBeGreaterThanOrEqual(1);
    // And nothing was misattached directly under A (the grandparent).
    const aDoc = api.created.find((d) => d.title === 'A')!;
    expect(api.created.some((d) => d.title === 'leaf' && d.parentDocumentId === aDoc.title)).toBe(
      false
    );
  });

  it('pushes flat `tags:` frontmatter to createDocument; omits tags when absent', async () => {
    const api = makeFakeApi();
    const env = makeEnv(api, {
      'Tagged.md': '---\ntags: Funktion, Methode\n---\n# Tagged\n\nbody',
      'Untagged.md': '# Untagged\n\nbody',
    });

    await syncFolder(defaultOptions, env, '/root');

    const tagged = api.created.find((d) => d.title === 'Tagged')!;
    expect(tagged.tags).toEqual(['Funktion', 'Methode']);
    // No `tags:` key → undefined (leave tags untouched), never [].
    const untagged = api.created.find((d) => d.title === 'Untagged')!;
    expect(untagged.tags).toBeUndefined();
  });

  it('real-world vault structure produces correct hierarchy', async () => {
    const api = makeFakeApi();
    const env = makeEnv(api, {
      'Export/index.md': '# Export',
      'Export/Buchhaltung/index.md': '# Buchhaltung',
      'Export/Buchhaltung/Masterdata Doku/Einleitung.md': '# Einleitung',
      'Export/Buchhaltung/Rechnungsportal/Ablastungen.md': '# Ablastungen',
      'Export/Digitale Akte/index.md': '# Digitale Akte',
      'Export/Digitale Akte/Contract-Management.md': '# Contract-Management',
      'Export/Kommunikation/index.md': '# Kommunikation',
      'Export/Kommunikation/MS Teams.md': '# MS Teams',
      'Export/Kommunikation/Externe User/Externe User.md': '# Externe User',
      'Export/Templates/Template.md': '# Template',
    });

    await syncFolder(defaultOptions, env, '/root');

    const titles = api.created.map((d) => d.title);
    expect(titles).not.toContain('index');
    expect(titles).toContain('Export');
    expect(titles).toContain('Buchhaltung');
    expect(titles).toContain('Digitale Akte');
    expect(titles).toContain('Kommunikation');
    expect(titles).toContain('Masterdata Doku');
    expect(titles).toContain('Rechnungsportal');
    expect(titles).toContain('Externe User');
    expect(titles).toContain('Templates');
  });
});
