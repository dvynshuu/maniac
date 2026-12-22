import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { usePageStore } from '../../stores/pageStore';
import { useBlockStore } from '../../stores/blockStore';
import { useShallow } from 'zustand/react/shallow';
import { useUIStore } from '../../stores/uiStore';
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';

import BlockRenderer from './BlockRenderer';
import SelectionToolbar from './SelectionToolbar';
import Breadcrumb from '../Layout/Breadcrumb';
import IconPicker from '../Common/IconPicker';
import EmojiIcon from '../Common/EmojiIcon';
import CoverPickerModal from './CoverPickerModal';
import PageOptionsMenu from './PageOptionsMenu';
import { debounce } from '../../utils/helpers';
import { sanitizeUrl } from '../../utils/sanitizer';
import { 
  ImageIcon, 
  X, 
  Cloud, 
  Brain, 
  Focus, 
  AlignCenter, 
  Star, 
  MoreHorizontal, 
  Sparkles, 
  Smile, 
  FileText, 
  Copy,
  Trash2,
  Lock,
  Maximize2
} from 'lucide-react';
import { storeBlob, loadBlobUrl, isBlobRef } from '../../utils/blobService';
import BacklinksPanel from './BacklinksPanel';
import { useRootBlockIds } from '../../hooks/useChildBlockIds';
import { useEditorEngine } from '../../hooks/useEditorEngine';
import { useBlockVirtualizer, VirtualizerProvider } from '../../hooks/useBlockVirtualizer';
import { selectVisibleDFSBlockIds } from '../../core/derivedCache';
import { DragDropContext } from './DragDropContext';
import ActiveRecallPanel from './ActiveRecallPanel';
import { useIntelligenceStore } from '../../stores/intelligenceStore';

function PageEditor({ pageId: pageIdProp }: { pageId?: string } = {}) {
  const { pageId: paramPageId } = useParams();
  const pageId = pageIdProp || paramPageId;
  const page = usePageStore(useShallow((s) => s.pages.find((p) => p.id === pageId)));
  const updatePage = usePageStore((s) => s.updatePage);
  const toggleFavorite = usePageStore((s) => s.toggleFavorite);
  const rootBlockIds = useRootBlockIds();
  const loadBlocks = useBlockStore((s) => s.loadBlocks);
  const setLastVisitedPageId = useUIStore((s) => s.setLastVisitedPageId);
  const isSaving = useUIStore((s) => s.isSaving);
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);

  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isTypewriterMode, setIsTypewriterMode] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [showDescriptionInput, setShowDescriptionInput] = useState(false);
  const [showIconPicker, setShowIconPicker] = useState(false);
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [showPageOptions, setShowPageOptions] = useState(false);
  const [pageOptionsPos, setPageOptionsPos] = useState({ top: 48, right: 32 });
  const [showCoverHover, setShowCoverHover] = useState(false);
  const [coverUrl, setCoverUrl] = useState(null);
  const [showSrsPopover, setShowSrsPopover] = useState(false);
  const titleInputRef = useRef(null);
  const descInputRef = useRef(null);
  const coverInputRef = useRef(null);
  const moreBtnRef = useRef(null);
  const [scrollElement, setScrollElement] = useState(null);

  const navigate = useNavigate();
  const engine = useEditorEngine(pageId);

  // Typewriter Mode: smoothly center the active block in viewport
  const activeBlockId = useUIStore(s => s.activeEditorBlockId);
  useEffect(() => {
    if (!isTypewriterMode || !activeBlockId) return;
    const el = document.querySelector<HTMLElement>(`[data-block-id="${activeBlockId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [isTypewriterMode, activeBlockId]);

  // Block virtualization — virtualizes visible DFS blocks (both root blocks and nested children inside open toggles)
  const visibleDFSBlockIds = useBlockStore(selectVisibleDFSBlockIds);
  const virtualizer = useBlockVirtualizer(scrollElement, visibleDFSBlockIds, pageId ?? null);

  // dnd-kit sensors
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const dragPositionRef = useRef<'top' | 'bottom' | null>(null);
  const [dragState, setDragState] = useState<{
    activeId: string | null;
    overId: string | null;
    dropPosition: 'top' | 'bottom' | null;
  }>({
    activeId: null,
    overId: null,
    dropPosition: null,
  });

  const handleDragStart = useCallback((event) => {
    setDragState({
      activeId: event.active.id,
      overId: null,
      dropPosition: null,
    });
    dragPositionRef.current = null;
  }, []);

  const handleDragMove = useCallback((event) => {
    const { active, over } = event;
    if (!active || !over) {
      if (dragPositionRef.current !== null) {
        dragPositionRef.current = null;
      }
      setDragState((prev) => {
        if (prev.overId === null && prev.dropPosition === null) return prev;
        return { ...prev, overId: null, dropPosition: null };
      });
      return;
    }

    let pos: 'top' | 'bottom' = 'bottom';
    if (active.rect.current.translated && over.rect) {
      const activeCenterY = active.rect.current.translated.top + active.rect.current.translated.height / 2;
      const overCenterY = over.rect.top + over.rect.height / 2;
      pos = activeCenterY < overCenterY ? 'top' : 'bottom';
    }

    dragPositionRef.current = pos;
    setDragState((prev) => {
      if (prev.activeId === active.id && prev.overId === over.id && prev.dropPosition === pos) {
        return prev;
      }
      return { activeId: active.id, overId: over.id, dropPosition: pos };
    });
  }, []);

  const handleDragCancel = useCallback(() => {
    setDragState({
      activeId: null,
      overId: null,
      dropPosition: null,
    });
    dragPositionRef.current = null;
  }, []);

  const handleDragEnd = useCallback((event) => {
    const { active, over } = event;

    // Clear states immediately
    setDragState({
      activeId: null,
      overId: null,
      dropPosition: null,
    });
    const dropPosition = dragPositionRef.current || 'bottom';
    dragPositionRef.current = null;

    if (!active || !over || active.id === over.id) return;

    const store = useBlockStore.getState();
    const { blockMap, blockOrder } = store;

    const activeBlock = blockMap[active.id];
    const overBlock = blockMap[over.id];
    if (!activeBlock || !overBlock) return;

    let targetParentId: string | null = null;
    let targetAfterBlockId: string | null = null;

    if (overBlock.type === 'column') {
      // Dragging directly onto a column container (e.g. empty column or header)
      targetParentId = overBlock.id;
      // Put at the end of the column
      const columnChildren = blockOrder.filter(id => blockMap[id]?.parentId === overBlock.id);
      targetAfterBlockId = columnChildren.length > 0 ? columnChildren[columnChildren.length - 1] : null;
    } else {
      // Dragging onto a normal block
      targetParentId = overBlock.parentId || null;
      const siblings = blockOrder.filter(id => 
        (blockMap[id]?.parentId || null) === targetParentId && id !== active.id
      );
      const overIndexInSiblings = siblings.indexOf(over.id);
      
      if (dropPosition === 'top') {
        // Place it before the overBlock
        targetAfterBlockId = overIndexInSiblings > 0 ? siblings[overIndexInSiblings - 1] : null;
      } else {
        // Place it after the overBlock
        targetAfterBlockId = over.id;
      }
    }

    // Normalizer/safety check to avoid cycles
    if (targetParentId === active.id) return;

    engine.move(active.id, targetParentId, targetAfterBlockId);
  }, [engine]);

  const debouncedUpdatePage = useRef(
    debounce((id, updates) => {
      updatePage(id, updates);
    }, 500)
  ).current;

  useEffect(() => {
    return () => {
      debouncedUpdatePage.flush?.();
    };
  }, [debouncedUpdatePage]);

  useEffect(() => {
    if (pageId) {
      loadBlocks(pageId).then(() => {
        try {
          const allBlocks = Object.values(useBlockStore.getState().blockMap);
          useIntelligenceStore.getState().syncBlockFlashcards(pageId, allBlocks);
        } catch {
          /* ignore */
        }
        // Support deep-linking to `#blockId` copied by "Copy Block Link"
        const rawHash = window.location.hash ? window.location.hash.slice(1) : '';
        if (rawHash && useBlockStore.getState().blockMap[rawHash]) {
          setTimeout(() => {
            const selector = `[data-block-id="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(rawHash) : rawHash}"]`;
            const targetEl = document.querySelector<HTMLElement>(selector);
            if (targetEl) {
              targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
              useBlockStore.getState().setFocusBlock(rawHash, 'start');
            }
          }, 80);
        }
      });
      setLastVisitedPageId(pageId);
    }
  }, [pageId, loadBlocks, setLastVisitedPageId]);

  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      const transclusion = (e.target as HTMLElement)?.closest('.transclusion-chip');
      if (transclusion) {
        const targetBlockId = transclusion.getAttribute('data-block-id');
        const targetPageId = transclusion.getAttribute('data-page-id');
        if (targetPageId && targetPageId !== pageId) {
          usePageStore.getState().setCurrentPage(targetPageId);
          navigate(`/app/page/${targetPageId}`);
        } else if (targetBlockId) {
          const escapedId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(targetBlockId) : targetBlockId;
          const targetEl = document.querySelector<HTMLElement>(`[data-block-id="${escapedId}"]`);
          if (targetEl) {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            useBlockStore.getState().setFocusBlock(targetBlockId, 'start');
          }
        }
        return;
      }

      const link = (e.target as HTMLElement)?.closest('a');
      if (link && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        const href = link.getAttribute('href');
        if (href) {
          const safeHref = sanitizeUrl(href);
          if (safeHref !== '#') {
            window.open(safeHref, '_blank', 'noopener,noreferrer');
          }
        }
      }
    };
    document.addEventListener('click', handleGlobalClick, true);
    return () => document.removeEventListener('click', handleGlobalClick, true);
  }, [pageId, navigate]);

  // Paste handler for "Copy and sync" (`maniac_synced_ref` clipboard payload)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text/plain');
      if (!text || !text.includes('maniac_synced_ref')) return;
      try {
        const parsed = JSON.parse(text);
        if (parsed?.type === 'maniac_synced_ref' && typeof parsed.sourceBlockId === 'string' && parsed.sourceBlockId) {
          e.preventDefault();
          const activeId = useBlockStore.getState().focusBlockId;
          engine.insertAfter(activeId || null, 'synced_block', {
            sourceBlockId: parsed.sourceBlockId,
            isOriginal: false,
          });
        }
      } catch {
        // Not valid JSON synced payload — allow normal paste
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [engine]);

  const lastSyncedPageIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!page) return;
    const isNewPage = lastSyncedPageIdRef.current !== page.id;
    lastSyncedPageIdRef.current = page.id;
    if (isNewPage || document.activeElement !== titleInputRef.current) {
      setTitle(page.title || '');
    }
    if (isNewPage || document.activeElement !== descInputRef.current) {
      setDescription(page.description || '');
    }
    if (isNewPage || page.description) {
      setShowDescriptionInput(!!page.description);
    }
    if (titleInputRef.current) {
      titleInputRef.current.style.height = 'auto';
      titleInputRef.current.style.height = titleInputRef.current.scrollHeight + 'px';
    }
  }, [page?.id, page?.title, page?.description]);

  useEffect(() => {
    let cancelled = false;
    const src = page?.coverImage;
    if (!src) {
      setCoverUrl(null);
      return;
    }
    if (isBlobRef(src)) {
      loadBlobUrl(src).then(url => {
        if (!cancelled) setCoverUrl(url);
      });
    } else {
      setCoverUrl(src);
    }
    return () => { cancelled = true; };
  }, [page?.coverImage]);

  useEffect(() => {
    const handleShortcuts = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsFocusMode((prev) => !prev);
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setIsTypewriterMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleShortcuts);
    return () => window.removeEventListener('keydown', handleShortcuts);
  }, []);

  if (!page) {
    return <div className="editor-container">Page not found.</div>;
  }

  const handleTitleChange = (e) => {
    const newTitle = e.target.value;
    setTitle(newTitle);
    e.target.style.height = 'auto';
    e.target.style.height = e.target.scrollHeight + 'px';
    debouncedUpdatePage(pageId, { title: newTitle });
  };

  const handleDescriptionChange = (e) => {
    const newDesc = e.target.value;
    setDescription(newDesc);
    e.target.style.height = 'auto';
    e.target.style.height = e.target.scrollHeight + 'px';
    debouncedUpdatePage(pageId, { description: newDesc });
  };

  const handleTitleKeyDown = async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (showDescriptionInput && descInputRef.current) {
        descInputRef.current.focus();
        return;
      }
      if (rootBlockIds.length === 0) {
        await engine.insertAfter(null, 'text');
      } else {
        useBlockStore.getState().setFocusBlock(rootBlockIds[0], 'start', 'down');
      }
    }
  };

  const handleIconSelect = (icon) => {
    updatePage(pageId, { icon });
    setShowIconPicker(false);
  };

  const handleAddIcon = () => {
    const DEFAULT_EMOJIS = ['📝', '✨', '💡', '🚀', '🎯', '🌿', '⚡', '🔥', '📚', '🎨'];
    const randomEmoji = DEFAULT_EMOJIS[Math.floor(Math.random() * DEFAULT_EMOJIS.length)];
    updatePage(pageId, { icon: randomEmoji });
  };

  const handleAddCover = () => {
    setShowCoverPicker(true);
  };

  const handleAddDescription = () => {
    setShowDescriptionInput(true);
    setTimeout(() => {
      descInputRef.current?.focus();
    }, 50);
  };

  const removeCover = () => {
    updatePage(pageId, { coverImage: null });
  };

  const handleOpenPageOptions = () => {
    const rect = moreBtnRef.current?.getBoundingClientRect();
    if (rect) {
      setPageOptionsPos({ top: rect.bottom + 8, right: window.innerWidth - rect.right });
    }
    setShowPageOptions(true);
  };

  const isModal = !!pageIdProp;
  const isLocked = !!page?.isLocked;
  const fontStyle = page?.fontStyle || 'sans';
  const isFullWidth = page?.fullWidth !== false;
  const isSmallText = !!page?.smallText;
  const isFav = !!page?.isFavorite;

  return (
    <div 
      className={`editor-scroll page-transition-enter ${isModal ? 'is-modal-editor' : ''} ${isFocusMode ? 'is-focus-mode' : ''} ${isTypewriterMode ? 'is-typewriter-mode' : ''}`} 
      ref={setScrollElement}
    >
      {!isModal && (
        <div 
          className="editor-topbar-wrapper"
          style={{ paddingLeft: sidebarOpen ? '32px' : '56px', paddingRight: '32px' }}
        >
          <Breadcrumb />
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-tertiary)', fontSize: '12px', position: 'relative' }}>
            {/* Favorite Star Button */}
            <button
              onClick={() => toggleFavorite(pageId)}
              className={`editor-toolbar-btn ${isFav ? 'active' : ''}`}
              title={isFav ? 'Remove from favorites' : 'Add to favorites'}
            >
              <Star size={13} style={isFav ? { color: 'var(--color-fg)', fill: 'var(--color-fg)' } : {}} />
            </button>

            {/* Lock Indicator */}
            {isLocked && (
              <div className="editor-lock-badge" title="Page is locked (editing disabled)">
                <Lock size={12} />
                <span>Locked</span>
              </div>
            )}

            {/* Focus / Zen Mode Button */}
            <button
              onClick={() => setIsFocusMode(!isFocusMode)}
              className={`editor-toolbar-btn ${isFocusMode ? 'active' : ''}`}
              title="Focus Mode: Dim non-active blocks (Ctrl+Shift+F)"
            >
              <Focus size={13} />
              <span>{isFocusMode ? 'Focus On' : 'Focus'}</span>
            </button>

            {/* Typewriter Mode Button */}
            <button
              onClick={() => setIsTypewriterMode(!isTypewriterMode)}
              className={`editor-toolbar-btn ${isTypewriterMode ? 'active' : ''}`}
              title="Typewriter Mode: Keep cursor centered (Ctrl+Shift+T)"
            >
              <AlignCenter size={13} />
              <span>{isTypewriterMode ? 'Typewriter On' : 'Typewriter'}</span>
            </button>

            {/* Active Recall / SRS Button */}
            <button
              onClick={() => setShowSrsPopover(!showSrsPopover)}
              className={`editor-toolbar-btn ${page.srsEnabled ? 'active active-recall' : ''}`}
            >
              <Brain size={13} />
              <span>Active Recall</span>
              {page.srsEnabled && page.srsNextReview && page.srsNextReview <= Date.now() && (
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--color-fg)', flexShrink: 0 }} />
              )}
            </button>

            {showSrsPopover && (
              <ActiveRecallPanel 
                page={page} 
                updatePage={updatePage} 
                onClose={() => setShowSrsPopover(false)} 
              />
            )}

            {/* Full Width / Standard Width Toggle */}
            <button
              onClick={() => updatePage(pageId, { fullWidth: !isFullWidth })}
              className={`editor-toolbar-btn ${isFullWidth ? 'active' : ''}`}
              title={isFullWidth ? 'Switch to centered width' : 'Switch to full width (expand across screen)'}
            >
              <Maximize2 size={13} />
              <span>{isFullWidth ? 'Full width' : 'Centered'}</span>
            </button>

            {/* More Options Menu Trigger */}
            <button
              ref={moreBtnRef}
              onClick={handleOpenPageOptions}
              className="editor-toolbar-btn"
              title="Page style & options"
            >
              <MoreHorizontal size={14} />
            </button>

            {/* Save Status Indicator */}
            <div className="editor-save-indicator">
              {isSaving ? (
                <>
                  <Cloud size={13} className="animate-pulse" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Cloud size={13} style={{ color: 'var(--color-fg-muted)' }} />
                  <span>Saved</span>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Hero Page Cover Banner */}
      {page.coverImage ? (
        <div 
          className="page-cover-enhanced"
          onMouseEnter={() => setShowCoverHover(true)}
          onMouseLeave={() => setShowCoverHover(false)}
        >
          {coverUrl && !coverUrl.startsWith('linear-gradient') && !coverUrl.startsWith('radial-gradient') ? (
            <img src={coverUrl} alt="Page cover" className="page-cover-img" />
          ) : (
            <div className="page-cover-gradient-bg" style={{ background: coverUrl || page.coverImage }} />
          )}
          <div className="page-cover-gradient" />
          {showCoverHover && (
            <div className="page-cover-actions">
              <button className="page-cover-btn" onClick={() => setShowCoverPicker(true)}>
                <Sparkles size={13} /> Change cover
              </button>
              <button className="page-cover-btn page-cover-btn-danger" onClick={removeCover}>
                <X size={13} /> Remove
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="page-cover-add-area">
          <button className="page-cover-add-btn" onClick={() => setShowCoverPicker(true)}>
            <ImageIcon size={13} /> Add cover
          </button>
        </div>
      )}

      {/* Main Document Content Canvas */}
      <div className={`editor-container font-${fontStyle} ${isFullWidth ? 'is-full-width' : ''} ${isSmallText ? 'is-small-text' : ''} ${isLocked ? 'is-locked-view' : ''}`}>
        
        {/* Top Action Bar (Add Icon / Add Cover / Add Description) */}
        {(!page.icon || !page.coverImage || !showDescriptionInput) && (
          <div className="page-header-action-bar">
            {!page.icon && (
              <button className="page-header-action-btn" onClick={handleAddIcon}>
                <Smile size={13} /> Add icon
              </button>
            )}
            {!page.coverImage && (
              <button className="page-header-action-btn" onClick={handleAddCover}>
                <ImageIcon size={13} /> Add cover
              </button>
            )}
            {!showDescriptionInput && (
              <button className="page-header-action-btn" onClick={handleAddDescription}>
                <FileText size={13} /> Add description
              </button>
            )}
          </div>
        )}

        {/* Page Icon Picker Trigger */}
        {page.icon && (
          <div style={{ position: 'relative' }}>
            <button 
              className={`page-icon-btn ${page.coverImage ? 'has-cover' : ''}`}
              onClick={() => setShowIconPicker(!showIconPicker)}
              title="Click to change icon"
            >
              <EmojiIcon emoji={page.icon} size="36px" />
            </button>
            
            {showIconPicker && (
              <IconPicker 
                onSelect={handleIconSelect} 
                onClose={() => setShowIconPicker(false)} 
              />
            )}
          </div>
        )}

        {/* Document Title Input */}
        <textarea
          ref={titleInputRef}
          className="page-title-input"
          placeholder="Untitled"
          value={title}
          onChange={handleTitleChange}
          onKeyDown={handleTitleKeyDown}
          disabled={isLocked}
          rows={1}
        />

        {/* Optional Page Description */}
        {showDescriptionInput && (
          <textarea
            ref={descInputRef}
            className="page-description-input"
            placeholder="Add a page description..."
            value={description}
            onChange={handleDescriptionChange}
            disabled={isLocked}
            rows={1}
          />
        )}

        {/* Modular Page Blocks */}
        <div className="page-blocks">
          {rootBlockIds.length === 0 ? (
            <div 
              className="block-text text-placeholder" 
              style={{ padding: '6px 0', cursor: 'text', color: 'var(--text-placeholder)' }}
              onClick={() => !isLocked && engine.insertAfter(null, 'text')}
            >
              {isLocked ? 'Page is locked.' : 'Click here or press Enter to add a block...'}
            </div>
          ) : (
            <DragDropContext.Provider value={dragState}>
              <VirtualizerProvider value={virtualizer}>
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragStart={handleDragStart}
                  onDragMove={handleDragMove}
                  onDragEnd={handleDragEnd}
                  onDragCancel={handleDragCancel}
                >
                  <SortableContext items={rootBlockIds.filter(Boolean)} strategy={verticalListSortingStrategy}>
                    {rootBlockIds.filter(Boolean).map((id, index) => (
                      <BlockRenderer
                        key={id}
                        blockId={id}
                        index={index}
                      />
                    ))}
                  </SortableContext>
                </DndContext>
              </VirtualizerProvider>
            </DragDropContext.Provider>
          )}
        </div>
        
        <div 
          style={{ height: '20vh', cursor: isLocked ? 'default' : 'text' }} 
          onClick={(e) => {
             if (!isLocked && e.target === e.currentTarget && rootBlockIds.length > 0) {
                 const lastId = rootBlockIds[rootBlockIds.length - 1];
                 const lastBlock = useBlockStore.getState().blockMap[lastId];
                 if (lastBlock && lastBlock.type === 'text' && (!lastBlock.content || lastBlock.content === '<p></p>' || lastBlock.content.trim() === '')) {
                   useBlockStore.getState().setFocusBlock(lastId, 'end');
                 } else {
                   engine.insertAfter(lastId, 'text');
                 }
             }
          }}
        />
        <BacklinksPanel pageId={pageId} />
        {!isLocked && <SelectionToolbar />}
      </div>

      {/* Cover Picker Modal */}
      {showCoverPicker && (
        <CoverPickerModal 
          onSelectCover={(cover) => updatePage(pageId, { coverImage: cover })} 
          onClose={() => setShowCoverPicker(false)} 
        />
      )}

      {/* Multi-block selection floating bar (Shift/Alt+Click drag handles) */}
      {!isLocked && <MultiBlockActionBar engine={engine} />}

      {/* Page Options / More Menu Popover */}
      {showPageOptions && (
        <PageOptionsMenu 
          page={page} 
          updatePage={updatePage} 
          onClose={() => setShowPageOptions(false)} 
          position={pageOptionsPos} 
        />
      )}
    </div>
  );
}

function MultiBlockActionBar({ engine }: { engine: any }) {
  const selectedBlockIds = useBlockStore(s => s.selectedBlockIds);
  const clearBlockSelection = useBlockStore(s => s.clearBlockSelection);

  if (selectedBlockIds.length === 0) return null;

  const handleBulkDuplicate = async () => {
    const tx = engine.startTransaction();
    for (const id of selectedBlockIds) {
      tx.duplicateBlock(id, id);
    }
    await tx.commit();
    clearBlockSelection();
  };

  const handleBulkDelete = async () => {
    const tx = engine.startTransaction();
    for (const id of selectedBlockIds) {
      tx.deleteBlock(id);
    }
    await tx.commit();
    clearBlockSelection();
  };

  return (
    <div
      className="sidebar-bulk-action-bar"
      role="toolbar"
      aria-label="Selected block actions"
      style={{
        position: 'fixed',
        bottom: '24px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 1200,
      }}
    >
      <span className="sidebar-bulk-badge">{selectedBlockIds.length}</span>
      <div className="sidebar-bulk-sep" />
      <button type="button" onClick={handleBulkDuplicate} title="Duplicate selected blocks" className="sidebar-bulk-icon-btn">
        <Copy size={14} />
      </button>
      <button type="button" onClick={handleBulkDelete} title="Delete selected blocks" className="sidebar-bulk-icon-btn danger">
        <Trash2 size={14} />
      </button>
      <div className="sidebar-bulk-sep" />
      <button type="button" onClick={clearBlockSelection} title="Clear block selection" className="sidebar-bulk-icon-btn">
        <X size={14} />
      </button>
    </div>
  );
}

export default PageEditor;
