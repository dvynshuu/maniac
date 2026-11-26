import { db, extractWords } from '../db/database';
import { SecurityService } from '../utils/securityService';

// State
let derivedKey = null;
let hmacKey = null;

// Word HMAC Cache (LRU) to eliminate thousands of redundant crypto sign calls
const HMAC_CACHE_MAX = 5000;
const hmacWordCache = new Map();

async function getOrComputeHmacWord(word, key) {
  if (hmacWordCache.has(word)) {
    const cached = hmacWordCache.get(word);
    hmacWordCache.delete(word);
    hmacWordCache.set(word, cached);
    return cached;
  }

  const hash = await SecurityService.hmacWord(word, key);
  if (hash) {
    if (hmacWordCache.size >= HMAC_CACHE_MAX) {
      const oldestKey = hmacWordCache.keys().next().value;
      hmacWordCache.delete(oldestKey);
    }
    hmacWordCache.set(word, hash);
  }
  return hash;
}

// Batching queue
let pendingQueue = new Map(); // table -> Map<id, { op, payload }>
let flushTimer = null;
const FLUSH_INTERVAL = 300; // ms
let flushCounter = 0;
let isFlushing = false;
let flushPendingRerun = false;
let activeFlushPromise = null;

// Cross-tab broadcast channel
const channel = new BroadcastChannel('maniac-sync');

self.onmessage = async (e) => {
  const { type, payload } = e.data;

  if (type === 'INIT_KEYS') {
    const nextDerived = payload.derivedKey || null;
    const nextHmac = payload.hmacKey || null;
    // If locking (clearing derivedKey), flush any queued mutations with the current key before clearing keys
    if (!nextDerived && derivedKey && (pendingQueue.size > 0 || isFlushing)) {
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      await flushQueue();
    }
    if (derivedKey !== nextDerived || hmacKey !== nextHmac || !nextDerived) {
      hmacWordCache.clear();
    }
    derivedKey = nextDerived;
    hmacKey = nextHmac;
    return;
  }

  if (type === 'ENQUEUE_OP') {
    const { op } = payload;
    enqueueOperation(op);
  }

  // Handle zero-copy Transferable ArrayBuffer payloads for encrypted blobs
  if (type === 'TRANSFER_BLOB' || type === 'ENQUEUE_BLOB') {
    const { hash, buffer, mimeType, size } = payload;
    if (buffer instanceof ArrayBuffer && hash) {
      await db.blobs.put({
        hash,
        blob: new Blob([new Uint8Array(buffer)], { type: mimeType || 'application/octet-stream' }),
        mimeType: mimeType || 'application/octet-stream',
        size: size || buffer.byteLength,
        createdAt: Date.now()
      });
      self.postMessage({ type: 'BLOB_SAVED', payload: { hash } });
    }
    return;
  }

  if (type === 'GET_BLOB_TRANSFER') {
    const { hash } = payload;
    const record = await db.blobs.get(hash);
    if (record && record.blob) {
      const buffer = await record.blob.arrayBuffer();
      try {
        self.postMessage(
          { type: 'BLOB_TRANSFERRED', payload: { hash, buffer, mimeType: record.mimeType, size: record.size } },
          [buffer]
        );
      } catch {
        self.postMessage({
          type: 'BLOB_TRANSFERRED',
          payload: { hash, buffer, mimeType: record.mimeType, size: record.size }
        });
      }
    } else {
      self.postMessage({ type: 'BLOB_TRANSFERRED', payload: { hash, buffer: null } });
    }
    return;
  }
  
  if (type === 'FORCE_FLUSH') {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    await flushQueue();
  }
};

function enqueueOperation(operation) {
  if (!operation) return;
  const { entityType, entityId, op, payload, meta } = operation;

  if (!entityId || entityId === 'undefined' || entityId === 'null') {
    console.warn('[PersistenceWorker] Ignored operation with invalid entityId:', operation);
    return;
  }
  
  // 1. Enqueue the opLog append only for domain entities (block, page), not raw CRDT keystrokes
  if (entityType === 'block' || entityType === 'BLOCK' || entityType === 'page' || entityType === 'PAGE') {
    if (!pendingQueue.has('operations')) pendingQueue.set('operations', new Map());
    pendingQueue.get('operations').set(operation.id || `${Date.now()}-${Math.random()}`, { op: 'create', payload: operation });
  }

  // 2. Determine target table for the actual entity
  let table = null;
  if (entityType === 'block' || entityType === 'BLOCK') table = 'blocks';
  else if (entityType === 'page' || entityType === 'PAGE') table = 'pages';
  else if (entityType === 'CRDT') table = 'crdt_updates';

  if (!table) {
    scheduleFlush();
    return;
  }

  if (!pendingQueue.has(table)) {
    pendingQueue.set(table, new Map());
  }

  const tableQueue = pendingQueue.get(table);

  const opUpper = String(op).toUpperCase();

  if (opUpper === 'DELETE') {
    tableQueue.set(entityId, { op: opUpper, meta });
  } else if (opUpper === 'UPDATE' || opUpper === 'REORDER' || opUpper === 'CHANGE_TYPE') {
    if (tableQueue.has(entityId)) {
      const existing = tableQueue.get(entityId);
      if (existing.op === 'DELETE') {
        // If it was deleted, an update is ignored
      } else {
        const prevProps = existing.payload?.properties;
        const nextProps = payload?.properties;
        const mergedProps = (prevProps && typeof prevProps === 'object' && !Array.isArray(prevProps) &&
          nextProps && typeof nextProps === 'object' && !Array.isArray(nextProps))
          ? { ...prevProps, ...nextProps }
          : (nextProps !== undefined ? nextProps : prevProps);
        tableQueue.set(entityId, {
          op: existing.op,
          payload: {
            ...existing.payload,
            ...payload,
            ...(mergedProps !== undefined ? { properties: mergedProps } : {})
          },
          meta: { ...existing.meta, ...meta }
        });
      }
    } else {
      tableQueue.set(entityId, { op: opUpper, payload: { ...payload }, meta });
    }
  } else if (opUpper === 'CREATE' || opUpper === 'CRDT_UPDATE') {
    tableQueue.set(entityId, { op: opUpper, payload: { ...payload }, meta });
  }

  scheduleFlush();
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushQueue();
  }, FLUSH_INTERVAL);
}

async function encryptForDB(data, isBlock) {
  const dbObj = { ...data };

  if (derivedKey) {
    if (isBlock) {
      if (dbObj.content !== undefined && typeof dbObj.content === 'string') {
        if (!SecurityService.isEncrypted(dbObj.content)) {
          if (hmacKey) {
            const words = extractWords(dbObj.content);
            const hashed = await Promise.all(words.map(w => getOrComputeHmacWord(w, hmacKey)));
            dbObj.words = hashed.filter(Boolean);
          } else {
            dbObj.words = [];
          }
          if (dbObj.content.length > 0) {
            dbObj.content = await SecurityService.encrypt(dbObj.content, derivedKey);
          }
        }
      }
      if (dbObj.properties !== undefined) {
        if (typeof dbObj.properties === 'object' && dbObj.properties !== null) {
          dbObj.properties = await SecurityService.encrypt(JSON.stringify(dbObj.properties), derivedKey);
        } else if (typeof dbObj.properties === 'string' && !SecurityService.isEncrypted(dbObj.properties)) {
          dbObj.properties = await SecurityService.encrypt(dbObj.properties, derivedKey);
        }
      }
    } else {
      if (dbObj.title !== undefined && typeof dbObj.title === 'string') {
        if (!SecurityService.isEncrypted(dbObj.title)) {
          dbObj.title = await SecurityService.encrypt(dbObj.title, derivedKey);
        }
      }
    }
    dbObj._isEncrypted = true;
  } else {
    if (isBlock && dbObj.content !== undefined && typeof dbObj.content === 'string') {
      dbObj.words = extractWords(dbObj.content);
    }
  }

  return dbObj;
}

async function flushQueue() {
  if (isFlushing) {
    flushPendingRerun = true;
    return activeFlushPromise;
  }

  isFlushing = true;
  activeFlushPromise = (async () => {
    try {
      do {
        flushPendingRerun = false;
        await _doFlushQueue();
      } while (flushPendingRerun && pendingQueue.size > 0);
    } finally {
      isFlushing = false;
      activeFlushPromise = null;
    }
  })();
  return activeFlushPromise;
}

async function _doFlushQueue() {
  if (pendingQueue.size === 0) return;

  const snapshot = pendingQueue;
  pendingQueue = new Map();

  const transactions = [];
  const broadcastOps = []; // Collect ops to broadcast to other tabs

  try {
    for (const [table, map] of snapshot) {
      const isBlock = table === 'blocks';
      for (const [id, item] of map) {
        if (!id || id === 'undefined' || id === 'null') {
          console.warn(`[PersistenceWorker] Skipping invalid item with id "${id}" on table "${table}"`);
          continue;
        }

        const { op, payload, meta } = item;

        transactions.push(async () => {
          const opUpper = String(op).toUpperCase();
          try {
            if (opUpper === 'DELETE') {
              await db[table].delete(id);
              if (table === 'pages') {
                await db.blocks.where('pageId').equals(id).delete();
              }
              if (meta?.source !== 'remote') {
                broadcastOps.push({ entityType: table === 'blocks' ? 'block' : 'page', entityId: id, op: 'DELETE', tabId: meta?.tabId });
              }
            } else if (opUpper === 'UPDATE' || opUpper === 'REORDER' || opUpper === 'CHANGE_TYPE') {
              let dbPayload = payload;
              if (table === 'blocks' || table === 'pages') {
                const existing = await db[table].get(id);
                if (existing) {
                  let resolvedExistingProps = existing.properties;
                  if (
                    isBlock &&
                    payload?.properties &&
                    typeof payload.properties === 'object' &&
                    typeof existing.properties === 'string' &&
                    SecurityService.isEncrypted(existing.properties) &&
                    derivedKey
                  ) {
                    try {
                      const decProps = await SecurityService.decrypt(existing.properties, derivedKey);
                      resolvedExistingProps = decProps ? JSON.parse(decProps) : {};
                    } catch {
                      resolvedExistingProps = {};
                    }
                  }
                  const mergedProps = (
                    isBlock &&
                    resolvedExistingProps &&
                    typeof resolvedExistingProps === 'object' &&
                    !Array.isArray(resolvedExistingProps) &&
                    payload?.properties &&
                    typeof payload.properties === 'object' &&
                    !Array.isArray(payload.properties)
                  )
                    ? { ...resolvedExistingProps, ...payload.properties }
                    : undefined;
                  const merged = {
                    ...existing,
                    ...payload,
                    ...(mergedProps !== undefined ? { properties: mergedProps } : {})
                  };
                  dbPayload = await encryptForDB(merged, isBlock);
                  await db[table].put(dbPayload);
                } else {
                  dbPayload = await encryptForDB(payload, isBlock);
                  if (dbPayload && dbPayload.id && dbPayload.id !== 'undefined') {
                    await db[table].put(dbPayload);
                  }
                }
              } else {
                await db[table].update(id, dbPayload);
              }
              if (meta?.source !== 'remote') {
                broadcastOps.push({ entityType: table === 'blocks' ? 'block' : 'page', entityId: id, op: 'UPDATE', payload, tabId: meta?.tabId }); 
              }
            } else if (opUpper === 'CREATE') {
              const dbPayload = (table === 'blocks' || table === 'pages') ? await encryptForDB(payload, isBlock) : payload;
              if (dbPayload && dbPayload.id && dbPayload.id !== 'undefined') {
                await db[table].put(dbPayload);
                if (meta?.source !== 'remote') {
                  broadcastOps.push({ entityType: table === 'blocks' ? 'block' : 'page', entityId: id, op: 'CREATE', payload, tabId: meta?.tabId });
                }
              } else {
                console.warn(`[PersistenceWorker] Skipping CREATE with missing/invalid id on table "${table}":`, dbPayload);
              }
            } else if (opUpper === 'CRDT_UPDATE') {
              const targetPageId = payload?.pageId || id;
              if (targetPageId) {
                await db[table].put({
                  id: `${targetPageId}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
                  pageId: targetPageId,
                  update: payload.update,
                  timestamp: Date.now()
                });
                if (meta?.source !== 'remote') {
                  broadcastOps.push({
                    entityType: 'CRDT',
                    entityId: targetPageId,
                    op: 'CRDT_UPDATE',
                    payload: { ...payload, pageId: targetPageId },
                    tabId: meta?.tabId
                  });
                }
              }
            }
          } catch (dbErr) {
            console.error(`[PersistenceWorker] DB error on table "${table}" (op: "${opUpper}", id: "${id}"):`, dbErr, payload);
            throw dbErr;
          }
        });
      }
    }

    // Execute in a single Dexie transaction for atomicity
    const tableNames = Array.from(snapshot.keys());
    const hasPageDelete = snapshot.has('pages') && Array.from(snapshot.get('pages').values()).some((item: any) => String(item?.op).toUpperCase() === 'DELETE');
    if (hasPageDelete && !tableNames.includes('blocks')) {
      tableNames.push('blocks');
    }
    await db.transaction('rw', tableNames.map(t => db[t]), async () => {
      for (const t of transactions) {
        await t();
      }
    });

    // Broadcast AFTER successful commit
    for (const op of broadcastOps) {
      const { tabId: origTabId, ...opData } = op;
      channel.postMessage({
        type: 'OP_COMMITTED',
        operation: { ...opData, meta: { source: 'worker', timestamp: Date.now() } },
        tabId: origTabId || 'worker-tab',
        timestamp: Date.now()
      });
    }

    self.postMessage({ type: 'FLUSH_COMPLETE', timestamp: Date.now() });

    // Periodically prune operations table to keep last 500 records and prevent disk bloat
    flushCounter++;
    if (flushCounter % 20 === 0) {
      db.operations.count().then(count => {
        if (count > 600) {
          const excess = count - 500;
          return db.operations.limit(excess).primaryKeys().then(keys => {
            if (keys.length > 0) return db.operations.bulkDelete(keys);
          });
        }
      }).catch(() => {});
    }

  } catch (error) {
    console.error('[PersistenceWorker] Flush failed:', error?.name, error?.message, error?.stack, error);
    self.postMessage({ type: 'FLUSH_ERROR', error: error?.message || 'Unknown error' });
    // Put valid items back into the queue, avoiding infinite retry on fatal DataErrors
    if (error?.name !== 'DataError') {
      for (const [table, map] of snapshot) {
        if (!pendingQueue.has(table)) pendingQueue.set(table, new Map());
        const currentQueue = pendingQueue.get(table);
        for (const [id, data] of map) {
          if (id && id !== 'undefined' && !currentQueue.has(id)) {
            currentQueue.set(id, data);
          }
        }
      }
      if (pendingQueue.size > 0) {
        scheduleFlush();
      }
    } else {
      console.warn('[PersistenceWorker] Dropped invalid batch due to DataError to avoid infinite retry loop');
    }
  }
}
