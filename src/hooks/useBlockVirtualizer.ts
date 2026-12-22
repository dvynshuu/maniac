/**
 * ─── useBlockVirtualizer ────────────────────────────────────────
 * IntersectionObserver-based block virtualization for PageEditor.
 *
 * Instead of mounting every BlockRenderer with a full TipTap instance,
 * only blocks within (viewport + overscan) are rendered. Offscreen blocks
 * are replaced with lightweight height-preserving placeholders.
 *
 * Key design decisions:
 *  - Single IntersectionObserver per page (not per block) for efficiency
 *  - ResizeObserver caches measured heights so placeholders are accurate
 *  - 200ms unmount delay prevents thrash during fast scrolling
 *  - Focus-pinned blocks bypass virtualization entirely
 *  - useSyncExternalStore pattern for per-block reactivity without context thrash
 */

import { createContext, useContext, useCallback, useEffect, useRef, useSyncExternalStore, createElement, ReactNode } from 'react';
import { useBlockStore } from '../stores/blockStore';
import { BLOCK_TYPES } from '../utils/constants';
import { useChildBlockIds } from './useChildBlockIds';

// ─── Module-level height cache (bounded LRU) ────────────────────
const MAX_HEIGHT_CACHE = 2000;
const heightCache = new Map<string, number>();

export function getCachedHeight(blockId: string): number {
  return heightCache.get(blockId) ?? 28;
}

export function setCachedHeight(blockId: string, height: number): void {
  if (height <= 0) return;
  if (heightCache.has(blockId)) {
    heightCache.delete(blockId);
  } else if (heightCache.size >= MAX_HEIGHT_CACHE) {
    const oldest = heightCache.keys().next().value;
    if (oldest !== undefined) heightCache.delete(oldest);
  }
  heightCache.set(blockId, height);
}

export interface VirtualizerApi {
  observe: (element: HTMLElement | null, blockId: string) => void;
  unobserve: (element: HTMLElement | null) => void;
  subscribe: (callback: () => void) => () => void;
  getBlockVisible: (blockId: string) => boolean;
  pinBlock: (blockId: string) => void;
  unpinBlock: (blockId: string) => void;
}

// ─── Virtualizer Context ────────────────────────────────────────
const VirtualizerContext = createContext<VirtualizerApi | null>(null);

export function VirtualizerProvider({ children, value }: { children: ReactNode; value: VirtualizerApi | null }) {
  return createElement(VirtualizerContext.Provider, { value }, children);
}

export function useVirtualizerContext(): VirtualizerApi | null {
  return useContext(VirtualizerContext);
}

// ─── Constants ──────────────────────────────────────────────────
const OVERSCAN_PX = 500;
const UNMOUNT_DELAY_MS = 200;
const MIN_BLOCKS_TO_VIRTUALIZE = 20;

// ─── Main Hook ──────────────────────────────────────────────────

export function useBlockVirtualizer(
  scrollElement: HTMLElement | null,
  blockIds: string[],
  pageId: string | null
): VirtualizerApi | null {
  // Subscribers: Set of callbacks to notify on visibility changes
  const subscribersRef = useRef<Set<() => void>>(new Set());

  // The set of blockIds that should be fully rendered
  const renderSetRef = useRef<Set<string>>(new Set());

  // Map from DOM element → blockId
  const elementMapRef = useRef<Map<Element, string>>(new Map());

  // Pending unmount timers: blockId → timeoutId
  const unmountTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // The IntersectionObserver instance
  const observerRef = useRef<IntersectionObserver | null>(null);

  // Force-visible set
  const pinnedRef = useRef<Set<string>>(new Set());

  // Track the last pageId we performed a full reset for
  const lastResetPageIdRef = useRef<string | null>(null);
  
  // Track previous block IDs to detect when the new page's blocks arrive
  const prevBlockIdsRef = useRef<string[] | null>(null);

  // Read focusBlockId directly from store via ref (avoids PageEditor re-renders)
  const focusBlockIdRef = useRef<string | null>(null);
  focusBlockIdRef.current = useBlockStore.getState().focusBlockId;

  const enabled = blockIds.length >= MIN_BLOCKS_TO_VIRTUALIZE;

  /** Notify all subscribers that visibility may have changed */
  const notify = useCallback(() => {
    subscribersRef.current.forEach((cb) => cb());
  }, []);

  // ── Reset virtualizer state on page navigation ────────────────
  // We only reset the virtualizer when the URL changes AND the new blocks have loaded.
  // This prevents resetting during block insertion/deletion, which would wipe pins.
  useEffect(() => {
    const isDifferentPage = lastResetPageIdRef.current !== pageId;
    const prevIds = prevBlockIdsRef.current;
    const idsChanged = !prevIds ||
      prevIds.length !== blockIds.length ||
      prevIds.some((id, idx) => id !== blockIds[idx]);

    if (isDifferentPage) {
      lastResetPageIdRef.current = pageId;

      // Clear stale state from previous page unconditionally so switching to <20-block pages doesn't retain stale IDs
      for (const timer of unmountTimersRef.current.values()) {
        clearTimeout(timer);
      }
      unmountTimersRef.current.clear();
      pinnedRef.current.clear();
      elementMapRef.current.clear();

      if (enabled) {
        // Pre-populate renderSet with only the initial viewport window + pinned focus target
        // from the visible DFS order to prevent mounting hundreds of editor instances synchronously.
        const initialVisibleCount = Math.min(25, blockIds.length);
        const initialBlockIds = blockIds.slice(0, initialVisibleCount);
        renderSetRef.current = new Set(initialBlockIds);
        const currentFocusId = useBlockStore.getState().focusBlockId;
        if (currentFocusId) {
          renderSetRef.current.add(currentFocusId);
        }

        notify();
      } else {
        renderSetRef.current.clear();
      }
    } else if (idsChanged && enabled) {
      // Structure changed within the same page (e.g. toggle expanded or collapsed)
      // Prune collapsed offscreen blocks from renderSet
      const visibleSet = new Set(blockIds);
      const currentFocusId = useBlockStore.getState().focusBlockId;
      let changed = false;
      for (const id of renderSetRef.current) {
        if (!visibleSet.has(id) && id !== currentFocusId && !pinnedRef.current.has(id)) {
          renderSetRef.current.delete(id);
          changed = true;
        }
      }
      if (changed) {
        notify();
      }
    }
    prevBlockIdsRef.current = blockIds;
  }, [pageId, blockIds, enabled, notify]);

  // ── Create / recreate observer ────────────────────────────────
  useEffect(() => {
    if (!enabled) return;

    const root = scrollElement;
    if (!root) return;

    observerRef.current?.disconnect();

    const observer = new IntersectionObserver(
      (entries) => {
        const renderSet = renderSetRef.current;
        let changed = false;

        for (const entry of entries) {
          const blockId = elementMapRef.current.get(entry.target);
          if (!blockId) continue;

          if (entry.isIntersecting) {
            if (!renderSet.has(blockId)) {
              renderSet.add(blockId);
              changed = true;
            }
            const timer = unmountTimersRef.current.get(blockId);
            if (timer) {
              clearTimeout(timer);
              unmountTimersRef.current.delete(blockId);
            }
          } else {
            if (renderSet.has(blockId) && !pinnedRef.current.has(blockId)) {
              if (!unmountTimersRef.current.has(blockId)) {
                const timer = setTimeout(() => {
                  unmountTimersRef.current.delete(blockId);
                  if (renderSet.has(blockId) && !pinnedRef.current.has(blockId) && blockId !== useBlockStore.getState().focusBlockId) {
                    renderSet.delete(blockId);
                    notify();
                  }
                }, UNMOUNT_DELAY_MS);
                unmountTimersRef.current.set(blockId, timer);
              }
            }
          }
        }

        if (changed) notify();
      },
      {
        root,
        rootMargin: `${OVERSCAN_PX}px 0px ${OVERSCAN_PX}px 0px`,
        threshold: 0,
      }
    );

    observerRef.current = observer;

    for (const [element] of elementMapRef.current) {
      observer.observe(element);
    }

    return () => {
      observer.disconnect();
      observerRef.current = null;
    };
  }, [enabled, scrollElement, notify]);

  // ── Cleanup timers on unmount ─────────────────────────────────
  useEffect(() => {
    return () => {
      for (const timer of unmountTimersRef.current.values()) {
        clearTimeout(timer);
      }
      unmountTimersRef.current.clear();
    };
  }, []);

  // ── Stable API object (never changes reference) ───────────────
  const apiRef = useRef<VirtualizerApi | null>(null);
  if (!apiRef.current) {
    apiRef.current = {
      observe: (element, blockId) => {
        if (!element) return;
        elementMapRef.current.set(element, blockId);
        observerRef.current?.observe(element);
      },
      unobserve: (element) => {
        if (!element) return;
        elementMapRef.current.delete(element);
        observerRef.current?.unobserve(element);
      },
      subscribe: (callback) => {
        subscribersRef.current.add(callback);
        return () => subscribersRef.current.delete(callback);
      },
      getBlockVisible: (blockId) => {
        if (pinnedRef.current.has(blockId)) return true;
        const currentFocusId = useBlockStore.getState().focusBlockId;
        if (blockId === currentFocusId) {
          if (!renderSetRef.current.has(blockId)) {
            renderSetRef.current.add(blockId);
          }
          return true;
        }
        return renderSetRef.current.has(blockId);
      },
      pinBlock: (blockId) => {
        pinnedRef.current.add(blockId);
        if (!renderSetRef.current.has(blockId)) {
          renderSetRef.current.add(blockId);
          notify();
        }
      },
      unpinBlock: (blockId) => {
        pinnedRef.current.delete(blockId);
      },
    };
  }

  if (!enabled) return null;
  return apiRef.current;
}

// ─── Per-Block Visibility Hook ──────────────────────────────────
/**
 * Used inside BlockRenderer to subscribe to visibility for one block.
 * Uses useSyncExternalStore for tear-free, concurrent-safe reads.
 */
export function useBlockVisible(blockId: string): boolean {
  const virtualizer = useVirtualizerContext();

  // Natively check if the block needs pinning to avoid 1-frame unmounts or losing active widgets/visible children
  const type = useBlockStore(s => s.blockMap[blockId]?.type);
  const childIds = useChildBlockIds(blockId);
  const needsPinning = type === BLOCK_TYPES.EMBED || 
                       type === BLOCK_TYPES.TRACKER ||
                       type === BLOCK_TYPES.DATABASE ||
                       type === BLOCK_TYPES.LINKED_DATABASE ||
                       type === BLOCK_TYPES.TABLE ||
                       type === BLOCK_TYPES.AUDIO ||
                       type === BLOCK_TYPES.VIDEO ||
                       type === BLOCK_TYPES.PDF ||
                       type === BLOCK_TYPES.CODE ||
                       type === BLOCK_TYPES.DIAGRAM ||
                       type === BLOCK_TYPES.MATH ||
                       type === BLOCK_TYPES.COLUMN_LIST ||
                       type === BLOCK_TYPES.COLUMN ||
                       type === BLOCK_TYPES.WIDGET ||
                       type === BLOCK_TYPES.COUNTDOWN ||
                       type === BLOCK_TYPES.POMODORO ||
                       type === BLOCK_TYPES.PROGRESS_BAR ||
                       childIds.length > 0;

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!virtualizer) return () => {};
      return virtualizer.subscribe(onStoreChange);
    },
    [virtualizer]
  );

  const getSnapshot = useCallback(() => {
    if (!virtualizer) return true;
    return virtualizer.getBlockVisible(blockId);
  }, [virtualizer, blockId]);

  const isVisible = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return needsPinning || isVisible;
}
