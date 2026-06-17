/**
 * Minimal hand-written types that replace the ~8k-line orval-generated client.
 * Only the fields actually used in this codebase are declared.
 */

export interface Collection {
  id?: string;
  name?: string;
}

export interface Document {
  id?: string;
  title?: string;
  collectionId?: string | null;
  parentDocumentId?: string | null;
  text?: string;
  /** ISO timestamp of the last server-side modification — used for drift detection. */
  updatedAt?: string;
  /** Monotonic revision counter — exact drift signal (preferred over timestamps). */
  revision?: number;
  /** Flat tag names on the document (returned by the v1 API; unrestricted only). */
  tags?: string[];
}

export interface AttachmentsCreate200Data {
  uploadUrl?: string;
  form?: Record<string, unknown>;
}

/** Pluggable HTTP transport — lets the same client work with native fetch and Obsidian's requestUrl. */
export type Transport = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string }
) => Promise<{ status: number; headers: Headers; json(): Promise<unknown> }>;

export interface IOrimoraApi {
  validateAuth(): Promise<string | null>;
  listCollections(): Promise<Collection[] | null>;
  getDocument(id: string): Promise<Document | null>;
  createDocument(params: {
    title: string;
    text: string;
    collectionId: string;
    publish: boolean;
    parentDocumentId?: string;
    /** Flat tag names. Omit (undefined) to leave tags untouched; [] clears them. */
    tags?: string[];
  }): Promise<Document | null>;
  updateDocument(params: {
    id: string;
    title: string;
    text: string;
    publish: boolean;
    /** Flat tag names. Omit (undefined) to leave tags untouched; [] clears them. */
    tags?: string[];
  }): Promise<Document | null>;
  searchDocumentByTitle(
    title: string,
    collectionId: string,
    parentDocumentId?: string
  ): Promise<Document | null>;
  createAttachment(params: {
    name: string;
    contentType: string;
    size: number;
    documentId?: string;
  }): Promise<AttachmentsCreate200Data | null>;
  uploadAttachmentToStorage(
    uploadUrl: string,
    form: Record<string, unknown>,
    fileData: ArrayBuffer,
    contentType: string
  ): Promise<string | null>;
}
