import { requestUrl, type RequestUrlParam } from 'obsidian';
import type { Transport } from './orimora-api/types';
import { OrimoraApiBase } from './orimora-api/api-base';
import { logger } from './utils/logger';

export type { Collection, Document, AttachmentsCreate200Data } from './orimora-api/api-base';

const obsidianTransport: Transport = async (url, init) => {
  const params: RequestUrlParam = {
    url,
    method: init.method,
    headers: init.headers,
    body: init.body,
    throw: false,
  };

  const response = await requestUrl(params);

  return {
    status: response.status,
    headers: new Headers(response.headers),
    json: async () => response.json,
  };
};

export class OrimoraClient extends OrimoraApiBase {
  constructor(baseUrl: string, apiKey: string) {
    let normalizedUrl: string;
    try {
      const parsed = new URL(baseUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Invalid protocol');
      }
      normalizedUrl = parsed.origin;
    } catch {
      normalizedUrl = baseUrl.replace(/\/$/, '');
    }
    super(normalizedUrl, apiKey, obsidianTransport);
  }

  async uploadAttachmentToStorage(
    uploadUrl: string,
    form: Record<string, unknown>,
    fileData: ArrayBuffer,
    contentType: string
  ): Promise<string | null> {
    try {
      const isLocalStorage = !uploadUrl.startsWith('http');
      const absoluteUrl = isLocalStorage
        ? `${this.baseUrl}${uploadUrl.startsWith('/') ? '' : '/'}${uploadUrl}`
        : uploadUrl;

      const boundary = `----FormBoundary${Math.random().toString(36).slice(2)}`;
      const parts: Uint8Array[] = [];
      const enc = new TextEncoder();

      for (const [key, value] of Object.entries(form)) {
        parts.push(
          enc.encode(
            `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${String(value)}\r\n`
          )
        );
      }
      parts.push(
        enc.encode(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="upload"\r\nContent-Type: ${contentType}\r\n\r\n`
        )
      );
      parts.push(new Uint8Array(fileData));
      parts.push(enc.encode(`\r\n--${boundary}--\r\n`));

      const totalLength = parts.reduce((sum, p) => sum + p.byteLength, 0);
      const body = new Uint8Array(totalLength);
      let offset = 0;
      for (const part of parts) {
        body.set(part, offset);
        offset += part.byteLength;
      }

      const headers: Record<string, string> = {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
      };
      if (isLocalStorage) {
        headers['Authorization'] = `Bearer ${this.apiKey}`;
      }

      const response = await requestUrl({
        url: absoluteUrl,
        method: 'POST',
        headers,
        body: body.buffer,
        throw: false,
      });
      if (response.status < 200 || response.status >= 300) return null;
      const parsed = response.json as { ok?: boolean; data?: { url?: string } };
      const rawUrl = parsed?.ok === true ? parsed.data?.url : undefined;
      if (!rawUrl) return null;
      if (rawUrl.startsWith('http')) return rawUrl;
      return `${this.baseUrl}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
    } catch (e) {
      logger.error('Attachment upload exception', e);
      return null;
    }
  }
}
