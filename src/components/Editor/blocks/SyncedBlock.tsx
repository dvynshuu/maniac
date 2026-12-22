import React, { useState, useMemo, useEffect } from 'react';
import { useBlockStore } from '../../../stores/blockStore';
import { useSecurityStore } from '../../../stores/securityStore';
import { SecurityService } from '../../../utils/securityService';
import { resolveBlockProperties } from '../../../utils/vaultMigration';
import { db } from '../../../db/database';
import { useEditorEngine } from '../../../hooks/useEditorEngine';
import { useChildBlockIds } from '../../../hooks/useChildBlockIds';
import { useShallow } from 'zustand/react/shallow';
import { selectSyncedCount } from '../../../core/derivedCache';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import BlockRenderer from '../BlockRenderer';
import { RefreshCw, Unlink, Copy, Check } from 'lucide-react';
import { EditorEngine } from '../../../core/editor/Engine';
import { createId } from '../../../core/ids/identity';
import { compareSortOrder } from '../../../utils/helpers';

export default function SyncedBlock({ block }: { block: any }) {
  const configuredSourceId = block.properties?.sourceBlockId || block.properties?.syncedBlockId || null;
  const isOriginal = block.properties?.isOriginal !== false && !configuredSourceId;
  const sourceId = isOriginal ? block.id : configuredSourceId;
  
  const storeSourceBlock = useBlockStore(useShallow(s => s.blockMap[sourceId]));
  const storeChildBlockIds = useChildBlockIds(sourceId);
  const engine = useEditorEngine(block.pageId);
  const [copied, setCopied] = useState(false);

  // Cross-page fallback: load source block & its children from Dexie if not in active page's blockStore
  const [remoteSource, setRemoteSource] = useState<any | null>(null);
  const [remoteChildren, setRemoteChildren] = useState<any[]>([]);
  const [checkedRemote, setCheckedRemote] = useState(false);

  useEffect(() => {
    if (isOriginal || storeSourceBlock || !sourceId) {
      setRemoteSource(null);
      setRemoteChildren([]);
      setCheckedRemote(false);
      return;
    }
    let cancelled = false;
    const loadRemote = async () => {
      try {
        const key = useSecurityStore.getState().derivedKey;
        const src = await db.blocks.get(sourceId);
        if (!src || cancelled) {
          if (!cancelled) setCheckedRemote(true);
          return;
        }
        const kids = await db.blocks.where('parentId').equals(sourceId).toArray();
        kids.sort((a, b) => compareSortOrder(a.sortOrder, b.sortOrder));
        const decKids = await Promise.all(kids.map(async (b: any) => {
          let content = b.content || '';
          if (b._isEncrypted && key && typeof content === 'string' && SecurityService.isEncrypted(content)) {
            content = (await SecurityService.decrypt(content, key)) ?? '🔒 Decryption Failed';
          }
          const properties = await resolveBlockProperties(b, key);
          return { ...b, content, properties };
        }));
        if (!cancelled) {
          setRemoteSource(src);
          setRemoteChildren(decKids);
          setCheckedRemote(true);
        }
      } catch {
        if (!cancelled) setCheckedRemote(true);
      }
    };
    loadRemote();
    return () => { cancelled = true; };
  }, [isOriginal, storeSourceBlock, sourceId]);

  const sourceBlock = storeSourceBlock || remoteSource;
  const childBlockIds = storeSourceBlock ? storeChildBlockIds : [];

  // Memoized derivedCache selector (previously executed selectSyncedCount on every render inside useCallback)
  const selectCount = useMemo(() => selectSyncedCount(sourceId), [sourceId]);
  const referenceCount = useBlockStore(selectCount);

  const handleCopySync = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify({
          type: 'maniac_synced_ref',
          sourceBlockId: sourceId,
        })
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignored */
    }
  };

  const handleUnsync = async () => {
    if (isOriginal) {
      // Convert original synced block to a normal container / text
      await engine.convertType(block.id, 'text');
    } else {
      // Detach reference: duplicate source children into local blocks under this block
      const store = useBlockStore.getState();
      const tx = engine.startTransaction();
      let afterId: string | null = null;
      for (const childId of childBlockIds) {
        const child = store.blockMap[childId];
        if (!child) continue;
        const newId = createId();
        tx.createBlock(child.type, block.id, afterId, { ...(child.properties || {}) });
        const op = tx.ops[tx.ops.length - 1];
        if (op) {
          op.payload.id = newId;
          op.payload.content = child.content;
        }
        afterId = newId;
      }
      tx.convertType(block.id, 'text', { sourceBlockId: undefined, isOriginal: undefined });
      await tx.commit();
    }
  };

  if (!sourceBlock && !isOriginal && checkedRemote) {
    return (
      <div className="synced-container-block is-orphaned">
        <div className="synced-header">
          <span className="synced-badge">
            <RefreshCw size={11} className="synced-icon" />
            <span>Synced Block</span>
          </span>
          <span className="synced-status-text">Original block was deleted</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`synced-container-block ${isOriginal ? 'is-original' : 'is-reference'}`}>
      <div className="synced-header" contentEditable={false} suppressContentEditableWarning>
        <div className="synced-badge-wrapper">
          <span className="synced-badge">
            <RefreshCw size={11} className="synced-icon" />
            <span>{isOriginal ? 'Original Synced Block' : 'Synced Reference'}</span>
          </span>
          <span className="synced-locations-count">
            Editing in {referenceCount} {referenceCount === 1 ? 'place' : 'places'}
          </span>
        </div>
        <div className="synced-actions">
          <button
            type="button"
            className="synced-action-btn"
            onClick={handleCopySync}
            title="Copy and paste on another page to sync"
          >
            {copied ? <Check size={12} color="var(--success)" /> : <Copy size={12} />}
            <span>{copied ? 'Copied' : 'Copy and sync'}</span>
          </button>
          <button
            type="button"
            className="synced-action-btn"
            onClick={handleUnsync}
            title="Unsync and convert to local block"
          >
            <Unlink size={12} />
            <span>Unsync</span>
          </button>
        </div>
      </div>

      <div className="synced-content-area">
        {!storeSourceBlock && remoteChildren.length > 0 ? (
          <div className="synced-remote-children" style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '4px 8px' }}>
            {remoteChildren.map((child) => (
              <div key={child.id} className="block-text" style={{ fontSize: '14px', color: 'var(--text-primary)' }}>
                {(child.content || '').replace(/<[^>]*>/g, '') || '\u00A0'}
              </div>
            ))}
          </div>
        ) : childBlockIds.length === 0 ? (
          <div
            className="block-text text-placeholder"
            style={{
              padding: '6px 8px',
              cursor: 'text',
              color: 'var(--text-placeholder)',
              fontSize: '14px',
            }}
            onClick={() => {
              const targetPageId = sourceBlock?.pageId || block.pageId;
              const targetEngine = targetPageId === engine.pageId ? engine : new EditorEngine(targetPageId);
              targetEngine.insertAfter(null, 'text', { parentId: sourceId });
            }}
          >
            Empty synced container. Click to add blocks...
          </div>
        ) : (
          <SortableContext items={childBlockIds.filter(Boolean)} strategy={verticalListSortingStrategy}>
            {childBlockIds.filter(Boolean).map((childId, index) => (
              <BlockRenderer key={childId} blockId={childId} index={index} />
            ))}
          </SortableContext>
        )}
      </div>
    </div>
  );
}
