import type {
  Transport,
  Collection,
  Document,
  AttachmentsCreate200Data,
  IOrimoraApi,
} from './types';

export type { Collection, Document, AttachmentsCreate200Data };

/**
 * The server refused a Markdown body replace because the document holds
 * content our Markdown dialect cannot carry (callouts, formulas, comment
 * anchors, mentions, embeds). Pushing anyway would delete it, so this is
 * surfaced instead of being swallowed into a generic `null`.
 */
export class LossyMarkdownReplaceError extends Error {
  readonly types: string[];
  constructor(types: string[]) {
    super(`Document holds content Markdown cannot represent: ${types.join(', ') || 'unknown'}`);
    this.name = 'LossyMarkdownReplaceError';
    this.types = types;
  }
}

const defaultFetchTransport: Transport = async (url, init) => {
  const res = await fetch(url, {
    method: init.method,
    headers: init.headers,
    body: init.body,
  });
  return {
    status: res.status,
    headers: new Headers(res.headers),
    json: () => res.json(),
  };
};

// P1 — push resilience: retry transient failures with exponential backoff so a
// momentary rate-limit / 5xx no longer fails a document (which, post-A2, would
// skip a whole subtree). Conservative: 429 is retried for ALL methods (the
// request was rejected, never processed — safe + honours Retry-After); 5xx and
// network errors are retried only for idempotent GET/HEAD, so a write is never
// silently duplicated.
const RETRY_MAX_ATTEMPTS = 5;
const RETRY_BASE_MS = 500;
const RETRY_MAX_DELAY_MS = 8000;

function backoffWithJitter(attempt: number): number {
  const base = Math.min(RETRY_MAX_DELAY_MS, RETRY_BASE_MS * 2 ** (attempt - 1));
  return Math.round(base * (0.75 + Math.random() * 0.5));
}

/** Parse a `Retry-After` header (delta-seconds or HTTP-date) into milliseconds. */
function parseRetryAfter(headers: Headers): number | null {
  const raw = headers.get('Retry-After');
  if (!raw) return null;
  const secs = Number(raw);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const date = Date.parse(raw);
  if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  return null;
}

/**
 * HTTP client for Orimora's REST API (`/api/v1/*`, attachments).
 */
export abstract class OrimoraApiBase implements IOrimoraApi {
  protected baseUrl: string;
  protected apiKey: string;
  private transport: Transport;

  constructor(baseUrl: string, apiKey: string, transport?: Transport) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.apiKey = apiKey.trim();
    this.transport = transport ?? defaultFetchTransport;
  }

  /** Sleep hook — overridable in tests to make backoff instant. */
  protected delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async requestJson<T = unknown>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; json: T }> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: 'application/json',
    };
    let reqBody: string | undefined;
    if (body !== undefined && method !== 'GET' && method !== 'HEAD') {
      headers['Content-Type'] = 'application/json';
      reqBody = JSON.stringify(body);
    }
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const idempotent = method === 'GET' || method === 'HEAD';

    let attempt = 0;
    for (;;) {
      attempt++;
      let res: Awaited<ReturnType<Transport>>;
      try {
        res = await this.transport(url, { method, headers, body: reqBody });
      } catch (err) {
        // Network/transport error — retry only idempotent requests.
        if (idempotent && attempt < RETRY_MAX_ATTEMPTS) {
          await this.delay(backoffWithJitter(attempt));
          continue;
        }
        throw err;
      }

      const retriable = res.status === 429 || (idempotent && res.status >= 500 && res.status < 600);
      if (retriable && attempt < RETRY_MAX_ATTEMPTS) {
        const wait =
          res.status === 429
            ? (parseRetryAfter(res.headers) ?? backoffWithJitter(attempt))
            : backoffWithJitter(attempt);
        await this.delay(wait);
        continue;
      }

      const json = (await res.json().catch(() => ({}))) as T;
      return { status: res.status, json };
    }
  }

  async validateAuth(): Promise<string | null> {
    const { status } = await this.requestJson('GET', '/api/v1/collections');
    if (status === 200) return 'Connected';
    return null;
  }

  async listCollections(): Promise<Collection[] | null> {
    const { status, json } = await this.requestJson<{ data?: Collection[] }>(
      'GET',
      '/api/v1/collections'
    );
    if (status !== 200 || !json?.data) return null;
    return json.data;
  }

  async getDocument(id: string): Promise<Document | null> {
    const { status, json } = await this.requestJson<{ data?: Document }>(
      'GET',
      `/api/v1/documents/${encodeURIComponent(id)}`
    );
    if (status !== 200 || !json?.data) return null;
    return json.data as Document;
  }

  async createDocument(params: {
    title: string;
    text: string;
    collectionId: string;
    publish: boolean;
    parentDocumentId?: string;
    tags?: string[];
  }): Promise<Document | null> {
    const { status, json } = await this.requestJson<{ data?: Document }>(
      'POST',
      '/api/v1/documents',
      {
        title: params.title,
        collectionId: params.collectionId,
        parentDocumentId: params.parentDocumentId,
        text: params.text,
        publish: params.publish,
        // Only send when defined: undefined leaves tags untouched server-side.
        ...(params.tags !== undefined ? { tags: params.tags } : {}),
      }
    );
    if ((status !== 200 && status !== 201) || !json?.data) return null;
    return json.data as Document;
  }

  async updateDocument(params: {
    id: string;
    title: string;
    text: string;
    publish: boolean;
    tags?: string[];
  }): Promise<Document | null> {
    const { status, json } = await this.requestJson<{
      data?: Document;
      code?: string;
      unsupportedInMarkdown?: string[];
    }>('PATCH', `/api/v1/documents/${encodeURIComponent(params.id)}`, {
      title: params.title,
      text: params.text,
      published: params.publish,
      ...(params.tags !== undefined ? { tags: params.tags } : {}),
    });
    // 409 with this code means the push WOULD have destroyed content — report
    // it instead of returning null (which the caller turns into a generic
    // "Update failed" with no reason).
    if (status === 409 && json?.code === 'LOSSY_MARKDOWN_REPLACE') {
      throw new LossyMarkdownReplaceError(json.unsupportedInMarkdown ?? []);
    }
    if (status !== 200 || !json?.data) return null;
    return json.data as Document;
  }

  async searchDocumentByTitle(
    title: string,
    collectionId: string,
    parentDocumentId?: string
  ): Promise<Document | null> {
    // Targeted server-side lookup (O1): the API now filters by exact
    // case-insensitive title (+ parentDocumentId when known), so this is a
    // SINGLE bounded request instead of paging the whole collection. That kills
    // both the O(N²) request storm (A1) and the old 2000-document cap (A3).
    const qs = new URLSearchParams({ collectionId, title, limit: '20' });
    if (parentDocumentId) qs.set('parentDocumentId', parentDocumentId);

    const { status, json } = await this.requestJson<{ data?: Document[] }>(
      'GET',
      `/api/v1/documents?${qs.toString()}`
    );
    if (status !== 200 || !json?.data) return null;

    // Defensive client-side match: confirm exact title + parent. For a root-level
    // lookup (no parentDocumentId) the server can't express "parent IS NULL", so
    // it returns title matches at any level — we disambiguate to the root here.
    const wantParent = parentDocumentId ?? undefined;
    const wantTitle = title.toLowerCase();
    return (
      json.data.find((d) => {
        const t = d.title?.toLowerCase() ?? '';
        const p = (d.parentDocumentId ?? undefined) as string | undefined;
        return t === wantTitle && p === wantParent;
      }) ?? null
    );
  }

  async createAttachment(params: {
    name: string;
    contentType: string;
    size: number;
    documentId?: string;
  }): Promise<AttachmentsCreate200Data | null> {
    return {
      uploadUrl: '/api/attachments.upload',
      form: { documentId: params.documentId ?? '' },
    };
  }

  abstract uploadAttachmentToStorage(
    uploadUrl: string,
    form: Record<string, unknown>,
    fileData: ArrayBuffer,
    contentType: string
  ): Promise<string | null>;
}
