import { create } from 'zustand';
import { db } from '../db/database';
import { SecurityService } from '../utils/securityService';
import { useSecurityStore } from './securityStore';
import { dispatch, undo as busUndo, transaction } from '../core/commandBus';
import { Page } from '../types/page';
import { compareSortOrder } from '../utils/helpers';

export interface PageStore {
  pages: Page[];
  archivedPages: Page[];
  currentPageId: string | null;
  lastLoadId: number;

  loadPages: () => Promise<void>;
  setCurrentPage: (pageId: string | null) => void;
  touchPage: (id: string) => Promise<void>;
  addPage: (parentId?: string | null) => Promise<any>;
  ensureRowPage: (rowId: string, databaseBlockId: string, title?: string, icon?: string) => Promise<any>;
  updatePage: (id: string, updates: Partial<Page>) => Promise<any>;
  deletePage: (id: string) => Promise<any>;
  bulkDeletePages: (ids: string[]) => Promise<any>;
  archivePage: (id: string) => Promise<any>;
  restorePage: (id: string) => Promise<any>;
  movePage: (pageId: string, newParentId: string | null) => Promise<any>;
  reorderPage: (pageId: string, newSortOrder: string) => Promise<any>;
  toggleFavorite: (id: string) => Promise<any>;
  duplicatePage: (id: string) => Promise<any>;
}

export const usePageStore = create<PageStore>((set, get) => ({
  pages: [],
  archivedPages: [],
  currentPageId: null,
  lastLoadId: 0,

  // Full load — only on app init & page navigation
  loadPages: async () => {
    const loadId = (get().lastLoadId || 0) + 1;
    set({ lastLoadId: loadId });

    const key = useSecurityStore.getState().derivedKey;
    const allPagesRaw = await db.pages.toArray();
    if (get().lastLoadId !== loadId) return;

    const unescapeTitle = (title: string | undefined | null) => {
      if (!title || typeof title !== 'string') return title;
      if (!title.includes('&')) return title;
      return title
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&apos;/g, "'");
    };

    // Auto-heal any persisted titles that had unescaped HTML entities or clean corrupt pages
    allPagesRaw.forEach(p => {
      if (!p.id || p.id === 'undefined') {
        if (p.id) db.pages.delete(p.id).catch(() => {});
        return;
      }
      if (p.title && p.title.includes('&amp;')) {
        const cleaned = unescapeTitle(p.title) || '';
        db.pages.update(p.id, { title: cleaned }).catch(() => {});
      }
    });

    const validPagesRaw = allPagesRaw.filter(p => p.id && p.id !== 'undefined');

    // Optimistic initial load (encrypted titles will show raw or placeholders)
    set({
      pages: validPagesRaw.filter(p => !p.isArchived).map(p => ({
        ...p,
        title: unescapeTitle(p._isEncrypted && key ? 'Decrypting...' : p.title) || ''
      })),
      archivedPages: validPagesRaw.filter(p => p.isArchived).map(p => ({
        ...p,
        title: unescapeTitle(p._isEncrypted && key ? 'Decrypting...' : p.title) || ''
      }))
    });

    if (key) {
      const decryptFn = async (p: Page, k: CryptoKey) => {
        if (p._isEncrypted && p.title) {
          try {
             const decrypted = await SecurityService.decrypt(p.title, k);
             return { ...p, title: decrypted ?? '🔒 Decryption Failed' };
          } catch {
             return { ...p, title: '🔒 Decryption Failed' };
          }
        }
        return p;
      };

      const { batchDecrypt } = await import('../utils/cryptoWorker');
      
      const onProgress = () => {
         // Optionally, we could stream updates here.
      };

      const allPages = await batchDecrypt(validPagesRaw, key, decryptFn, 50, onProgress);
      if (get().lastLoadId !== loadId) return;
      
      set({
        pages: allPages.filter(p => p.id && p.id !== 'undefined' && !p.isArchived).map(p => ({ ...p, title: unescapeTitle(p.title) || '' })),
        archivedPages: allPages.filter(p => p.id && p.id !== 'undefined' && p.isArchived).map(p => ({ ...p, title: unescapeTitle(p.title) || '' }))
      });
    }
  },

  setCurrentPage: (pageId) => {
    set({ currentPageId: pageId });
    if (pageId) get().touchPage(pageId);
  },

  touchPage: async (id) => {
    const now = Date.now();
    set(s => ({
      pages: s.pages.map(p => p.id === id ? { ...p, lastViewedAt: now } : p),
    }));
    await db.pages.update(id, { lastViewedAt: now });
  },

  addPage: async (parentId = null) => {
    return dispatch({
      type: 'page/create',
      payload: { parentId }
    });
  },

  ensureRowPage: async (rowId, databaseBlockId, title = '', icon = '📄') => {
    const { pages, archivedPages } = get();
    let page = pages.find(p => p.id === rowId) || archivedPages.find(p => p.id === rowId);
    if (page) return page;

    // Check DB in case pages state was not yet loaded or row was created elsewhere
    const existingDbPage = await db.pages.get(rowId);
    if (existingDbPage) {
      const key = useSecurityStore.getState().derivedKey;
      let existingTitle = existingDbPage.title;
      if (existingDbPage._isEncrypted && key && existingTitle) {
        try {
          existingTitle = await SecurityService.decrypt(existingTitle, key) || existingTitle;
        } catch { /* ignore */ }
      }
      const hydrated = { ...existingDbPage, title: existingTitle };
      set(s => ({
        pages: s.pages.some(p => p.id === rowId) ? s.pages : [...s.pages, hydrated]
      }));
      return hydrated;
    }

    return dispatch({
      type: 'page/create',
      payload: {
        id: rowId,
        parentId: databaseBlockId,
        title: title || 'Untitled Row',
        icon: icon || '📄',
        isDatabaseRow: true,
        databaseBlockId,
      }
    });
  },

  updatePage: async (id, updates) => {
    return dispatch({
      type: 'page/update',
      payload: { pageId: id, updates }
    });
  },

  deletePage: async (id) => {
    if (!id || id === 'undefined') return null;
    return dispatch({
      type: 'page/delete',
      payload: { pageId: id }
    });
  },

  bulkDeletePages: async (ids: string[]) => {
    const validIds = (ids || []).filter(id => Boolean(id) && id !== 'undefined');
    if (validIds.length === 0) {
      return { undo: () => {}, commit: () => {} };
    }

    await transaction(async () => {
      for (const id of validIds) {
        await dispatch({
          type: 'page/delete',
          payload: { pageId: id }
        });
      }
    });

    return {
      undo: async () => {
        await busUndo();
      },
      commit: async () => {
        try {
          await db.transaction('rw', [db.blocks, db.pages], async () => {
            for (const id of validIds) {
              await db.blocks.where('pageId').equals(id).delete();
              await db.pages.delete(id);
            }
          });
        } catch { /* ignore */ }
      }
    };
  },

  archivePage: async (id) => {
    const page = get().pages.find(p => p.id === id);
    const result = await dispatch({
      type: 'page/archive',
      payload: { pageId: id }
    });

    if (page) {
      import('./notificationStore').then(({ useNotificationStore }) => {
        useNotificationStore.getState().addNotification(
          'Page Archived',
          `"${page.title || 'Untitled'}" was moved to the archives.`,
          'info'
        );
      });
    }
    return result;
  },

  restorePage: async (id) => {
    const page = get().archivedPages.find(p => p.id === id);
    const result = await dispatch({
      type: 'page/restore',
      payload: { pageId: id }
    });

    if (page) {
      import('./notificationStore').then(({ useNotificationStore }) => {
        useNotificationStore.getState().addNotification(
          'Page Restored',
          `"${page.title || 'Untitled'}" was restored to your workspace.`,
          'info'
        );
      });
    }
    return result;
  },

  movePage: async (pageId, newParentId) => {
    return dispatch({
      type: 'page/move',
      payload: { pageId, newParentId }
    });
  },

  reorderPage: async (pageId, newSortOrder) => {
    return dispatch({
      type: 'page/reorder',
      payload: { pageId, newSortOrder }
    });
  },

  toggleFavorite: async (id) => {
    const page = get().pages.find(p => p.id === id);
    if (!page) return;
    return dispatch({
      type: 'page/update',
      payload: { pageId: id, updates: { isFavorite: !page.isFavorite } }
    });
  },

  duplicatePage: async (id) => {
    const page = get().pages.find(p => p.id === id);
    if (!page) return null;

    const { createId } = await import('../core/ids/identity');
    const key = useSecurityStore.getState().derivedKey;

    const newPage = await dispatch({
      type: 'page/create',
      payload: {
        parentId: page.parentId,
        title: `${page.title || 'Untitled'} (copy)`,
        icon: page.icon,
        coverImage: page.coverImage,
      }
    });

    if (newPage) {
      const blocks = await db.blocks.where('pageId').equals(id).toArray();
      blocks.sort((a, b) => compareSortOrder(a.sortOrder, b.sortOrder));

      // Decrypt blocks if stored encrypted and map old IDs -> new IDs before creation
      const oldToNewId = new Map<string, string>();
      const prepared: Array<{ oldParentId: string | null; newId: string; type: any; content: string; properties: Record<string, any> }> = [];
      for (const b of blocks) {
        const newId = createId();
        oldToNewId.set(b.id, newId);

        let content = typeof b.content === 'string' ? b.content : '';
        let props: Record<string, any> = {};
        if (b._isEncrypted && key) {
          if (SecurityService.isEncrypted(content)) {
            try { content = (await SecurityService.decrypt(content, key)) ?? ''; } catch { content = ''; }
          }
          if (typeof b.properties === 'string' && SecurityService.isEncrypted(b.properties)) {
            try {
              const dec = await SecurityService.decrypt(b.properties, key);
              props = dec ? JSON.parse(dec) : {};
            } catch { props = {}; }
          } else if (b.properties && typeof b.properties === 'object' && !Array.isArray(b.properties)) {
            props = { ...b.properties };
          }
        } else if (b.properties && typeof b.properties === 'object' && !Array.isArray(b.properties)) {
          props = { ...b.properties };
        }

        prepared.push({
          oldParentId: b.parentId || null,
          newId,
          type: b.type,
          content,
          properties: props,
        });
      }

      // Emit parents before children so nested hierarchy is preserved
      const ordered: typeof prepared = [];
      const emitted = new Set<string>();
      const byOldId = new Map(blocks.map((b, i) => [b.id, prepared[i]]));
      const emitItem = (oldId: string, item: typeof prepared[0]) => {
        if (emitted.has(oldId)) return;
        if (item.oldParentId && byOldId.has(item.oldParentId)) {
          emitItem(item.oldParentId, byOldId.get(item.oldParentId)!);
        }
        emitted.add(oldId);
        ordered.push(item);
      };
      blocks.forEach((b, i) => emitItem(b.id, prepared[i]));

      await transaction(async () => {
        for (const item of ordered) {
          await dispatch({
            type: 'block/create',
            payload: {
              id: item.newId,
              pageId: newPage.id,
              type: item.type,
              content: item.content,
              properties: item.properties,
              parentId: item.oldParentId ? (oldToNewId.get(item.oldParentId) ?? null) : null,
            }
          });
        }
      });
    }

    return newPage;
  },
}));
