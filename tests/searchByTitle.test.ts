import { OrimoraApiBase } from '../src/orimora-api/api-base';
import type { Transport } from '../src/orimora-api/types';

class TestClient extends OrimoraApiBase {
  override async uploadAttachmentToStorage(): Promise<string | null> {
    return null;
  }
}

interface RecordedRequest {
  url: string;
}

/**
 * Simulates the O1 server-side filtering: exact case-insensitive `title` match
 * plus an optional `parentDocumentId` filter. Returns everything in one response
 * (no pagination) — the client issues exactly one request per lookup now.
 */
function makeTransport(corpus: { title: string; parentDocumentId?: string | null }[]): {
  transport: Transport;
  requests: RecordedRequest[];
} {
  const requests: RecordedRequest[] = [];
  const transport: Transport = async (url) => {
    requests.push({ url });
    const parsed = new URL(url, 'https://example.test');
    const qTitle = parsed.searchParams.get('title')?.toLowerCase() ?? null;
    const qParent = parsed.searchParams.get('parentDocumentId');
    let docs = corpus.filter((d) => (qTitle === null ? true : d.title.toLowerCase() === qTitle));
    if (qParent !== null) docs = docs.filter((d) => (d.parentDocumentId ?? null) === qParent);
    const data = docs.map((p, i) => ({
      id: `doc-${i}`,
      title: p.title,
      parentDocumentId: p.parentDocumentId ?? null,
    }));
    return { status: 200, headers: new Headers(), json: async () => ({ data }) };
  };
  return { transport, requests };
}

describe('searchDocumentByTitle (targeted lookup, O1)', () => {
  it('issues a SINGLE request carrying the title + collection filters', async () => {
    const { transport, requests } = makeTransport([{ title: 'First' }, { title: 'Target' }]);
    const client = new TestClient('https://example.test', 'kb_abc', transport);

    const result = await client.searchDocumentByTitle('Target', 'col-1');

    expect(result?.title).toBe('Target');
    expect(requests).toHaveLength(1);
    const url = new URL(requests[0]!.url, 'https://example.test');
    expect(url.searchParams.get('title')).toBe('Target');
    expect(url.searchParams.get('collectionId')).toBe('col-1');
    // No offset paging anymore.
    expect(url.searchParams.get('offset')).toBeNull();
  });

  it('returns null when nothing matches — still one request', async () => {
    const { transport, requests } = makeTransport([{ title: 'Other' }]);
    const client = new TestClient('https://example.test', 'kb_abc', transport);

    expect(await client.searchDocumentByTitle('Nonexistent', 'col-1')).toBeNull();
    expect(requests).toHaveLength(1);
  });

  it('passes parentDocumentId to the server and disambiguates by it', async () => {
    const { transport, requests } = makeTransport([
      { title: 'Same', parentDocumentId: 'parent-A' },
      { title: 'Same', parentDocumentId: 'parent-B' },
    ]);
    const client = new TestClient('https://example.test', 'kb_abc', transport);

    const wantA = await client.searchDocumentByTitle('Same', 'col-1', 'parent-A');
    expect(wantA?.parentDocumentId).toBe('parent-A');
    expect(
      new URL(requests[0]!.url, 'https://example.test').searchParams.get('parentDocumentId')
    ).toBe('parent-A');

    const wantB = await client.searchDocumentByTitle('Same', 'col-1', 'parent-B');
    expect(wantB?.parentDocumentId).toBe('parent-B');
  });

  it('disambiguates a root-level lookup to the parent-less document', async () => {
    // The server cannot express "parent IS NULL", so a root lookup (no
    // parentDocumentId) returns same-title docs at any level; the client picks
    // the parent-less one.
    const { transport } = makeTransport([
      { title: 'Dup', parentDocumentId: 'some-parent' },
      { title: 'Dup', parentDocumentId: null },
    ]);
    const client = new TestClient('https://example.test', 'kb_abc', transport);

    const result = await client.searchDocumentByTitle('Dup', 'col-1');
    expect(result?.parentDocumentId ?? null).toBeNull();
  });

  it('matches case-insensitively', async () => {
    const { transport } = makeTransport([{ title: 'MixedCase' }]);
    const client = new TestClient('https://example.test', 'kb_abc', transport);

    const result = await client.searchDocumentByTitle('mixedcase', 'col-1');
    expect(result?.title).toBe('MixedCase');
  });
});
