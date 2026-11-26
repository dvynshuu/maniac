/**
 * ─── Cross-Tab Sync Hook ────────────────────────────────────────
 * React hook that listens for operations from other tabs
 * and replays them into the local stores.
 */

import { useEffect } from 'react';
import { onMessage, initChannel, ChannelMessageType } from '../db/crossTabChannel';
import { replayRemoteOp } from '../core/commandBus';
import { receiveLamport } from '../db/opLog';
import { advanceVector } from '../db/actorId';

/**
 * Hook to keep this tab in sync with others.
 * Should be mounted once at the app root.
 */
export function useCrossTabSync() {
  useEffect(() => {
    initChannel();
    let replayQueue: Promise<void> = Promise.resolve();

    const unsub = onMessage((msg) => {
      if (msg.type === ChannelMessageType.OP_COMMITTED && msg.operation) {
        const op = msg.operation;

        // Update causal ordering
        if (op.lamport) {
          receiveLamport(op.lamport);
        }
        if (op.actorId && op.seq) {
          advanceVector(op.actorId, op.seq);
        }

        // Serialize async replay into local store
        replayQueue = replayQueue
          .then(() => replayRemoteOp(op))
          .catch(err => console.error('[useCrossTabSync] Remote replay failed:', err));
      }

      if (msg.type === ChannelMessageType.STORE_INVALIDATE) {
        // Force reload the relevant store
        if (msg.storeName === 'blocks') {
          Promise.all([
            import('../stores/blockStore'),
            import('../stores/pageStore'),
          ]).then(([{ useBlockStore }, { usePageStore }]) => {
            const blockState = useBlockStore.getState();
            const pageId = blockState.blockOrder.length > 0
              ? blockState.blockMap[blockState.blockOrder[0]]?.pageId
              : usePageStore.getState().currentPageId;
            if (pageId) {
              blockState.loadBlocks(pageId);
            }
          }).catch(() => {});
        }
        if (msg.storeName === 'pages') {
          import('../stores/pageStore').then(({ usePageStore }) => {
            usePageStore.getState().loadPages();
          }).catch(() => {});
        }
      }
    });

    return unsub;
  }, []);
}
