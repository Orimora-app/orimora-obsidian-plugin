import { OrimoraApiBase } from '../src/orimora-api/api-base';
import type { Transport } from '../src/orimora-api/types';

/** Client with instant backoff so retry tests don't actually sleep. */
class TestClient extends OrimoraApiBase {
  override async uploadAttachmentToStorage(): Promise<string | null> {
    return null;
  }
  protected override delay(): Promise<void> {
    return Promise.resolve();
  }
}

function queuedTransport(responses: { status: number; retryAfter?: string; data?: unknown }[]): {
  transport: Transport;
  calls: string[];
} {
  const calls: string[] = [];
  let i = 0;
  const transport: Transport = async (url) => {
    calls.push(url);
    const r = responses[Math.min(i, responses.length - 1)]!;
    i++;
    const headers = new Headers();
    if (r.retryAfter !== undefined) headers.set('Retry-After', r.retryAfter);
    return { status: r.status, headers, json: async () => ({ data: r.data ?? [] }) };
  };
  return { transport, calls };
}

const DOC = { id: 'doc-1', title: 'X', parentDocumentId: null };

describe('requestJson retry/backoff (P1)', () => {
  it('retries a GET on 429 (honouring Retry-After) and then succeeds', async () => {
    const { transport, calls } = queuedTransport([
      { status: 429, retryAfter: '0' },
      { status: 200, data: [DOC] },
    ]);
    const client = new TestClient('https://example.test', 'kb_abc', transport);

    const result = await client.searchDocumentByTitle('X', 'col-1');
    expect(result?.title).toBe('X');
    expect(calls).toHaveLength(2);
  });

  it('retries a non-idempotent POST on 429 (request was rejected, safe to retry)', async () => {
    const { transport, calls } = queuedTransport([
      { status: 429, retryAfter: '0' },
      { status: 201, data: DOC },
    ]);
    const client = new TestClient('https://example.test', 'kb_abc', transport);

    const created = await client.createDocument({
      title: 'X',
      text: '',
      collectionId: 'col-1',
      publish: true,
    });
    expect(created?.id).toBe('doc-1');
    expect(calls).toHaveLength(2);
  });

  it('retries a GET on 5xx', async () => {
    const { transport, calls } = queuedTransport([{ status: 503 }, { status: 200, data: [DOC] }]);
    const client = new TestClient('https://example.test', 'kb_abc', transport);

    const result = await client.searchDocumentByTitle('X', 'col-1');
    expect(result?.title).toBe('X');
    expect(calls).toHaveLength(2);
  });

  it('does NOT retry a POST on 5xx (avoids duplicate creates)', async () => {
    const { transport, calls } = queuedTransport([{ status: 500 }, { status: 201, data: DOC }]);
    const client = new TestClient('https://example.test', 'kb_abc', transport);

    const created = await client.createDocument({
      title: 'X',
      text: '',
      collectionId: 'col-1',
      publish: true,
    });
    expect(created).toBeNull(); // surfaced the failure, not retried
    expect(calls).toHaveLength(1);
  });

  it('gives up after the max attempts on persistent 429', async () => {
    const { transport, calls } = queuedTransport([{ status: 429, retryAfter: '0' }]);
    const client = new TestClient('https://example.test', 'kb_abc', transport);

    const result = await client.searchDocumentByTitle('X', 'col-1');
    expect(result).toBeNull();
    expect(calls).toHaveLength(5); // RETRY_MAX_ATTEMPTS
  });
});
