/**
 * ─── Backlink Store ─────────────────────────────────────────────
 * First-class index of page-to-page relationships.
 * Scans block content for mention/backlink nodes and maintains
 * a bidirectional link graph using an inverted block map for O(1) updates.
 */

import { create } from 'zustand';
import { db } from '../db/database';
import { scheduleIdle, CancelFn } from '../utils/idleScheduler';
import { SecurityService } from '../utils/securityService';
import { batchDecrypt } from '../utils/cryptoWorker';
import { useSecurityStore } from './securityStore';

// Pending idle backlink indexing jobs: blockId -> CancelFn
const _pendingBacklinkIndexers = new Map<string, CancelFn>();

/**
 * Debounce backlink indexing by 300ms–500ms using requestIdleCallback
 * so keystrokes never trigger backlink regex parsing or graph updates synchronously.
 */
export function scheduleIdleBacklinkIndex(
  blockId: string,
  sourcePageId: string,
  content?: string | null,
  delayMs = 350
): void {
  if (!blockId || !sourcePageId) return;

  const existingCancel = _pendingBacklinkIndexers.get(blockId);
  if (existingCancel) {
    existingCancel();
  }

  const cancel = scheduleIdle(() => {
    _pendingBacklinkIndexers.delete(blockId);
    useBacklinkStore.getState().indexBlock(blockId, sourcePageId, content);
  }, delayMs);

  _pendingBacklinkIndexers.set(blockId, cancel);
}

export function cancelPendingBacklinkIndexers(): void {
  for (const cancel of _pendingBacklinkIndexers.values()) {
    try { cancel(); } catch { /* ignore */ }
  }
  _pendingBacklinkIndexers.clear();
}

export function clearBacklinkTargets(): void {
  _blockTargets.clear();
}

export interface BacklinkDetail {
  sourcePageId: string;
  blockId: string;
  snippet: string;
}

export interface BacklinkStore {
  forwardLinks: Record<string, string[]>;
  backwardLinks: Record<string, string[]>;
  backlinkDetails: Record<string, BacklinkDetail[]>;

  indexBlock: (blockId: string, sourcePageId: string, content?: string | null) => void;
  removeBlockLinks: (blockId: string) => void;
  getBacklinks: (pageId: string) => string[];
  getForwardLinks: (pageId: string) => string[];
  getBacklinkDetails: (pageId: string) => BacklinkDetail[];
  rebuildIndex: () => Promise<void>;
}

// Inverted index for O(1) block target lookups: blockId -> Set<targetPageId>
const _blockTargets = new Map<string, Set<string>>();

export const useBacklinkStore = create<BacklinkStore>((set, get) => ({
  // Forward links: pageId → string[] of target pageIds
  forwardLinks: {},
  // Backward links: pageId → string[] of source pageIds
  backwardLinks: {},
  // Block-level index: targetPageId → [{ sourcePageId, blockId, snippet }]
  backlinkDetails: {},

  /**
   * Index a single block's content for mention/backlink nodes.
   * Extracts pageId references from data-page-id attributes using an inverted map.
   */
  indexBlock: (blockId: string, sourcePageId: string, content?: string | null) => {
    if (!blockId || !sourcePageId) return;
    const htmlContent = typeof content === 'string' ? content : '';

    // Parse out mention and backlink references from HTML
    const mentionRegex = /data-page-id="([^"]+)"/g;
    const newTargets = new Set<string>();
    let match;
    while ((match = mentionRegex.exec(htmlContent)) !== null) {
      if (match[1] && match[1] !== sourcePageId) {
        newTargets.add(match[1]);
      }
    }

    const prevTargets = _blockTargets.get(blockId) || new Set<string>();

    const { forwardLinks, backwardLinks, backlinkDetails } = get();
    let forwardChanged = false;
    let backwardChanged = false;
    let detailsChanged = false;

    const newForward = { ...forwardLinks };
    const newBackward = { ...backwardLinks };
    const newDetails = { ...backlinkDetails };

    // 1. Remove stale targets only for targets previously linked by this block (O(k))
    for (const oldTarget of prevTargets) {
      if (!newTargets.has(oldTarget)) {
        // Remove from details
        if (newDetails[oldTarget]) {
          newDetails[oldTarget] = newDetails[oldTarget].filter(d => d.blockId !== blockId);
          if (newDetails[oldTarget].length === 0) delete newDetails[oldTarget];
          detailsChanged = true;
        }

        // Check if any other block in sourcePageId still links to oldTarget
        const hasOtherLink = Object.values(newDetails[oldTarget] || []).some(
          d => d.sourcePageId === sourcePageId
        );
        if (!hasOtherLink) {
          if (newForward[sourcePageId]) {
            newForward[sourcePageId] = newForward[sourcePageId].filter(id => id !== oldTarget);
            forwardChanged = true;
          }
          if (newBackward[oldTarget]) {
            newBackward[oldTarget] = newBackward[oldTarget].filter(id => id !== sourcePageId);
            backwardChanged = true;
          }
        }
      }
    }

    // 2. Add or update new targets (O(k))
    if (newTargets.size > 0) {
      const snippet = htmlContent
        .replace(/<[^>]*>/g, '')
        .substring(0, 100)
        .trim();

      for (const targetId of newTargets) {
        // Update forward links
        const currentForward = newForward[sourcePageId] || [];
        if (!currentForward.includes(targetId)) {
          newForward[sourcePageId] = [...currentForward, targetId];
          forwardChanged = true;
        }

        // Update backward links
        const currentBackward = newBackward[targetId] || [];
        if (!currentBackward.includes(sourcePageId)) {
          newBackward[targetId] = [...currentBackward, sourcePageId];
          backwardChanged = true;
        }

        // Update details
        const currentDetails = newDetails[targetId] || [];
        const existingIdx = currentDetails.findIndex(d => d.blockId === blockId);
        const detailEntry = { sourcePageId, blockId, snippet };

        if (existingIdx >= 0) {
          if (currentDetails[existingIdx].snippet !== snippet) {
            newDetails[targetId] = [
              ...currentDetails.slice(0, existingIdx),
              detailEntry,
              ...currentDetails.slice(existingIdx + 1)
            ];
            detailsChanged = true;
          }
        } else {
          newDetails[targetId] = [...currentDetails, detailEntry];
          detailsChanged = true;
        }
      }
    }

    _blockTargets.set(blockId, newTargets);

    if (forwardChanged || backwardChanged || detailsChanged) {
      set({
        forwardLinks: forwardChanged ? newForward : forwardLinks,
        backwardLinks: backwardChanged ? newBackward : backwardLinks,
        backlinkDetails: detailsChanged ? newDetails : backlinkDetails,
      });
    }
  },

  /**
   * Remove a block's links when deleted.
   */
  removeBlockLinks: (blockId: string) => {
    const prevTargets = _blockTargets.get(blockId);
    if (!prevTargets || prevTargets.size === 0) return;

    const { forwardLinks, backwardLinks, backlinkDetails } = get();
    const newForward = { ...forwardLinks };
    const newBackward = { ...backwardLinks };
    const newDetails = { ...backlinkDetails };
    let forwardChanged = false;
    let backwardChanged = false;
    let detailsChanged = false;

    for (const targetId of prevTargets) {
      const existingDetails = newDetails[targetId];
      if (existingDetails) {
        const removedSourcePages = new Set(
          existingDetails.filter(d => d.blockId === blockId).map(d => d.sourcePageId)
        );
        const remaining = existingDetails.filter(d => d.blockId !== blockId);
        if (remaining.length === 0) delete newDetails[targetId];
        else newDetails[targetId] = remaining;
        detailsChanged = true;

        for (const sourcePageId of removedSourcePages) {
          const stillLinked = remaining.some(d => d.sourcePageId === sourcePageId);
          if (!stillLinked) {
            if (newForward[sourcePageId]) {
              newForward[sourcePageId] = newForward[sourcePageId].filter(id => id !== targetId);
              forwardChanged = true;
            }
            if (newBackward[targetId]) {
              newBackward[targetId] = newBackward[targetId].filter(id => id !== sourcePageId);
              backwardChanged = true;
            }
          }
        }
      }
    }

    _blockTargets.delete(blockId);
    if (forwardChanged || backwardChanged || detailsChanged) {
      set({
        forwardLinks: forwardChanged ? newForward : forwardLinks,
        backwardLinks: backwardChanged ? newBackward : backwardLinks,
        backlinkDetails: detailsChanged ? newDetails : backlinkDetails,
      });
    }
  },

  /**
   * Get all pages that link TO a given page.
   */
  getBacklinks: (pageId: string) => {
    const { backwardLinks } = get();
    return backwardLinks[pageId] || [];
  },

  /**
   * Get all pages that a given page links TO.
   */
  getForwardLinks: (pageId: string) => {
    const { forwardLinks } = get();
    return forwardLinks[pageId] || [];
  },

  /**
   * Get detailed backlink info for a page.
   */
  getBacklinkDetails: (pageId: string) => {
    const { backlinkDetails } = get();
    return backlinkDetails[pageId] || [];
  },

  /**
   * Full re-index from all blocks in the database.
   * Called on app startup with a single atomic state update.
   */
  rebuildIndex: async () => {
    _blockTargets.clear();
    const blocks = await db.blocks.toArray();
    const key = useSecurityStore.getState().derivedKey;

    const forwardLinks: Record<string, string[]> = {};
    const backwardLinks: Record<string, string[]> = {};
    const backlinkDetails: Record<string, BacklinkDetail[]> = {};
    const mentionRegex = /data-page-id="([^"]+)"/g;

    // Decrypt encrypted blocks in parallel batches to avoid serial startup stall
    const decryptedContents = key
      ? await batchDecrypt(
          blocks,
          key,
          async (block, k) => {
            const raw = block.content;
            if (!raw || typeof raw !== 'string') return '';
            if (!SecurityService.isEncrypted(raw)) return raw;
            try {
              return (await SecurityService.decrypt(raw, k)) ?? '';
            } catch {
              return '';
            }
          },
          25
        )
      : blocks.map(b => (typeof b.content === 'string' && !SecurityService.isEncrypted(b.content) ? b.content : ''));

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      const content = decryptedContents[i];
      const sourcePageId = block.pageId;
      if (!content || !sourcePageId) continue;

      const newTargets = new Set<string>();
      let match;
      mentionRegex.lastIndex = 0;
      while ((match = mentionRegex.exec(content)) !== null) {
        if (match[1] && match[1] !== sourcePageId) {
          newTargets.add(match[1]);
        }
      }

      if (newTargets.size > 0) {
        _blockTargets.set(block.id, newTargets);
        const snippet = content
          .replace(/<[^>]*>/g, '')
          .substring(0, 100)
          .trim();

        for (const targetId of newTargets) {
          if (!forwardLinks[sourcePageId]) forwardLinks[sourcePageId] = [];
          if (!forwardLinks[sourcePageId].includes(targetId)) {
            forwardLinks[sourcePageId].push(targetId);
          }

          if (!backwardLinks[targetId]) backwardLinks[targetId] = [];
          if (!backwardLinks[targetId].includes(sourcePageId)) {
            backwardLinks[targetId].push(sourcePageId);
          }

          if (!backlinkDetails[targetId]) backlinkDetails[targetId] = [];
          backlinkDetails[targetId].push({
            sourcePageId,
            blockId: block.id,
            snippet
          });
        }
      }
    }

    // Single atomic state update to prevent UI startup thrashing
    set({ forwardLinks, backwardLinks, backlinkDetails });
  },
}));
