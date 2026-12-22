/**
 * ─── Command Bus ────────────────────────────────────────────────
 * The single entry point for ALL mutations in Maniac.
 *
 * Every write operation flows through dispatch():
 *   1. Permission check (ACL)
 *   2. Schema validation
 *   3. Operation log (append-only journal)
 *   4. Optimistic Zustand update
 *   5. Dexie persistence (debounced for updates)
 *   6. Cross-tab broadcast
 *   7. Undo stack management
 *   8. Observability trace
 *
 * Stores become read-only projections. They no longer write to Dexie directly.
 */

import { OpType, EntityType } from '../db/opLog';
import { getActorId } from '../db/actorId';
import { getTabId } from '../db/crossTabChannel';
import { can, Permission } from './permissions';
import { trace, event } from './observability';
import { nanoid } from 'nanoid';
import { compareSortOrder } from '../utils/helpers';
import PersistenceWorker from './persistenceWorker?worker';
import { useSecurityStore } from '../stores/securityStore';
import { useUIStore } from '../stores/uiStore';

export const persistenceWorker = new PersistenceWorker();

// Debounced isSaving management to eliminate UI re-render thrashing during rapid typing
let isSavingActive = false;
let setSavingTrueTimer = null;
let setSavingFalseTimer = null;

const originalPostMessage = persistenceWorker.postMessage.bind(persistenceWorker);
persistenceWorker.postMessage = (msg) => {
  if (msg?.type === 'ENQUEUE_OP') {
    if (setSavingFalseTimer) {
      clearTimeout(setSavingFalseTimer);
      setSavingFalseTimer = null;
    }
    if (!isSavingActive && !setSavingTrueTimer) {
      setSavingTrueTimer = setTimeout(() => {
        setSavingTrueTimer = null;
        isSavingActive = true;
        useUIStore.getState().setIsSaving(true);
      }, 350);
    }
  }
  originalPostMessage(msg);
};

// Handle worker completion messages to toggle isSaving and trigger Vault Synced
let lastVaultSyncedNotificationTime = 0;
persistenceWorker.onmessage = (e) => {
  const { type } = e.data;
  if (type === 'FLUSH_COMPLETE' || type === 'FLUSH_ERROR') {
    if (setSavingTrueTimer) {
      clearTimeout(setSavingTrueTimer);
      setSavingTrueTimer = null;
    }
    if (isSavingActive) {
      if (setSavingFalseTimer) clearTimeout(setSavingFalseTimer);
      setSavingFalseTimer = setTimeout(() => {
        setSavingFalseTimer = null;
        isSavingActive = false;
        useUIStore.getState().setIsSaving(false);
      }, 500);
    }

    if (type === 'FLUSH_COMPLETE') {
      // Throttle Vault Synced notification to once every 30s
      const now = Date.now();
      if (now - lastVaultSyncedNotificationTime > 30000) {
        lastVaultSyncedNotificationTime = now;
        import('../stores/notificationStore').then(({ useNotificationStore }) => {
          useNotificationStore.getState().addNotification(
            'Vault Synced',
            'Latest changes securely encrypted and stored.',
            'security'
          );
        });
      }
    }
  }
};

// Send keys whenever they change (including null on vault lock)
useSecurityStore.subscribe((state, prevState) => {
  if (state.isLocked && !prevState.isLocked) {
    persistenceWorker.postMessage({ type: 'FORCE_FLUSH' });
  }
  persistenceWorker.postMessage({
    type: 'INIT_KEYS',
    payload: { derivedKey: state.derivedKey || null, hmacKey: state.hmacKey || null }
  });
});

// ─── Undo / Redo Stacks ────────────────────────────────────────

const MAX_UNDO = 100;
let _undoStack = []; // Array of { ops: Operation[], inverseOps: Operation[] }
let _redoStack = [];
let _activeTransaction = null;
let _txMutex: Promise<void> = Promise.resolve();
const _undoRedoListeners = new Set<(kind: 'undo' | 'redo', ops: any[]) => void>();

export function subscribeUndoRedo(listener: (kind: 'undo' | 'redo', ops: any[]) => void): () => void {
  _undoRedoListeners.add(listener);
  return () => { _undoRedoListeners.delete(listener); };
}

function notifyUndoRedo(kind: 'undo' | 'redo', ops: any[]): void {
  for (const listener of Array.from(_undoRedoListeners)) {
    try { listener(kind, ops); } catch { /* ignore */ }
  }
}

// ─── Middleware Pipeline ────────────────────────────────────────

const _middleware = [];

export function use(middlewareFn) {
  _middleware.push(middlewareFn);
}

// ─── Structural Normalization Middleware ───────────────────────
import { Normalizer } from './editor/Normalizer';
import { useBlockStore } from '../stores/blockStore';
import { usePageStore } from '../stores/pageStore';

use(async (command, next) => {
  const { type, payload } = command;
  
  if (type === 'block/create' || type === 'block/move') {
    const targetParentId = payload.targetParentId || payload.parentId;
    if (targetParentId) {
      const store = useBlockStore.getState();
      const parent = store.blockMap[targetParentId];
      
      if (parent && !Normalizer.canHaveChildren(parent.type)) {
        console.warn(`[Normalizer] Parent ${parent.type} cannot have children. Redirecting to root.`);
        if (payload.targetParentId !== undefined) payload.targetParentId = null;
        if (payload.parentId !== undefined) payload.parentId = null;
      }

      if (type === 'block/move' && !Normalizer.isSafeMove(payload.blockId, targetParentId)) {
        console.error(`[Normalizer] Cyclic move detected. Blocking command.`);
        return null; 
      }
    }
  }

  return next(command);
});

// ─── Command Handlers ───────────────────────────────────────────

const _handlers = new Map();

export function registerHandler(type, handler) {
  _handlers.set(type, handler);
}

// ─── Core Dispatch ──────────────────────────────────────────────

export async function dispatch(command) {
  return trace(`command:${command.type}`, async () => {
    const clonedCommand = {
      ...command,
      payload: command.payload && typeof command.payload === 'object' ? { ...command.payload } : {},
      meta: command.meta ? { ...command.meta } : {},
    };

    const runPipeline = (idx: number, cmd: any): Promise<any> => {
      if (idx < _middleware.length) {
        return _middleware[idx](cmd, (nextCmd: any) => runPipeline(idx + 1, nextCmd));
      }
      return executeCommand(cmd);
    };

    const executeCommand = async (finalCommand: any) => {
      if (!finalCommand) {
        event('command:blocked', { type: clonedCommand.type, reason: 'middleware' });
        return null;
      }

      const { type, payload, meta = {} } = finalCommand;
      const handler = _handlers.get(type);
      if (!handler) {
        console.error(`[CommandBus] No handler registered for: ${type}`);
        return null;
      }

      const actorId = getActorId();
      const aclEntityType = payload.entityType || (type.startsWith('block/') ? EntityType.BLOCK : type.startsWith('page/') ? EntityType.PAGE : undefined);
      const aclEntityId = payload.entityId || payload.blockId || payload.pageId || payload.id;
      if (aclEntityType && aclEntityId) {
        const requiredPerm = type.includes('/delete') ? Permission.ADMIN : Permission.WRITE;
        if (!can(actorId, aclEntityType, aclEntityId, requiredPerm)) {
          event('command:denied', { type, actorId });
          throw new Error(`[ACL] Permission denied for ${type}`);
        }
      }

      const transactionId = meta.transactionId || _activeTransaction?.id || nanoid(8);
      const result = await handler(payload, { ...meta, actorId, transactionId });

      if (!result) return null;

      const { ops = [], inverseOps = [], returnValue } = result;

      const currentTabId = getTabId();
      for (const op of ops) {
        op.meta = { ...op.meta, transactionId, tabId: currentTabId };
        persistenceWorker.postMessage({ type: 'ENQUEUE_OP', payload: { op } });
      }

      // Exclude CRDT keystroke deltas from command undo/redo stack so typing never wipes history
      if (ops.length > 0 && type !== 'crdt/update') {
        const undoEntry = { ops, inverseOps, transactionId, type };
        if (_activeTransaction) {
          _activeTransaction.entries.push(undoEntry);
        } else {
          _undoStack.push(undoEntry);
          if (_undoStack.length > MAX_UNDO) {
            _undoStack = _undoStack.slice(-MAX_UNDO);
          }
          _redoStack = []; 
        }
      }

      event('command:dispatched', { type, opsCount: ops.length });

      return returnValue;
    };

    const res = await runPipeline(0, clonedCommand);
    if (res === null) {
      // Check if blocked by middleware before handler
    }
    return res;
  });
}

// ─── Transactions ───────────────────────────────────────────────

export async function transaction(fn) {
  let releaseLock!: () => void;
  const prevLock = _txMutex;
  _txMutex = new Promise<void>(resolve => {
    releaseLock = resolve;
  });

  await prevLock;

  const currentTx = {
    id: nanoid(8),
    entries: [],
  };
  _activeTransaction = currentTx;

  try {
    const result = await fn();

    if (currentTx.entries.length > 0) {
      const mergedOps = currentTx.entries.flatMap(e => e.ops);
      const mergedInverse = currentTx.entries.flatMap(e => e.inverseOps).reverse();
      _undoStack.push({
        ops: mergedOps,
        inverseOps: mergedInverse,
        transactionId: currentTx.id,
        type: 'transaction',
      });
      if (_undoStack.length > MAX_UNDO) {
        _undoStack = _undoStack.slice(-MAX_UNDO);
      }
      _redoStack = [];
    }

    return result;
  } catch (err) {
    // Roll back optimistic state & undo entries from partial failed transaction
    const rollbackOps = currentTx.entries.flatMap(e => e.inverseOps).reverse();
    for (const invOp of rollbackOps) {
      try { await executeOp(invOp); } catch { /* best-effort rollback */ }
    }
    throw err;
  } finally {
    _activeTransaction = null;
    releaseLock();
  }
}

/**
 * Dispatch a batch of commands within an atomic transaction.
 */
export async function dispatchBatch(commands) {
  if (!commands || commands.length === 0) return [];
  return transaction(async () => {
    const results = [];
    for (const cmd of commands) {
      results.push(await dispatch(cmd));
    }
    return results;
  });
}

// ─── Undo / Redo ────────────────────────────────────────────────

export async function undo() {
  if (_undoStack.length === 0) return null;
  const entry = _undoStack.pop();

  for (const inverseOp of entry.inverseOps) {
    await executeOp({ ...inverseOp, id: nanoid(12) });
  }

  _redoStack.push(entry);
  notifyUndoRedo('undo', entry.inverseOps);
  event('command:undo', { type: entry.type, transactionId: entry.transactionId });
  return entry;
}

export async function redo() {
  if (_redoStack.length === 0) return null;
  const entry = _redoStack.pop();

  for (const op of entry.ops) {
    await executeOp({ ...op, id: nanoid(12) });
  }

  _undoStack.push(entry);
  notifyUndoRedo('redo', entry.ops);
  event('command:redo', { type: entry.type, transactionId: entry.transactionId });
  return entry;
}

export function canUndo() { return _undoStack.length > 0; }
export function canRedo() { return _redoStack.length > 0; }

// ─── Operation Execution ────────────────────────────────────────

export async function executeOp(operation) {
  const { entityType, entityId, op: opType, payload } = operation;
  const opUpper = String(opType || '').toUpperCase();

  if (entityType === EntityType.BLOCK) {
    const store = useBlockStore.getState();
    const activePageId =
      usePageStore.getState().currentPageId ??
      (store.blockOrder.length > 0 ? store.blockMap[store.blockOrder[0]]?.pageId : null);

    switch (opUpper) {
      case OpType.CREATE: {
        const block = payload;
        if (!block) break;
        if (activePageId && block.pageId && block.pageId !== activePageId) {
          break;
        }
        const newMap = { ...store.blockMap, [entityId]: block };
        const newOrder = store.blockOrder.includes(entityId) 
          ? [...store.blockOrder] 
          : [...store.blockOrder, entityId];
        
        newOrder.sort((a, b) => {
          const blockA = newMap[a];
          const blockB = newMap[b];
          return compareSortOrder(blockA?.sortOrder, blockB?.sortOrder);
        });

        useBlockStore.setState({
          blockMap: newMap,
          blockOrder: newOrder,
        });
        break;
      }

      case OpType.DELETE: {
        if (!store.blockMap[entityId]) break;
        const newMap = { ...store.blockMap };
        delete newMap[entityId];
        useBlockStore.setState({
          blockMap: newMap,
          blockOrder: store.blockOrder.filter(id => id !== entityId),
        });
        break;
      }

      case OpType.UPDATE:
      case OpType.REORDER:
      case OpType.CHANGE_TYPE: {
        const current = store.blockMap[entityId];
        if (current && payload) {
          const replaceProps = Boolean(operation.meta?.replaceProperties);
          const mergedProps = replaceProps && payload.properties !== undefined
            ? payload.properties
            : (
                payload.properties &&
                typeof payload.properties === 'object' &&
                !Array.isArray(payload.properties) &&
                current.properties &&
                typeof current.properties === 'object' &&
                !Array.isArray(current.properties)
              )
              ? { ...current.properties, ...payload.properties }
              : (payload.properties !== undefined ? payload.properties : current.properties);
          const updated = { ...current, ...payload, properties: mergedProps };
          const newMap = { ...store.blockMap, [entityId]: updated };
          
          const sourceId = current.properties?.sourceBlockId;
          const syncedOps = [];
          if (sourceId && payload.content !== undefined) {
            Object.values(newMap).forEach((b: any) => {
              if (b.properties?.sourceBlockId === sourceId && b.id !== entityId) {
                newMap[b.id] = { ...b, content: payload.content };
                syncedOps.push({
                  entityType: EntityType.BLOCK,
                  entityId: b.id,
                  op: OpType.UPDATE,
                  payload: { content: payload.content }
                });
              }
            });
          }

          let newOrder = store.blockOrder;
          if (payload.sortOrder !== undefined && payload.sortOrder !== current.sortOrder) {
            newOrder = [...store.blockOrder].sort((a, b) => {
              const blockA = newMap[a];
              const blockB = newMap[b];
              return compareSortOrder(blockA?.sortOrder, blockB?.sortOrder);
            });
          }

          useBlockStore.setState({
            blockMap: newMap,
            blockOrder: newOrder,
          });

          // Enqueue DAG sync updates explicitly
          if (operation.meta?.source !== 'remote') {
            const currentTabId = getTabId();
            for (const sOp of syncedOps) {
              sOp.meta = { ...sOp.meta, tabId: currentTabId };
              persistenceWorker.postMessage({ type: 'ENQUEUE_OP', payload: { op: sOp } });
            }
          }
        }
        break;
      }
    }
  } else if (entityType === EntityType.PAGE) {
    switch (opUpper) {
      case OpType.CREATE: {
        if (!payload) break;
        if (payload.isArchived) {
          usePageStore.setState(s => ({ archivedPages: [...s.archivedPages.filter(p => p.id !== entityId), payload] }));
        } else {
          usePageStore.setState(s => ({ pages: [...s.pages.filter(p => p.id !== entityId), payload] }));
        }
        break;
      }

      case OpType.DELETE: {
        usePageStore.setState(s => ({
          pages: s.pages.filter(p => p.id !== entityId),
          archivedPages: s.archivedPages.filter(p => p.id !== entityId)
        }));
        break;
      }

      case OpType.UPDATE: {
        if (!payload) break;
        usePageStore.setState(s => {
          const currentPage = s.pages.find(p => p.id === entityId) || s.archivedPages.find(p => p.id === entityId);
          if (!currentPage) return s;
          const merged = { ...currentPage, ...payload };

          if (payload.isArchived === true) {
            return {
              pages: s.pages.filter(p => p.id !== entityId),
              archivedPages: [...s.archivedPages.filter(p => p.id !== entityId), merged],
              currentPageId: s.currentPageId === entityId ? null : s.currentPageId,
            };
          } else if (payload.isArchived === false) {
            return {
              archivedPages: s.archivedPages.filter(p => p.id !== entityId),
              pages: [...s.pages.filter(p => p.id !== entityId), merged],
            };
          } else {
            return {
              pages: s.pages.map(p => p.id === entityId ? merged : p),
              archivedPages: s.archivedPages.map(p => p.id === entityId ? merged : p),
            };
          }
        });
        break;
      }
    }
  } else if (entityType === EntityType.DATABASE_ROW) {
    const { useDatabaseStore } = await import('../stores/databaseStore');
    const dbStore = useDatabaseStore.getState();
    const blockId = payload?.blockId || operation.meta?.blockId;
    if (blockId && dbStore.databases[blockId]) {
      const currentRows = dbStore.databases[blockId].rows || [];
      if (opUpper === OpType.CREATE && payload) {
        if (!currentRows.some(r => r.id === entityId)) {
          dbStore._updateLocal(blockId, { rows: [...currentRows, payload] });
        }
      } else if (opUpper === OpType.DELETE) {
        dbStore._updateLocal(blockId, { rows: currentRows.filter(r => r.id !== entityId) });
      }
    }
  } else if (entityType === EntityType.DATABASE_CELL) {
    const { useDatabaseStore } = await import('../stores/databaseStore');
    const dbStore = useDatabaseStore.getState();
    const blockId = payload?.blockId || operation.meta?.blockId;
    const rowId = payload?.rowId || operation.meta?.rowId;
    const propertyId = payload?.propertyId || operation.meta?.propertyId;
    if (blockId && rowId && propertyId && dbStore.databases[blockId]) {
      const currentRows = dbStore.databases[blockId].rows || [];
      const nextRows = currentRows.map(r =>
        r.id === rowId ? { ...r, updatedAt: Date.now(), values: { ...r.values, [propertyId]: payload?.value } } : r
      );
      dbStore._updateLocal(blockId, { rows: nextRows });
    }
  } else if (entityType === EntityType.TRACKER) {
    const { useTrackerStore } = await import('../stores/trackerStore');
    if (opUpper === OpType.CREATE && payload) {
      useTrackerStore.setState(s => ({ trackers: [...s.trackers.filter(t => t.id !== entityId), payload] }));
    } else if (opUpper === OpType.DELETE) {
      useTrackerStore.setState(s => ({
        trackers: s.trackers.filter(t => t.id !== entityId),
        entries: s.currentTrackerId === entityId ? [] : s.entries,
        currentTrackerId: s.currentTrackerId === entityId ? null : s.currentTrackerId,
      }));
    } else if (opUpper === OpType.UPDATE && payload) {
      useTrackerStore.setState(s => ({
        trackers: s.trackers.map(t => (t.id === entityId ? { ...t, ...payload } : t)),
      }));
    }
  } else if (entityType === EntityType.TRACKER_ENTRY) {
    const { useTrackerStore } = await import('../stores/trackerStore');
    if (opUpper === OpType.CREATE && payload) {
      useTrackerStore.setState(s => ({
        entries: s.currentTrackerId === payload.trackerId
          ? [payload, ...s.entries.filter(e => e.id !== entityId)].sort((a, b) => b.createdAt - a.createdAt)
          : s.entries,
      }));
    } else if (opUpper === OpType.DELETE) {
      useTrackerStore.setState(s => ({ entries: s.entries.filter(e => e.id !== entityId) }));
    } else if (opUpper === OpType.UPDATE && payload) {
      useTrackerStore.setState(s => ({
        entries: s.entries.map(e => (e.id === entityId ? { ...e, ...payload } : e)),
      }));
    }
  } else if (entityType === 'CRDT') {
    if (opUpper === 'CRDT_UPDATE' && entityId && typeof entityId === 'string') {
      const { applyRemoteUpdate } = await import('./crdtManager');
      await applyRemoteUpdate(entityId, payload.update);
    }
  }

  // Cross-tab broadcast & persistence for local actions
  if (operation.meta?.source !== 'remote') {
    const opToEnqueue = {
      ...operation,
      meta: { ...operation.meta, tabId: operation.meta?.tabId || getTabId() }
    };
    persistenceWorker.postMessage({ type: 'ENQUEUE_OP', payload: { op: opToEnqueue } });
  }
}

// ─── Cross-Tab Replay ───────────────────────────────────────────

/**
 * Handle an operation received from another tab.
 * Applies it to the local store without re-broadcasting.
 */
export async function replayRemoteOp(operation) {
  // Mark as remote to avoid re-broadcast
  operation.meta = { ...operation.meta, source: 'remote' };
  await executeOp(operation);
  event('command:remote', { type: operation.op, entityId: operation.entityId });
}

// ─── Debug Helpers ──────────────────────────────────────────────

export function getUndoStack() { return [..._undoStack]; }
export function getRedoStack() { return [..._redoStack]; }
export function clearHistory() { _undoStack = []; _redoStack = []; }

export const commandBus = {
  dispatch,
  dispatchBatch,
  undo,
  redo,
  canUndo,
  canRedo,
  getUndoStack,
  getRedoStack,
  clearHistory,
  registerHandler,
  use,
};

