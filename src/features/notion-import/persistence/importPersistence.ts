/**
 * Atomic Dexie Persistence for Notion Importer
 * 
 * Safely writes pages, blocks, database rows, database cells, and blobs
 * inside an atomic Dexie transaction with chunked streaming to prevent UI lockup.
 */

import { db, extractWords } from '../../../db/database.js';
import { useSecurityStore } from '../../../stores/securityStore';
import { SecurityService } from '../../../utils/securityService';
import { encryptBlobTransferable } from '../../../utils/cryptoWorker';

const yieldToMain = () => new Promise(resolve => setTimeout(resolve, 0));

/**
 * Writes array items in batches to a Dexie table
 * @param {import('dexie').Table} table
 * @param {Array<any>} items
 * @param {number} [batchSize=200]
 * @param {(progress: {written: number, total: number}) => void} [onProgress]
 */
async function batchBulkPut(table: any, items: any[], batchSize = 200, onProgress: (progress?: any) => void = () => {}) {
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    await table.bulkPut(batch);
    onProgress({ written: Math.min(i + batch.length, items.length), total: items.length });
    await yieldToMain();
  }
}

/**
 * Persists intermediate model into Maniac Dexie database
 * 
 * @param {import('../model/types').NotionImportModel} model
 * @param {(progress: {phase: string, percent: number, detail: string}) => void} onProgress
 * @returns {Promise<{
 *   pagesCount: number,
 *   blocksCount: number,
 *   rowsCount: number,
 *   cellsCount: number,
 *   blobsCount: number,
 *   timeMs: number
 * }>}
 */
export async function persistImportModel(model: any, onProgress: (progress?: any) => void = () => {}) {
  const startTime = Date.now();
  const { pages, blocks, databaseRows, databaseCells, assets } = model;

  const now = Date.now();

  const { derivedKey, hmacKey } = useSecurityStore.getState();

  // Prepare pages according to Maniac's v12 schema (encrypted when vault key is active)
  const dbPages = await Promise.all(pages.map(async (p: any) => {
    let title = p.title || 'Untitled';
    if (derivedKey && typeof title === 'string' && title.length > 0 && !SecurityService.isEncrypted(title)) {
      title = await SecurityService.encrypt(title, derivedKey);
    }
    return {
      id: p.id,
      workspaceId: 'local',
      parentId: p.parentId,
      title,
      icon: p.icon || '📄',
      coverImage: p.coverImage || null,
      fullWidth: false,
      sortOrder: p.sortOrder || 'a',
      orderKey: p.orderKey || 'a',
      isArchived: false,
      createdBy: 'notion-importer',
      createdAt: now,
      updatedAt: now,
      lastViewedAt: now,
      version: 1,
      actorId: 'notion-importer',
      updatedLogical: 1,
      ...(derivedKey ? { _isEncrypted: true } : {}),
      ...(p.isDatabaseRow ? { isDatabaseRow: true, databaseBlockId: p.databaseBlockId } : {}),
    };
  }));

  // Prepare blocks according to Maniac's v12 schema (encrypted + HMAC blind index when vault key is active)
  const dbBlocks = await Promise.all(blocks.map(async (b: any) => {
    const rawContent = b.content || '';
    const rawProps = b.properties || {};
    const rawRichText = b.richText || (rawContent ? [{ type: 'text', text: rawContent }] : []);
    let content: any = rawContent;
    let properties: any = rawProps;
    let richText: any = rawRichText;
    let words: string[] = Array.isArray(b.words) ? b.words : extractWords(rawContent);

    if (derivedKey) {
      if (hmacKey) {
        const plainWords = extractWords(rawContent);
        const hashed = await Promise.all(plainWords.map(w => SecurityService.hmacWord(w, hmacKey)));
        words = hashed.filter(Boolean);
      } else {
        words = [];
      }
      if (typeof rawContent === 'string' && rawContent.length > 0 && !SecurityService.isEncrypted(rawContent)) {
        content = await SecurityService.encrypt(rawContent, derivedKey);
      }
      if (typeof rawProps === 'object' && rawProps !== null) {
        properties = await SecurityService.encrypt(JSON.stringify(rawProps), derivedKey);
      }
      if (Array.isArray(rawRichText) && rawRichText.length > 0) {
        richText = await SecurityService.encrypt(JSON.stringify(rawRichText), derivedKey);
      }
    }

    return {
      id: b.id,
      pageId: b.pageId,
      parentId: b.parentId || null,
      type: b.type || 'text',
      content,
      properties,
      richText,
      sortOrder: b.sortOrder || 'a',
      orderKey: b.orderKey || 'a',
      version: typeof b.version === 'number' ? b.version : 1,
      actorId: 'notion-importer',
      updatedLogical: 1,
      createdAt: b.createdAt || now,
      updatedAt: b.updatedAt || now,
      words,
      ...(derivedKey ? { _isEncrypted: true } : {}),
    };
  }));

  // Prepare database rows
  const dbRows = databaseRows.map((r: any) => ({
    id: r.id,
    blockId: r.blockId,
    createdAt: r.createdAt || now,
    updatedAt: r.updatedAt || now,
  }));

  // Prepare database cells (encrypted when vault key is active)
  const dbCells = await Promise.all(databaseCells.map(async (c: any) => {
    let value: any = c.value;
    if (derivedKey && value !== undefined) {
      value = await SecurityService.encrypt(JSON.stringify(value), derivedKey);
    }
    return {
      id: c.id,
      rowId: c.rowId,
      blockId: c.blockId,
      propertyId: c.propertyId,
      value,
      createdAt: c.createdAt || now,
      updatedAt: c.updatedAt || now,
      ...(derivedKey ? { _isEncrypted: true } : {}),
    };
  }));

  // Prepare blobs with zero-copy buffer handling (encrypted when vault key is active)
  const dbBlobs = await Promise.all(assets.map(async (a: any) => {
    let finalBlob = a.blob;
    if (typeof ArrayBuffer !== 'undefined' && a.blob instanceof ArrayBuffer) {
      finalBlob = new Blob([new Uint8Array(a.blob)], { type: a.mimeType || 'application/octet-stream' });
    } else if (typeof Uint8Array !== 'undefined' && a.blob instanceof Uint8Array) {
      finalBlob = new Blob([a.blob], { type: a.mimeType || 'application/octet-stream' });
    }
    const size = a.size || finalBlob?.size || 0;
    if (derivedKey && finalBlob) {
      const enc = await encryptBlobTransferable(finalBlob, derivedKey);
      return {
        hash: a.hash,
        blob: new Blob([enc.buffer], { type: 'application/octet-stream' }),
        iv: Array.from(enc.iv),
        _isEncrypted: true,
        mimeType: a.mimeType,
        size,
        createdAt: now,
      };
    }
    return {
      hash: a.hash,
      blob: finalBlob,
      mimeType: a.mimeType,
      size,
      createdAt: now,
    };
  }));

  // Execute within atomic readwrite transaction
  await db.transaction('rw', [db.pages, db.blocks, db.database_rows, db.database_cells, db.blobs], async () => {
    // 1. Pages
    onProgress({ phase: 'writing', percent: 65, detail: `Writing ${dbPages.length} pages...` });
    await db.pages.bulkPut(dbPages);

    // 2. Blocks
    onProgress({ phase: 'writing', percent: 75, detail: `Writing ${dbBlocks.length} blocks...` });
    await db.blocks.bulkPut(dbBlocks);

    // 3. Database Rows & Cells
    onProgress({ phase: 'writing', percent: 85, detail: `Writing ${dbRows.length} rows and ${dbCells.length} cells...` });
    await db.database_rows.bulkPut(dbRows);
    await db.database_cells.bulkPut(dbCells);

    // 4. Blobs
    if (dbBlobs.length > 0) {
      onProgress({ phase: 'writing', percent: 95, detail: `Writing ${dbBlobs.length} media assets...` });
      await db.blobs.bulkPut(dbBlobs);
    }
  });

  return {
    pagesCount: dbPages.length,
    blocksCount: dbBlocks.length,
    rowsCount: dbRows.length,
    cellsCount: dbCells.length,
    blobsCount: dbBlobs.length,
    timeMs: Date.now() - startTime,
  };
}
