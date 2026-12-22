import { create } from 'zustand';

export interface SecurityStore {
  derivedKey: CryptoKey | null;
  hmacKey: CryptoKey | null;
  isLocked: boolean;
  isInitialized: boolean;

  initialize: (hasPassword: boolean) => void;
  unlock: (keys: { aesKey?: CryptoKey; hmacKey?: CryptoKey } | any) => void;
  lock: () => void;
  setInitialized: (val: boolean) => void;
}

const _lockCleanups = new Set<() => void>();

/**
 * Registers a synchronous cleanup callback executed immediately when the vault locks.
 * Avoids circular imports while ensuring zero decrypted data survives in memory.
 */
export function registerLockCleanup(fn: () => void): () => void {
  _lockCleanups.add(fn);
  return () => { _lockCleanups.delete(fn); };
}

export const useSecurityStore = create<SecurityStore>((set) => ({
  derivedKey: null,     // CryptoKey handle (AES)
  hmacKey: null,        // CryptoKey handle (HMAC)
  isLocked: true,
  isInitialized: false,

  initialize: (hasPassword) => set({ isInitialized: hasPassword }),
  
  unlock: (keys) => set({ 
    derivedKey: (keys && keys.aesKey) ? keys.aesKey : keys, 
    hmacKey: (keys && keys.hmacKey) ? keys.hmacKey : null, 
    isLocked: false 
  }),
  
  lock: () => {
    // 1. Run all synchronously registered cleanups BEFORE clearing keys
    // (allows persistenceWorker / commandBus to flush or purge without microtask leaks)
    for (const cleanup of Array.from(_lockCleanups)) {
      try { cleanup(); } catch { /* ignore cleanup error */ }
    }

    // 2. Purge in-memory decrypted stores and cached blob URLs
    import('./blockStore').then(({ useBlockStore }) => {
      useBlockStore.setState(s => ({
        blockMap: {},
        blocks: {},
        blockOrder: [],
        focusBlockId: null,
        prewarmedBlockId: null,
        lastLoadId: (s.lastLoadId || 0) + 1,
      }));
    }).catch(() => {});
    import('./pageStore').then(({ usePageStore }) => {
      usePageStore.setState(s => ({
        pages: [],
        archivedPages: [],
        currentPageId: null,
        lastLoadId: (s.lastLoadId || 0) + 1,
      }));
    }).catch(() => {});
    import('./databaseStore').then(({ useDatabaseStore }) => {
      useDatabaseStore.setState({ databases: {} });
    }).catch(() => {});
    import('./intelligenceStore').then(({ useIntelligenceStore, cancelPendingFlashcardSync }) => {
      cancelPendingFlashcardSync();
      useIntelligenceStore.setState({
        nextActions: [],
        forgetting: { stalePages: [], abandonedTodos: [] },
        weeklyFocus: null,
        flashcards: [],
      });
    }).catch(() => {});
    import('./backlinkStore').then(({ useBacklinkStore, cancelPendingBacklinkIndexers, clearBacklinkTargets }) => {
      cancelPendingBacklinkIndexers();
      clearBacklinkTargets();
      useBacklinkStore.setState({
        forwardLinks: {},
        backwardLinks: {},
        backlinkDetails: {},
      });
    }).catch(() => {});
    import('./trackerStore').then(({ useTrackerStore }) => {
      useTrackerStore.setState({
        trackers: [],
        entries: [],
        currentTrackerId: null,
      });
    }).catch(() => {});
    import('../utils/intelligenceService').then(({ IntelligenceService }) => {
      IntelligenceService.invalidateCache();
    }).catch(() => {});
    import('../utils/blobService').then(({ revokeAllBlobUrls }) => {
      revokeAllBlobUrls();
    }).catch(() => {});
    set({ derivedKey: null, hmacKey: null, isLocked: true });
  },
  
  setInitialized: (val) => set({ isInitialized: val }),
}));
