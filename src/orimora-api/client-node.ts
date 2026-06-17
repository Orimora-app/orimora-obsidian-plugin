import { OrimoraApiBase } from './api-base';

/**
 * Node.js variant of the Orimora API client. Used by the standalone CLI in
 * `run.ts` (the in-Obsidian client lives in `src/orimora-client.ts` and uses
 * Obsidian's `requestUrl`).
 */
export class OrimoraClientNode extends OrimoraApiBase {
  constructor(baseUrl: string, apiKey: string) {
    super(baseUrl, apiKey);
  }

  override async uploadAttachmentToStorage(
    uploadUrl: string,
    form: Record<string, unknown>,
    fileData: ArrayBuffer,
    contentType: string
  ): Promise<string | null> {
    const absoluteUrl = uploadUrl.startsWith('http')
      ? uploadUrl
      : `${this.baseUrl}${uploadUrl.startsWith('/') ? '' : '/'}${uploadUrl}`;

    const formData = new FormData();
    for (const [key, value] of Object.entries(form)) {
      formData.append(key, String(value));
    }
    formData.append('file', new Blob([fileData], { type: contentType }), 'upload');

    const headers: Record<string, string> = {};
    if (!uploadUrl.startsWith('http')) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    try {
      const res = await fetch(absoluteUrl, {
        method: 'POST',
        headers,
        body: formData,
      });
      if (!res.ok) return null;
      const parsed = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        data?: { url?: string };
      };
      const rawUrl = parsed?.ok === true ? parsed.data?.url : undefined;
      if (!rawUrl) return null;
      if (rawUrl.startsWith('http')) return rawUrl;
      return `${this.baseUrl}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
    } catch {
      return null;
    }
  }
}
