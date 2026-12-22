import { createId, createPage, createBlock } from './helpers';
import { db, extractWords } from '../db/database';
import { usePageStore } from '../stores/pageStore';
import { useSecurityStore } from '../stores/securityStore';
import { SecurityService } from './securityService';
import { sanitize, sanitizeObject, sanitizeUrl } from './sanitizer';
import { generateEvenKeys } from '../core/sortKeyCompaction';
import type { Page } from '../types';

const MAX_DECOMPRESSED_BYTES = 5 * 1024 * 1024; // 5MB cap against decompression bombs

export interface SnapshotPayload {
  title: string;
  icon?: string;
  coverImage?: string | null;
  fullWidth?: boolean;
  blocks?: any[];
  [key: string]: any;
}

/**
 * Compresses an object into a compact, URL-safe Base64 string.
 * Uses browser-native CompressionStream('gzip') when available.
 */
export async function compressSnapshot(payload: any): Promise<string> {
  try {
    const jsonString = JSON.stringify(payload);

    if (typeof CompressionStream !== 'undefined') {
      const stream = new Blob([jsonString]).stream();
      const compressedStream = stream.pipeThrough(new CompressionStream('gzip'));
      const chunks: Uint8Array[] = [];
      const reader = compressedStream.getReader();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) chunks.push(value);
      }

      const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
      const uint8 = new Uint8Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        uint8.set(chunk, offset);
        offset += chunk.length;
      }

      let binary = '';
      const len = uint8.byteLength;
      for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(uint8[i]);
      }
      return 'gz:' + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    // Fallback: URL-safe Base64 encoded JSON
    const utf8Bytes = new TextEncoder().encode(jsonString);
    let binary = '';
    for (let i = 0; i < utf8Bytes.length; i++) {
      binary += String.fromCharCode(utf8Bytes[i]);
    }
    return 'raw:' + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch (err) {
    console.error('Failed to compress snapshot:', err);
    throw err;
  }
}

function sanitizeSnapshot(raw: any): SnapshotPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  return {
    ...raw,
    title: typeof raw.title === 'string' ? sanitize(raw.title) : '',
    icon: typeof raw.icon === 'string' ? sanitize(raw.icon) : '📄',
    coverImage: typeof raw.coverImage === 'string' && raw.coverImage.trim()
      ? sanitizeUrl(raw.coverImage)
      : null,
    fullWidth: raw.fullWidth !== false,
    blocks: Array.isArray(raw.blocks)
      ? raw.blocks
          .filter((b: any) => b && typeof b === 'object')
          .map((b: any) => ({
            ...b,
            type: typeof b.type === 'string' ? sanitize(b.type) : 'text',
            content: typeof b.content === 'string' ? sanitize(b.content) : '',
            properties: b.properties && typeof b.properties === 'object' ? sanitizeObject(b.properties) : {},
          }))
      : [],
  };
}

/**
 * Decompresses a URL-safe Base64 string back into the original object.
 */
export async function decompressSnapshot(encodedString: string | null | undefined): Promise<any> {
  try {
    if (!encodedString) return null;

    if (encodedString.startsWith('gz:')) {
      const base64url = encodedString.slice(3);
      let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
      while (base64.length % 4) {
        base64 += '=';
      }
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      const stream = new Blob([bytes]).stream();
      const decompressedStream = stream.pipeThrough(new DecompressionStream('gzip'));
      const reader = decompressedStream.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_DECOMPRESSED_BYTES) {
            await reader.cancel();
            throw new Error('Decompressed snapshot exceeds maximum allowed size (5MB).');
          }
          chunks.push(value);
        }
      }
      const combined = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const text = new TextDecoder().decode(combined);
      return sanitizeSnapshot(JSON.parse(text));
    }

    if (encodedString.startsWith('raw:')) {
      const base64url = encodedString.slice(4);
      let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
      while (base64.length % 4) {
        base64 += '=';
      }
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const text = new TextDecoder().decode(bytes);
      return sanitizeSnapshot(JSON.parse(text));
    }

    // Try legacy / direct JSON parse
    return sanitizeSnapshot(JSON.parse(decodeURIComponent(atob(encodedString))));
  } catch (err) {
    console.error('Failed to decompress snapshot:', err);
    return null;
  }
}

/**
 * Clones a snapshot into the user's local Dexie IndexedDB workspace.
 * Returns the cloned page object.
 */
export async function cloneSnapshotToWorkspace(snapshot: SnapshotPayload): Promise<Page> {
  if (!snapshot || typeof snapshot !== 'object' || snapshot.title === undefined) {
    throw new Error('Invalid snapshot data for workspace cloning.');
  }

  const newPageId = createId();
  const now = Date.now();

  const safeTitle = typeof snapshot.title === 'string' ? sanitize(snapshot.title) : '';
  const safeIcon = typeof snapshot.icon === 'string' ? sanitize(snapshot.icon) : '📄';
  const safeCover = typeof snapshot.coverImage === 'string' && snapshot.coverImage.trim()
    ? sanitizeUrl(snapshot.coverImage)
    : null;

  const newPage = createPage({
    id: newPageId,
    title: safeTitle,
    icon: safeIcon || '📄',
    coverImage: safeCover === '#' ? null : safeCover,
    fullWidth: snapshot.fullWidth !== false,
    createdAt: now,
    updatedAt: now,
    lastViewedAt: now,
  });

  const oldToNewBlockMap: Record<string, string> = {};
  const rawBlocks = Array.isArray(snapshot.blocks) ? snapshot.blocks : [];
  const evenKeys = generateEvenKeys(rawBlocks.length);

  // Pass 1: allocate fresh IDs so forward parentId references resolve
  const blockIds = rawBlocks.map((b) => {
    const newId = createId();
    if (b && b.id) {
      oldToNewBlockMap[b.id] = newId;
    }
    return newId;
  });

  // Pass 2: construct sanitized blocks with remapped parentId and unique sortOrder
  const newBlocks = rawBlocks.map((b, idx) => {
    const newId = blockIds[idx];
    const remappedParentId = b?.parentId ? (oldToNewBlockMap[b.parentId] || null) : null;
    const safeType = typeof b?.type === 'string' ? sanitize(b.type) : 'text';
    const safeContent = typeof b?.content === 'string' ? sanitize(b.content) : '';
    const safeProps = b?.properties && typeof b.properties === 'object' ? sanitizeObject(b.properties) : {};

    return createBlock(newPageId, (safeType || 'text') as any, {
      id: newId,
      parentId: remappedParentId,
      content: safeContent,
      properties: safeProps,
      sortOrder: b?.sortOrder || evenKeys[idx] || 'm',
      createdAt: now,
      updatedAt: now,
    });
  });

  const { derivedKey, hmacKey } = useSecurityStore.getState();

  let pageToPut: any = newPage;
  let blocksToPut: any[] = newBlocks;
  if (derivedKey) {
    const encTitle = newPage.title ? await SecurityService.encrypt(newPage.title, derivedKey) : newPage.title;
    pageToPut = { ...newPage, title: encTitle, _isEncrypted: true };
    blocksToPut = await Promise.all(newBlocks.map(async (blk: any) => {
      const words = hmacKey
        ? (await Promise.all(extractWords(blk.content).map(w => SecurityService.hmacWord(w, hmacKey)))).filter(Boolean)
        : [];
      const content = blk.content ? await SecurityService.encrypt(blk.content, derivedKey) : blk.content;
      const properties = blk.properties && typeof blk.properties === 'object'
        ? await SecurityService.encrypt(JSON.stringify(blk.properties), derivedKey)
        : blk.properties;
      return { ...blk, content, properties, words, _isEncrypted: true };
    }));
  }

  await db.pages.put(pageToPut);
  if (blocksToPut.length > 0) {
    await db.blocks.bulkPut(blocksToPut);
  }

  const pageStore = usePageStore.getState();
  if (pageStore?.loadPages) {
    await pageStore.loadPages();
  }

  return newPage;
}
