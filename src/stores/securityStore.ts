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
    // Purge in-memory decrypted stores and cached blob URLs for zero-knowledge safety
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
    import('./intelligenceStore').then(({ useIntelligenceStore }) => {
      useIntelligenceStore.setState({
        nextActions: [],
        forgetting: { stalePages: [], abandonedTodos: [] },
        weeklyFocus: null,
        flashcards: [],
      });
    }).catch(() => {});
    import('./backlinkStore').then(({ useBacklinkStore }) => {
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
    import('../utils/blobService').then(({ revokeAllBlobUrls }) => {
      revokeAllBlobUrls();
    }).catch(() => {});
    set({ derivedKey: null, hmacKey: null, isLocked: true });
  },
  
  setInitialized: (val) => set({ isInitialized: val }),
}));
