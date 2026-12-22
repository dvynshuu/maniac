/**
 * ─── Command Handlers ───────────────────────────────────────────
 * Registers all block and page command handlers with the command bus.
 * Each handler: receives payload → returns { ops, inverseOps, returnValue }.
 *
 * Import this module once at app startup to register all handlers.
 */

import { registerHandler } from './commandBus';
import { createOp, OpType, EntityType } from '../db/opLog';
import { db } from '../db/database';
import { createBlock, createPage, generateLexicalOrder, compareSortOrder } from '../utils/helpers';
import { content_sanitizer, sanitizeObject } from '../utils/sanitizer';
import { ensureDefaults } from './schemaRegistry';
import { useBlockStore } from '../stores/blockStore';
import { usePageStore } from '../stores/pageStore';
import { useUIStore } from '../stores/uiStore';
import { useBacklinkStore } from '../stores/backlinkStore';
import { SecurityService } from '../utils/securityService';
import { useSecurityStore } from '../stores/securityStore';

// ─── Handlers ──────────────────────────────────────────────────

// ═══════════════════════════════════════════════════════════════
// BLOCK HANDLERS
// ═══════════════════════════════════════════════════════════════

registerHandler('block/create', async (payload) => {
  const { id, pageId, type = 'text', afterBlockId = null, content = '', properties = {}, richText, parentId } = payload;
  const store = useBlockStore.getState();
  const { blockMap, blockOrder } = store;

  // Resolve parent
  let resolvedParentId = parentId;
  if (resolvedParentId === undefined && afterBlockId) {
    resolvedParentId = blockMap[afterBlockId]?.parentId || null;
  } else if (resolvedParentId === undefined) {
    resolvedParentId = null;
  }

  // Compute sort order
  const siblings = blockOrder.filter(id => (blockMap[id]?.parentId || null) === resolvedParentId);
  let sortOrder;

  if (afterBlockId) {
    const afterIndex = siblings.indexOf(afterBlockId);
    if (afterIndex !== -1) {
      const prev = blockMap[siblings[afterIndex]]?.sortOrder || null;
      const next = siblings[afterIndex + 1] ? blockMap[siblings[afterIndex + 1]]?.sortOrder : null;
      sortOrder = generateLexicalOrder(prev, next);
    }
  }
  if (sortOrder === undefined) {
    const lastId = siblings[siblings.length - 1];
    const last = lastId ? blockMap[lastId]?.sortOrder : null;
    sortOrder = generateLexicalOrder(last, null);
  }

  const safeContent = content_sanitizer(content);
  const safeProperties = ensureDefaults(type, sanitizeObject(properties) || {});
  const block = createBlock(pageId, type, {
    ...(id ? { id } : {}),
    content: safeContent,
    properties: safeProperties,
    ...(Array.isArray(richText) ? { richText } : {}),
    sortOrder,
    parentId: resolvedParentId,
  });

  // Optimistic update (only mutate live blockStore when targeting the active page)
  const activePageId =
    usePageStore.getState().currentPageId ??
    (blockOrder.length > 0 ? blockMap[blockOrder[0]]?.pageId : null);
  const isOnActivePage = !activePageId || block.pageId === activePageId;

  if (isOnActivePage) {
    const newBlockMap = { ...store.blockMap, [block.id]: block };
    const newBlockOrder = store.blockOrder.includes(block.id)
      ? [...store.blockOrder]
      : [...store.blockOrder, block.id];
    newBlockOrder.sort((a, b) => compareSortOrder(newBlockMap[a]?.sortOrder, newBlockMap[b]?.sortOrder));

    useBlockStore.setState({
      blockMap: newBlockMap,
      blockOrder: newBlockOrder,
      focusBlockId: block.id,
    });
  }

  useUIStore.getState().updateOnboarding('blocksCreated');

  // Operation
  const op = createOp(EntityType.BLOCK, block.id, OpType.CREATE, block);
  const inverseOp = createOp(EntityType.BLOCK, block.id, OpType.DELETE, null, block);

  return { ops: [op], inverseOps: [inverseOp], returnValue: block };
});

registerHandler('block/update', async (payload) => {
  const { blockId, updates } = payload;

  // Check in-memory store first (already decrypted & fast)
  let dbBlock = useBlockStore.getState().blockMap[blockId];
  
  // Fallback: if not in memory, query IndexedDB
  if (!dbBlock) {
    dbBlock = await db.blocks.get(blockId);
  }
  if (!dbBlock) return null;

  const key = useSecurityStore.getState().derivedKey;
  let currentBlock = { ...dbBlock };

  // Decrypt fields so we can merge safely
  if (dbBlock._isEncrypted && key) {
    if (dbBlock.content && typeof dbBlock.content === 'string') {
      try { currentBlock.content = await SecurityService.decrypt(dbBlock.content, key) || ''; }
      catch { /* keep raw */ }
    }
    if (dbBlock.properties && typeof dbBlock.properties === 'string') {
      try {
        const dec = await SecurityService.decrypt(dbBlock.properties, key);
        currentBlock.properties = dec ? JSON.parse(dec) : {};
      } catch {
        currentBlock.properties = {};
      }
    }
  }
  // Ensure properties is always an object
  if (!currentBlock.properties || typeof currentBlock.properties !== 'object') {
    currentBlock.properties = {};
  }

  const safeUpdates = JSON.parse(JSON.stringify(updates));
  if (safeUpdates.content !== undefined) safeUpdates.content = content_sanitizer(safeUpdates.content);
  if (safeUpdates.properties !== undefined) safeUpdates.properties = sanitizeObject(safeUpdates.properties);

  const now = Date.now();
  const prevPayload: Record<string, any> = {};
  for (const k of Object.keys(safeUpdates)) {
    prevPayload[k] = currentBlock[k];
  }
  prevPayload.updatedAt = currentBlock.updatedAt;
  prevPayload.version = currentBlock.version;
  prevPayload.orderKey = currentBlock.orderKey;
  prevPayload.updatedLogical = currentBlock.updatedLogical;

  const nextVersion = (currentBlock.version || 0) + 1;
  const sortOrder = safeUpdates.sortOrder || currentBlock.sortOrder;

  // Optimistic update (guard against injecting off-page DB fallback blocks into active pageStore)
  const mergedBlock = { 
    ...currentBlock, 
    ...safeUpdates, 
    properties: safeUpdates.properties 
      ? { ...(currentBlock.properties || {}), ...safeUpdates.properties }
      : currentBlock.properties,
    sortOrder,
    orderKey: sortOrder,
    version: nextVersion,
    updatedLogical: now,
    updatedAt: now 
  };
  const activePageId = usePageStore.getState().currentPageId;
  const existsInStore = Boolean(useBlockStore.getState().blockMap[blockId]);
  if (existsInStore || !activePageId || mergedBlock.pageId === activePageId) {
    useBlockStore.setState(s => {
      const nextMap = { ...s.blockMap, [blockId]: mergedBlock };
      const sortChanged = safeUpdates.sortOrder !== undefined && safeUpdates.sortOrder !== currentBlock.sortOrder;
      const nextOrder = sortChanged
        ? [...s.blockOrder].sort((a, b) => compareSortOrder(nextMap[a]?.sortOrder, nextMap[b]?.sortOrder))
        : s.blockOrder;
      return { blockMap: nextMap, blockOrder: nextOrder };
    });
  }

  // Operation log
  const opPayload = {
    ...safeUpdates,
    ...(safeUpdates.properties !== undefined ? { properties: mergedBlock.properties } : {}),
    sortOrder,
    orderKey: sortOrder,
    version: nextVersion,
    updatedLogical: now,
    updatedAt: now
  };
  const op = createOp(EntityType.BLOCK, blockId, OpType.UPDATE, opPayload, prevPayload);
  const inverseOp: any = createOp(EntityType.BLOCK, blockId, OpType.UPDATE, prevPayload, opPayload);
  if (safeUpdates.properties !== undefined) {
    inverseOp.meta = { ...(inverseOp.meta || {}), replaceProperties: true };
  }

  return { ops: [op], inverseOps: [inverseOp] };
});

registerHandler('block/delete', async (payload) => {
  const { blockId } = payload;
  const store = useBlockStore.getState();
  const { blockMap, blockOrder } = store;
  const blockIndex = blockOrder.indexOf(blockId);
  if (blockIndex === -1) return null;

  const blockToDelete = blockMap[blockId];

  // Optimistic remove
  const newBlockMap = { ...blockMap };
  delete newBlockMap[blockId];
  const newBlockOrder = blockOrder.filter(id => id !== blockId);
  const newFocus = blockIndex > 0 ? blockOrder[blockIndex - 1] : null;

  useBlockStore.setState({ blockMap: newBlockMap, blockOrder: newBlockOrder, focusBlockId: newFocus });
  try { useBacklinkStore.getState().removeBlockLinks(blockId); } catch { /* ignore */ }

  // DB delete deferred to persistenceWorker

  // Operation
  const op = createOp(EntityType.BLOCK, blockId, OpType.DELETE, null, blockToDelete);
  const inverseOp = createOp(EntityType.BLOCK, blockId, OpType.CREATE, blockToDelete);

  return { ops: [op], inverseOps: [inverseOp] };
});

registerHandler('block/reorder', async (payload) => {
  const { blockId, direction } = payload;
  const store = useBlockStore.getState();
  const { blockMap, blockOrder } = store;
  const current = blockMap[blockId];
  if (!current) return null;

  // Scope reorder strictly to siblings sharing the same parentId
  const parentId = current.parentId || null;
  const siblings = blockOrder.filter(id => (blockMap[id]?.parentId || null) === parentId);
  const index = siblings.indexOf(blockId);

  if (direction === 'up' && index <= 0) return null;
  if (direction === 'down' && (index === -1 || index >= siblings.length - 1)) return null;

  const neighborIndex = direction === 'up' ? index - 1 : index + 1;
  const beyondIndex = direction === 'up' ? index - 2 : index + 2;

  const neighborBlock = blockMap[siblings[neighborIndex]];
  const beyondSort = beyondIndex >= 0 && beyondIndex < siblings.length
    ? blockMap[siblings[beyondIndex]]?.sortOrder
    : null;

  const newSortOrder = direction === 'up'
    ? generateLexicalOrder(beyondSort, neighborBlock.sortOrder)
    : generateLexicalOrder(neighborBlock.sortOrder, beyondSort);

  const now = Date.now();
  const prevSortOrder = current.sortOrder;
  const nextVersion = (current.version || 0) + 1;

  const updatedBlock = { 
    ...current, 
    sortOrder: newSortOrder, 
    orderKey: newSortOrder,
    version: nextVersion,
    updatedLogical: now,
    updatedAt: now 
  };
  const newBlockMap = { ...blockMap, [blockId]: updatedBlock };
  const allBlocks = blockOrder.map(id => id === blockId ? updatedBlock : blockMap[id]);
  allBlocks.sort((a, b) => compareSortOrder(a.sortOrder, b.sortOrder));

  useBlockStore.setState({ blockMap: newBlockMap, blockOrder: allBlocks.map(b => b.id) });

  // DB update deferred to persistenceWorker

  const opPayload = { sortOrder: newSortOrder, orderKey: newSortOrder, version: nextVersion, updatedLogical: now, updatedAt: now };
  const op = createOp(EntityType.BLOCK, blockId, OpType.REORDER, opPayload, { sortOrder: prevSortOrder, orderKey: prevSortOrder });
  const inverseOp = createOp(EntityType.BLOCK, blockId, OpType.REORDER, { sortOrder: prevSortOrder, orderKey: prevSortOrder }, opPayload);

  return { ops: [op], inverseOps: [inverseOp] };
});

registerHandler('block/changeType', async (payload) => {
  const { blockId, newType, properties: extraProperties = {} } = payload;
  const store = useBlockStore.getState();
  const block = store.blockMap[blockId];
  if (!block) return null;

  const prevType = block.type;
  const prevProperties = { ...block.properties };

  const properties = ensureDefaults(newType, { ...block.properties, ...extraProperties });
  const now = Date.now();
  const nextVersion = (block.version || 0) + 1;

  const updatedBlock = { 
    ...block, 
    type: newType, 
    properties, 
    version: nextVersion,
    updatedLogical: now,
    updatedAt: now 
  };

  useBlockStore.setState(s => ({
    blockMap: { ...s.blockMap, [blockId]: updatedBlock },
  }));

  // DB update deferred to persistenceWorker

  const opPayload = { type: newType, properties, version: nextVersion, updatedLogical: now, updatedAt: now };
  const prevOpPayload = { type: prevType, properties: prevProperties };
  const op = createOp(EntityType.BLOCK, blockId, OpType.CHANGE_TYPE, opPayload, prevOpPayload);
  const inverseOp = createOp(EntityType.BLOCK, blockId, OpType.CHANGE_TYPE, prevOpPayload, opPayload);

  return { ops: [op], inverseOps: [inverseOp] };
});

registerHandler('block/move', async (payload) => {
  const { blockId, targetParentId, targetAfterBlockId } = payload;
  const store = useBlockStore.getState();
  const block = store.blockMap[blockId];
  if (!block) return null;

  const prevParentId = block.parentId;
  const prevSortOrder = block.sortOrder;

  // Compute new sort order
  const { blockMap, blockOrder } = store;
  const siblings = blockOrder.filter(id => 
    (blockMap[id]?.parentId || null) === (targetParentId || null) && id !== blockId
  );

  let sortOrder;
  if (targetAfterBlockId && siblings.includes(targetAfterBlockId)) {
    const afterIdx = siblings.indexOf(targetAfterBlockId);
    const prev = blockMap[siblings[afterIdx]]?.sortOrder || null;
    const next = siblings[afterIdx + 1] ? blockMap[siblings[afterIdx + 1]]?.sortOrder : null;
    sortOrder = generateLexicalOrder(prev, next);
  } else if (siblings.length > 0) {
    const last = blockMap[siblings[siblings.length - 1]]?.sortOrder || null;
    sortOrder = generateLexicalOrder(last, null);
  } else {
    sortOrder = 'm'; // Default middle key
  }

  const now = Date.now();
  const nextVersion = (block.version || 0) + 1;
  const updates = { 
    parentId: targetParentId || null, 
    sortOrder, 
    orderKey: sortOrder,
    version: nextVersion,
    updatedLogical: now,
    updatedAt: now 
  };

  // Optimistic update using latest store entry to avoid clobbering concurrent edits
  useBlockStore.setState(s => {
    const latest = s.blockMap[blockId] || block;
    const updatedBlock = { ...latest, ...updates };
    const newMap = { ...s.blockMap, [blockId]: updatedBlock };
    const newOrder = [...s.blockOrder].filter(id => id !== blockId);
    let insertIdx = newOrder.findIndex(id => compareSortOrder(newMap[id]?.sortOrder, sortOrder) > 0);
    if (insertIdx === -1) newOrder.push(blockId);
    else newOrder.splice(insertIdx, 0, blockId);

    return { blockMap: newMap, blockOrder: newOrder };
  });

  // DB update deferred to persistenceWorker

  const prevUpdates = { parentId: prevParentId, sortOrder: prevSortOrder, orderKey: prevSortOrder };
  const op = createOp(EntityType.BLOCK, blockId, OpType.UPDATE, updates, prevUpdates);
  const inverseOp = createOp(EntityType.BLOCK, blockId, OpType.UPDATE, prevUpdates, updates);

  return { ops: [op], inverseOps: [inverseOp] };
});

// ═══════════════════════════════════════════════════════════════
// PAGE HANDLERS
// ═══════════════════════════════════════════════════════════════

registerHandler('page/create', async (payload) => {
  const { id, parentId = null, title = '', icon = '📝', coverImage = null } = payload;
  const store = usePageStore.getState();
  const siblings = store.pages.filter(p => p.parentId === parentId)
    .sort((a, b) => compareSortOrder(a.sortOrder, b.sortOrder));
  const lastSibling = siblings[siblings.length - 1];
  const sortOrder = generateLexicalOrder(lastSibling?.sortOrder || null, null);

  const page = createPage({
    ...(id ? { id } : {}),
    parentId,
    title,
    icon,
    coverImage,
    sortOrder
  });

  usePageStore.setState(s => ({ pages: [...s.pages, page] }));

  useUIStore.getState().updateOnboarding('pagesCreated');

  const op = createOp(EntityType.PAGE, page.id, OpType.CREATE, page);
  const inverseOp = createOp(EntityType.PAGE, page.id, OpType.DELETE, null, page);

  return { ops: [op], inverseOps: [inverseOp], returnValue: page };
});

registerHandler('page/update', async (payload) => {
  const pageId = payload.pageId || payload.id;
  const updates = payload.updates || {};
  const store = usePageStore.getState();
  const page = store.pages.find(p => p.id === pageId) || store.archivedPages.find(p => p.id === pageId);
  if (!page) return null;

  const now = Date.now();
  const prevPayload: Record<string, any> = {};
  for (const key of Object.keys(updates)) {
    prevPayload[key] = (page as any)[key];
  }
  prevPayload.updatedAt = page.updatedAt;
  prevPayload.version = page.version;
  prevPayload.updatedLogical = (page as any).updatedLogical;

  const orderKey = updates.sortOrder !== undefined ? updates.sortOrder : (updates.orderKey !== undefined ? updates.orderKey : undefined);
  const nextVersion = (page.version || 0) + 1;
  const safeUpdates = { ...updates, version: nextVersion, updatedLogical: now, updatedAt: now };
  if (orderKey !== undefined) {
    safeUpdates.sortOrder = orderKey;
    safeUpdates.orderKey = orderKey;
  }

  // Handle archive state toggle in page/update
  if (updates.isArchived === true) {
    usePageStore.setState(s => ({
      pages: s.pages.filter(p => p.id !== pageId),
      archivedPages: [...s.archivedPages.filter(p => p.id !== pageId), { ...page, ...safeUpdates }],
      currentPageId: s.currentPageId === pageId ? null : s.currentPageId,
    }));
  } else if (updates.isArchived === false) {
    usePageStore.setState(s => ({
      archivedPages: s.archivedPages.filter(p => p.id !== pageId),
      pages: [...s.pages.filter(p => p.id !== pageId), { ...page, ...safeUpdates }],
    }));
  } else {
    usePageStore.setState(s => ({
      pages: s.pages.map(p => p.id === pageId ? { ...p, ...safeUpdates } : p),
      archivedPages: s.archivedPages.map(p => p.id === pageId ? { ...p, ...safeUpdates } : p),
    }));
  }

  // If it's a database row page, sync the title update back to the database row's primary cell
  if (page.isDatabaseRow && page.databaseBlockId && updates.title !== undefined) {
    try {
      const { useDatabaseStore } = await import('../stores/databaseStore');
      const dbStore = useDatabaseStore.getState();
      const dbData = dbStore.getDatabaseData(page.databaseBlockId);
      const titleProp = dbData?.schema?.[0];
      if (titleProp) {
        dbStore.updateCellImmediate(page.databaseBlockId, pageId, titleProp.id, updates.title, { skipPageSync: true });
      }
    } catch (err) {
      console.error('Failed to sync row title to database cell:', err);
    }
  }

  const op = createOp(EntityType.PAGE, pageId, OpType.UPDATE, safeUpdates, prevPayload);
  const inverseOp = createOp(EntityType.PAGE, pageId, OpType.UPDATE, prevPayload, safeUpdates);

  return { ops: [op], inverseOps: [inverseOp], returnValue: { ...page, ...safeUpdates } };
});

registerHandler('page/archive', async (payload) => {
  const pageId = payload.pageId || payload.id;
  const store = usePageStore.getState();
  const page = store.pages.find(p => p.id === pageId);
  if (!page) return null;

  // Cascade archive to descendant pages (cycle-safe)
  const visited = new Set<string>();
  const collectIds = (parentId: string): string[] => {
    if (visited.has(parentId)) return [];
    visited.add(parentId);
    const children = store.pages.filter(p => p.parentId === parentId);
    let ids = [parentId];
    for (const child of children) {
      ids = [...ids, ...collectIds(child.id)];
    }
    return ids;
  };
  const idsToArchive = collectIds(pageId);
  const idSet = new Set(idsToArchive);
  const now = Date.now();
  const targets = store.pages.filter(p => idSet.has(p.id));
  const archivedPagesBatch = targets.map(p => ({ ...p, isArchived: true, updatedAt: now }));

  usePageStore.setState(s => ({
    pages: s.pages.filter(p => !idSet.has(p.id)),
    archivedPages: [...s.archivedPages, ...archivedPagesBatch],
    currentPageId: idSet.has(s.currentPageId || '') ? null : s.currentPageId,
  }));

  const ops = targets.map(p => createOp(EntityType.PAGE, p.id, OpType.UPDATE, { isArchived: true, updatedAt: now }, { isArchived: false, updatedAt: p.updatedAt }));
  const inverseOps = targets.map(p => createOp(EntityType.PAGE, p.id, OpType.UPDATE, { isArchived: false, updatedAt: p.updatedAt }, { isArchived: true, updatedAt: now }));

  return { ops, inverseOps, returnValue: archivedPagesBatch[0] };
});

registerHandler('page/restore', async (payload) => {
  const pageId = payload.pageId || payload.id;
  const store = usePageStore.getState();
  const page = store.archivedPages.find(p => p.id === pageId);
  if (!page) return null;

  const now = Date.now();
  const restoredPage = { ...page, isArchived: false, updatedAt: now };

  usePageStore.setState(s => ({
    archivedPages: s.archivedPages.filter(p => p.id !== pageId),
    pages: [...s.pages, restoredPage],
  }));

  const op = createOp(EntityType.PAGE, pageId, OpType.UPDATE, { isArchived: false, updatedAt: now }, { isArchived: true, updatedAt: page.updatedAt });
  const inverseOp = createOp(EntityType.PAGE, pageId, OpType.UPDATE, { isArchived: true, updatedAt: page.updatedAt }, { isArchived: false, updatedAt: now });

  return { ops: [op], inverseOps: [inverseOp], returnValue: restoredPage };
});

registerHandler('page/move', async (payload) => {
  const pageId = payload.pageId || payload.id;
  const { newParentId } = payload;
  const store = usePageStore.getState();
  const page = store.pages.find(p => p.id === pageId);
  if (!page || pageId === newParentId) return null;

  // Cycle detection: block moving a page under any of its own descendants
  if (newParentId) {
    let cursor: string | null | undefined = newParentId;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      if (cursor === pageId) {
        console.warn('[page/move] Blocked cyclic move:', pageId, '->', newParentId);
        return null;
      }
      seen.add(cursor);
      const ancestor = store.pages.find(p => p.id === cursor) || store.archivedPages.find(p => p.id === cursor);
      cursor = ancestor?.parentId || null;
    }
  }

  const prevParentId = page.parentId;
  const now = Date.now();

  usePageStore.setState(s => ({
    pages: s.pages.map(p => p.id === pageId ? { ...p, parentId: newParentId, updatedAt: now } : p),
  }));

  const op = createOp(EntityType.PAGE, pageId, OpType.UPDATE, { parentId: newParentId, updatedAt: now }, { parentId: prevParentId, updatedAt: page.updatedAt });
  const inverseOp = createOp(EntityType.PAGE, pageId, OpType.UPDATE, { parentId: prevParentId, updatedAt: page.updatedAt }, { parentId: newParentId, updatedAt: now });

  return { ops: [op], inverseOps: [inverseOp] };
});

registerHandler('page/reorder', async (payload) => {
  const pageId = payload.pageId || payload.id;
  const { newSortOrder } = payload;
  const store = usePageStore.getState();
  const page = store.pages.find(p => p.id === pageId);
  if (!page) return null;

  const prevSortOrder = page.sortOrder;
  const now = Date.now();

  usePageStore.setState(s => ({
    pages: s.pages.map(p => p.id === pageId ? { ...p, sortOrder: newSortOrder, orderKey: newSortOrder, updatedAt: now } : p),
  }));

  const op = createOp(EntityType.PAGE, pageId, OpType.UPDATE, { sortOrder: newSortOrder, orderKey: newSortOrder, updatedAt: now }, { sortOrder: prevSortOrder, orderKey: prevSortOrder, updatedAt: page.updatedAt });
  const inverseOp = createOp(EntityType.PAGE, pageId, OpType.UPDATE, { sortOrder: prevSortOrder, orderKey: prevSortOrder, updatedAt: page.updatedAt }, { sortOrder: newSortOrder, orderKey: newSortOrder, updatedAt: now });

  return { ops: [op], inverseOps: [inverseOp] };
});

registerHandler('page/delete', async (payload) => {
  const pageId = payload.pageId || payload.id;
  if (!pageId || pageId === 'undefined') return null;
  const store = usePageStore.getState();
  const allPages = [...store.pages, ...store.archivedPages];
  const page = allPages.find(p => p.id === pageId);
  if (!page) return null;

  // Collect all descendant IDs across active and archived pages (cycle-safe)
  const visited = new Set<string>();
  const collectIds = (parentId: string): string[] => {
    if (visited.has(parentId)) return [];
    visited.add(parentId);
    const children = allPages.filter(p => p.parentId === parentId);
    let ids = [parentId];
    for (const child of children) {
      ids = [...ids, ...collectIds(child.id)];
    }
    return ids;
  };
  const idsToDelete = collectIds(pageId).filter(id => Boolean(id) && id !== 'undefined');
  const idSet = new Set(idsToDelete);
  const pagesBackup = allPages.filter(p => idSet.has(p.id));

  // Capture blocks belonging to deleted pages so Undo restores page contents
  const blockStore = useBlockStore.getState();
  const blocksById = new Map<string, any>();
  for (const id of blockStore.blockOrder) {
    const b = blockStore.blockMap[id];
    if (b && idSet.has(b.pageId)) {
      blocksById.set(b.id, b);
    }
  }
  try {
    const dbBlocks = await db.blocks.where('pageId').anyOf(idsToDelete).toArray();
    const key = useSecurityStore.getState().derivedKey;
    for (const b of dbBlocks) {
      if (blocksById.has(b.id)) continue;
      let content = b.content;
      let props: any = b.properties;
      if (b._isEncrypted && key) {
        if (typeof content === 'string' && SecurityService.isEncrypted(content)) {
          try { content = (await SecurityService.decrypt(content, key)) ?? content; } catch { /* keep raw */ }
        }
        if (typeof props === 'string' && SecurityService.isEncrypted(props)) {
          try {
            const dec = await SecurityService.decrypt(props, key);
            if (dec) props = JSON.parse(dec);
          } catch { /* keep raw */ }
        }
      }
      blocksById.set(b.id, { ...b, content, properties: props });
    }
  } catch { /* ignore in mock environments */ }

  const activeBlockMap = { ...blockStore.blockMap };
  let activeBlocksChanged = false;
  for (const bId of Object.keys(activeBlockMap)) {
    if (idSet.has(activeBlockMap[bId]?.pageId)) {
      delete activeBlockMap[bId];
      activeBlocksChanged = true;
    }
  }
  if (activeBlocksChanged) {
    useBlockStore.setState({
      blockMap: activeBlockMap,
      blockOrder: blockStore.blockOrder.filter(id => Boolean(activeBlockMap[id])),
      focusBlockId: blockStore.focusBlockId && !activeBlockMap[blockStore.focusBlockId] ? null : blockStore.focusBlockId,
    });
  }

  usePageStore.setState(s => ({
    pages: s.pages.filter(p => !idSet.has(p.id)),
    archivedPages: s.archivedPages.filter(p => !idSet.has(p.id)),
    currentPageId: idSet.has(s.currentPageId || '') ? null : s.currentPageId,
  }));

  for (const bId of blocksById.keys()) {
    try { useBacklinkStore.getState().removeBlockLinks(bId); } catch { /* ignore */ }
  }

  // Operations for all deleted pages
  const ops = idsToDelete.map(id => createOp(EntityType.PAGE, id, OpType.DELETE, null, null));
  const inverseOps = [
    ...pagesBackup.map(p => createOp(EntityType.PAGE, p.id, OpType.CREATE, p, null)),
    ...Array.from(blocksById.values()).map(b => createOp(EntityType.BLOCK, b.id, OpType.CREATE, b, null)),
  ];

  return { ops, inverseOps, returnValue: { ids: idsToDelete, pages: pagesBackup } };
});

// ═══════════════════════════════════════════════════════════════
// DATABASE & TRACKER HANDLERS
// ═══════════════════════════════════════════════════════════════

registerHandler('database/addRow', async (payload) => {
  const { blockId, row, cells = [] } = payload;
  if (!blockId || !row?.id) return null;

  const rowRecord = { id: row.id, blockId, createdAt: row.createdAt, updatedAt: row.updatedAt };
  const ops = [
    createOp(EntityType.DATABASE_ROW, row.id, OpType.CREATE, rowRecord, null, { blockId }),
    ...cells.map((c: any) => createOp(EntityType.DATABASE_CELL, c.id, OpType.CREATE, c, null, { blockId, rowId: row.id, propertyId: c.propertyId })),
  ];
  const inverseOps = [
    createOp(EntityType.DATABASE_ROW, row.id, OpType.DELETE, { blockId }, row, { blockId }),
  ];
  return { ops, inverseOps, returnValue: row };
});

registerHandler('database/deleteRow', async (payload) => {
  const { blockId, row } = payload;
  if (!blockId || !row?.id) return null;

  const cellOps = Object.entries(row.values || {}).map(([propertyId, value]) => {
    const cell = { id: `${row.id}_${propertyId}`, rowId: row.id, blockId, propertyId, value, createdAt: row.createdAt || Date.now(), updatedAt: Date.now() };
    return createOp(EntityType.DATABASE_CELL, cell.id, OpType.CREATE, cell, null, { blockId, rowId: row.id, propertyId });
  });
  const op = createOp(EntityType.DATABASE_ROW, row.id, OpType.DELETE, { blockId }, row, { blockId });
  const inverseOps = [
    createOp(EntityType.DATABASE_ROW, row.id, OpType.CREATE, { id: row.id, blockId, createdAt: row.createdAt, updatedAt: row.updatedAt, values: row.values }, null, { blockId }),
    ...cellOps,
  ];
  return { ops: [op], inverseOps };
});

registerHandler('database/updateCell', async (payload) => {
  const { blockId, rowId, propertyId, value, prevValue, updatedAt } = payload;
  if (!blockId || !rowId || !propertyId) return null;
  const cellId = `${rowId}_${propertyId}`;
  const now = updatedAt || Date.now();
  const nextCell = { id: cellId, rowId, blockId, propertyId, value, createdAt: now, updatedAt: now };
  const prevCell = { id: cellId, rowId, blockId, propertyId, value: prevValue, createdAt: now, updatedAt: now };
  const op = createOp(EntityType.DATABASE_CELL, cellId, OpType.UPDATE, nextCell, prevCell, { blockId, rowId, propertyId });
  const inverseOp = createOp(EntityType.DATABASE_CELL, cellId, OpType.UPDATE, prevCell, nextCell, { blockId, rowId, propertyId });
  return { ops: [op], inverseOps: [inverseOp] };
});

registerHandler('tracker/add', async (payload) => {
  const { tracker } = payload;
  if (!tracker?.id) return null;
  const op = createOp(EntityType.TRACKER, tracker.id, OpType.CREATE, tracker, null);
  const inverseOp = createOp(EntityType.TRACKER, tracker.id, OpType.DELETE, null, tracker);
  return { ops: [op], inverseOps: [inverseOp], returnValue: tracker };
});

registerHandler('tracker/update', async (payload) => {
  const { trackerId, updates, prev } = payload;
  if (!trackerId) return null;
  const op = createOp(EntityType.TRACKER, trackerId, OpType.UPDATE, { id: trackerId, ...updates }, prev ? { id: trackerId, ...prev } : null);
  const inverseOp = prev ? createOp(EntityType.TRACKER, trackerId, OpType.UPDATE, { id: trackerId, ...prev }, { id: trackerId, ...updates }) : null;
  return { ops: [op], inverseOps: inverseOp ? [inverseOp] : [] };
});

registerHandler('tracker/delete', async (payload) => {
  const { trackerId, prev } = payload;
  if (!trackerId) return null;
  const op = createOp(EntityType.TRACKER, trackerId, OpType.DELETE, null, prev || null);
  const inverseOp = prev ? createOp(EntityType.TRACKER, trackerId, OpType.CREATE, prev, null) : null;
  return { ops: [op], inverseOps: inverseOp ? [inverseOp] : [] };
});

registerHandler('tracker/addEntry', async (payload) => {
  const { entry } = payload;
  if (!entry?.id) return null;
  const op = createOp(EntityType.TRACKER_ENTRY, entry.id, OpType.CREATE, entry, null);
  const inverseOp = createOp(EntityType.TRACKER_ENTRY, entry.id, OpType.DELETE, null, entry);
  return { ops: [op], inverseOps: [inverseOp], returnValue: entry };
});

registerHandler('tracker/updateEntry', async (payload) => {
  const { entryId, entry, prev } = payload;
  if (!entryId || !entry) return null;
  const op = createOp(EntityType.TRACKER_ENTRY, entryId, OpType.UPDATE, entry, prev || null);
  const inverseOp = prev ? createOp(EntityType.TRACKER_ENTRY, entryId, OpType.UPDATE, prev, entry) : null;
  return { ops: [op], inverseOps: inverseOp ? [inverseOp] : [] };
});

registerHandler('tracker/deleteEntry', async (payload) => {
  const { entryId, prev } = payload;
  if (!entryId) return null;
  const op = createOp(EntityType.TRACKER_ENTRY, entryId, OpType.DELETE, null, prev || null);
  const inverseOp = prev ? createOp(EntityType.TRACKER_ENTRY, entryId, OpType.CREATE, prev, null) : null;
  return { ops: [op], inverseOps: inverseOp ? [inverseOp] : [] };
});

// ═══════════════════════════════════════════════════════════════
// CRDT HANDLERS
// ═══════════════════════════════════════════════════════════════

registerHandler('crdt/update', async (payload) => {
  const { pageId, update } = payload;
  
  // DB addition deferred to persistenceWorker

  // Since crdt/update doesn't need to mutate Zustand directly (Yjs handles that),
  // we just create an op so it gets broadcasted to other tabs with canonical pageId.
  const op = createOp('CRDT', pageId, 'CRDT_UPDATE', { update, pageId });
  
  return { ops: [op], inverseOps: [] };
});
