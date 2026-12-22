import { db } from '../db/database';
import { SecurityService } from './securityService';

export interface SerializedBlobRecord {
  hash: string;
  base64: string;
  mimeType: string;
  size: number;
  createdAt: number;
  _isEncrypted?: boolean;
  iv?: number[];
}

export interface WorkspaceBackupPayload {
  pages: any[];
  blocks: any[];
  databaseRows: any[];
  databaseCells: any[];
  relations: any[];
  trackers: any[];
  entries: any[];
  blobs: SerializedBlobRecord[];
  exportedAt: string;
  version: string;
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    } catch {
      resolve(null);
    }
  });
}

function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/octet-stream'): { blob: Blob; mimeType: string } | null {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return null;
  }
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;

  const header = dataUrl.slice(5, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const isBase64 = /;base64$/i.test(header);
  const mimePart = header.replace(/;base64$/i, '').trim() || fallbackMime;

  try {
    if (isBase64) {
      const binary = atob(payload);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return { blob: new Blob([bytes], { type: mimePart }), mimeType: mimePart };
    }
    const decoded = decodeURIComponent(payload);
    return { blob: new Blob([decoded], { type: mimePart }), mimeType: mimePart };
  } catch {
    return null;
  }
}

/**
 * Shared workspace export builder used by Sidebar, DataTab JSON export,
 * and portable encrypted `.maniac` vault export. Preserves `_isEncrypted`, `iv`, `size`, and `relations`.
 */
export async function exportWorkspaceData(): Promise<WorkspaceBackupPayload> {
  const [pages, blocks, trackers, entries, blobsRaw, databaseRows, databaseCells, relations] = await Promise.all([
    db.pages.toArray(),
    db.blocks.toArray(),
    db.trackers.toArray(),
    db.tracker_entries.toArray(),
    db.blobs.toArray(),
    db.database_rows.toArray(),
    db.database_cells.toArray(),
    db.relations.toArray(),
  ]);

  const blobs: SerializedBlobRecord[] = [];
  for (const b of blobsRaw as any[]) {
    if (!b || !b.hash || !b.blob) continue;
    const base64 = await blobToDataUrl(b.blob);
    if (!base64) continue;
    blobs.push({
      hash: b.hash,
      base64,
      mimeType: b.mimeType || b.blob.type || 'application/octet-stream',
      size: typeof b.size === 'number' ? b.size : b.blob.size,
      createdAt: typeof b.createdAt === 'number' ? b.createdAt : Date.now(),
      ...(b._isEncrypted ? { _isEncrypted: true } : {}),
      ...(Array.isArray(b.iv) ? { iv: b.iv } : {}),
    });
  }

  return {
    pages,
    blocks,
    databaseRows,
    databaseCells,
    relations,
    trackers,
    entries,
    blobs,
    exportedAt: new Date().toISOString(),
    version: '2.0',
  };
}

/**
 * Converts serialized backup blobs back into Dexie blob records strictly from `data:` URIs
 * (never calling `fetch()` on untrusted URLs), preserving `_isEncrypted`, `iv`, and `size`.
 */
export function deserializeBackupBlobs(serializedBlobs: any[]): any[] {
  if (!Array.isArray(serializedBlobs)) return [];
  const out: any[] = [];
  for (const b of serializedBlobs) {
    if (!b || typeof b.hash !== 'string' || typeof b.base64 !== 'string') continue;
    const decoded = dataUrlToBlob(b.base64, typeof b.mimeType === 'string' ? b.mimeType : 'application/octet-stream');
    if (!decoded) continue;
    const isEncrypted = Boolean(b._isEncrypted && Array.isArray(b.iv) && b.iv.length > 0);
    out.push({
      hash: b.hash,
      blob: decoded.blob,
      mimeType: typeof b.mimeType === 'string' ? b.mimeType : decoded.mimeType,
      size: typeof b.size === 'number' ? b.size : decoded.blob.size,
      createdAt: typeof b.createdAt === 'number' ? b.createdAt : Date.now(),
      ...(isEncrypted ? { _isEncrypted: true, iv: b.iv } : {}),
    });
  }
  return out;
}

const BLOB_REF_REGEX = /blob:\/\/([a-f0-9]{16,128}|[a-zA-Z0-9_-]+)/gi;

function extractBlobHashesFromValue(val: any, out: Set<string>): void {
  if (!val) return;
  if (typeof val === 'string') {
    BLOB_REF_REGEX.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = BLOB_REF_REGEX.exec(val)) !== null) {
      if (m[1]) out.add(m[1]);
    }
    return;
  }
  if (Array.isArray(val)) {
    for (const item of val) extractBlobHashesFromValue(item, out);
    return;
  }
  if (typeof val === 'object') {
    for (const key of Object.keys(val)) {
      extractBlobHashesFromValue(val[key], out);
    }
  }
}

/**
 * Collects every referenced `blob://<hash>` across pages, ALL block types
 * (images, PDFs, audio, video, files, embeds, etc.), and database cells.
 * Returns `{ hashes, hasUnreadableEncrypted }` — if encrypted records cannot be read
 * because the key is unavailable, GC MUST NOT delete blobs blindly.
 */
export async function collectReferencedBlobHashes(
  pages: any[],
  blocks: any[],
  databaseCells: any[],
  derivedKey?: CryptoKey | null
): Promise<{ hashes: Set<string>; hasUnreadableEncrypted: boolean }> {
  const hashes = new Set<string>();
  let hasUnreadableEncrypted = false;

  for (const p of pages) {
    extractBlobHashesFromValue(p.coverImage, hashes);
  }

  for (const b of blocks) {
    if (b.properties?.hash && typeof b.properties.hash === 'string') {
      hashes.add(b.properties.hash);
    }
    if (b._isEncrypted) {
      if (!derivedKey) {
        hasUnreadableEncrypted = true;
        continue;
      }
      if (typeof b.content === 'string' && SecurityService.isEncrypted(b.content)) {
        const dec = await SecurityService.decrypt(b.content, derivedKey);
        if (dec === null) hasUnreadableEncrypted = true;
        else extractBlobHashesFromValue(dec, hashes);
      } else {
        extractBlobHashesFromValue(b.content, hashes);
      }
      if (typeof b.properties === 'string' && SecurityService.isEncrypted(b.properties)) {
        const dec = await SecurityService.decrypt(b.properties, derivedKey);
        if (dec === null) hasUnreadableEncrypted = true;
        else {
          try {
            const parsed = JSON.parse(dec);
            extractBlobHashesFromValue(parsed, hashes);
            if (typeof parsed?.hash === 'string') hashes.add(parsed.hash);
          } catch {
            extractBlobHashesFromValue(dec, hashes);
          }
        }
      } else {
        extractBlobHashesFromValue(b.properties, hashes);
      }
    } else {
      extractBlobHashesFromValue(b.content, hashes);
      extractBlobHashesFromValue(b.properties, hashes);
    }
    extractBlobHashesFromValue(b.richText, hashes);
  }

  for (const c of databaseCells) {
    if (c._isEncrypted && typeof c.value === 'string' && SecurityService.isEncrypted(c.value)) {
      if (!derivedKey) {
        hasUnreadableEncrypted = true;
        continue;
      }
      const dec = await SecurityService.decrypt(c.value, derivedKey);
      if (dec === null) hasUnreadableEncrypted = true;
      else extractBlobHashesFromValue(dec, hashes);
    } else {
      extractBlobHashesFromValue(c.value, hashes);
    }
  }

  return { hashes, hasUnreadableEncrypted };
}
