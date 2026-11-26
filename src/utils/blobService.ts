/**
 * BlobService — stores images as Blobs in a dedicated IndexedDB table,
 * keyed by SHA-256 hash for deduplication. Block/page records store only
 * a lightweight "blob://<hash>" reference string.
 */
import { db } from '../db/database';
import { useSecurityStore } from '../stores/securityStore';
import { encryptBlobTransferable, decryptBlobTransferable } from './cryptoWorker';

// In-memory cache: hash → objectURL (bounded to avoid unbounded memory growth)
const MAX_URL_CACHE = 200;
const urlCache = new Map<string, string>();

/**
 * Revokes all cached object URLs (e.g., on vault lock).
 */
export function revokeAllBlobUrls(): void {
  for (const url of urlCache.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore in non-DOM test environments
    }
  }
  urlCache.clear();
}

function setCachedUrl(hash: string, url: string): void {
  if (urlCache.size >= MAX_URL_CACHE && !urlCache.has(hash)) {
    const oldestKey = urlCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldUrl = urlCache.get(oldestKey);
      urlCache.delete(oldestKey);
      if (oldUrl) {
        try { URL.revokeObjectURL(oldUrl); } catch { /* ignore */ }
      }
    }
  }
  urlCache.set(hash, url);
}

/**
 * Computes a hex SHA-256 hash of an ArrayBuffer.
 */
async function hashBuffer(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Stores a File/Blob in the blobs table, deduplicating by content hash.
 * Encrypts the blob payload when the vault is unlocked.
 */
export async function storeBlob(file: File | Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hash = await hashBuffer(buffer);
  const mimeType = file.type || 'application/octet-stream';

  const existing = await db.blobs.get(hash);
  if (!existing) {
    const key = useSecurityStore.getState().derivedKey;
    if (key) {
      const { buffer: encBuffer, iv } = await encryptBlobTransferable(buffer, key);
      await db.blobs.put({
        hash,
        blob: new Blob([encBuffer], { type: 'application/octet-stream' }),
        iv: Array.from(iv),
        _isEncrypted: true,
        mimeType,
        size: buffer.byteLength,
        createdAt: Date.now(),
      } as any);
    } else {
      await db.blobs.put({
        hash,
        blob: new Blob([buffer], { type: mimeType }),
        mimeType,
        size: buffer.byteLength,
        createdAt: Date.now(),
      } as any);
    }
  }

  return `blob://${hash}`;
}

async function resolveDecryptedBlob(record: any): Promise<Blob | null> {
  if (!record || !record.blob) return null;
  if (!record._isEncrypted) return record.blob;
  const key = useSecurityStore.getState().derivedKey;
  if (!key || !record.iv) return null;
  try {
    const cipherBuf = await record.blob.arrayBuffer();
    const { buffer } = await decryptBlobTransferable(cipherBuf, new Uint8Array(record.iv), key);
    return new Blob([buffer], { type: record.mimeType || 'application/octet-stream' });
  } catch {
    return null;
  }
}

/**
 * Resolves a "blob://<hash>" reference to a renderable object URL.
 * Uses a bounded in-memory cache to avoid recreating URLs.
 */
export async function loadBlobUrl(ref: string | null | undefined): Promise<string | null> {
  if (!ref) return null;

  if (!ref.startsWith('blob://')) return ref;

  const hash = ref.slice(7);

  if (urlCache.has(hash)) return urlCache.get(hash)!;

  const record: any = await db.blobs.get(hash);
  const resolvedBlob = await resolveDecryptedBlob(record);
  if (!resolvedBlob) return null;

  const url = URL.createObjectURL(resolvedBlob);
  setCachedUrl(hash, url);
  return url;
}

/**
 * Checks if a string is a blob reference.
 */
export function isBlobRef(src: any): boolean {
  return typeof src === 'string' && src.startsWith('blob://');
}

/**
 * Resolves a blob reference to a base64 data URL (for backup export).
 */
export async function blobRefToDataUrl(ref: string | null | undefined): Promise<string | null> {
  if (!ref || !ref.startsWith('blob://')) return ref || null;
  const hash = ref.slice(7);
  const record: any = await db.blobs.get(hash);
  const resolvedBlob = await resolveDecryptedBlob(record);
  if (!resolvedBlob) return null;

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(resolvedBlob);
  });
}
