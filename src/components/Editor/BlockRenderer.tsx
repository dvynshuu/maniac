import React, { useState, memo, useRef, useEffect, useCallback, useContext, Suspense, lazy, Component, type ReactNode } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { DragDropContext } from './DragDropContext';
import { CSS } from '@dnd-kit/utilities';
import { 
  GripVertical, Plus, Trash2, ArrowUp, ArrowDown, Copy,
  FileText, Heading1, Heading2, Heading3, CheckSquare,
  List, ListOrdered, ChevronRight, Code, Lightbulb,
  Quote, Sigma, Minus, Link2, RefreshCw
} from 'lucide-react';
import { BLOCK_TYPES } from '../../utils/constants';

// Fast direct imports for common text blocks
import TextBlock from './blocks/TextBlock';
import HeadingBlock from './blocks/HeadingBlock';
import TodoBlock from './blocks/TodoBlock';
import DividerBlock from './blocks/DividerBlock';
import ImageBlock from './blocks/ImageBlock';
import QuoteBlock from './blocks/QuoteBlock';
import CalloutBlock from './blocks/CalloutBlock';
import BulletBlock from './blocks/BulletBlock';
import NumberedBlock from './blocks/NumberedBlock';
import ToggleBlock from './blocks/ToggleBlock';
import ToggleHeadingBlock from './blocks/ToggleHeadingBlock';
import TableOfContentsBlock from './blocks/TableOfContentsBlock';
import BookmarkBlock from './blocks/BookmarkBlock';
import ColumnListBlock from './blocks/ColumnListBlock';
import ColumnBlock from './blocks/ColumnBlock';
import PageBlock from './blocks/PageBlock';
import SyncedBlock from './blocks/SyncedBlock';
import FileBlock from './blocks/FileBlock';
import AudioBlock from './blocks/AudioBlock';
import VideoBlock from './blocks/VideoBlock';
import PDFBlock from './blocks/PDFBlock';
import ButtonBlock from './blocks/ButtonBlock';
import BreadcrumbBlock from './blocks/BreadcrumbBlock';
import TemplateBlock from './blocks/TemplateBlock';
import FlashcardBlock from './blocks/FlashcardBlock';

// Lazy load heavy blocks to keep core editor bundle ultra-fast
const TableBlock = lazy(() => import('./blocks/TableBlock'));
const EmbedBlock = lazy(() => import('./blocks/EmbedBlock'));
const WidgetBlock = lazy(() => import('./blocks/WidgetBlock'));
const DatabaseBlock = lazy(() => import('../Database/DatabaseBlock'));
const TrackerBlock = lazy(() => import('../Tracker/TrackerBlock'));
const MathBlock = lazy(() => import('./blocks/MathBlock'));
const DiagramBlock = lazy(() => import('./blocks/DiagramBlock'));
const CodeBlock = lazy(() => import('./blocks/CodeBlock'));
import ContextMenu from '../Common/ContextMenu';
import { useBlockStore } from '../../stores/blockStore';
import { dispatch } from '../../core/commandBus';
import { useChildBlockIds } from '../../hooks/useChildBlockIds';
import { useEditorEngine } from '../../hooks/useEditorEngine';
import { useVirtualizerContext, useBlockVisible, getCachedHeight, setCachedHeight } from '../../hooks/useBlockVirtualizer';

class BlockErrorBoundary extends Component<{ blockId: string; blockType: string; children: ReactNode }, { hasError: boolean; message: string }> {
  constructor(props: { blockId: string; blockType: string; children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }
  componentDidCatch(error: Error) {
    console.error(`[BlockErrorBoundary] Block ${this.props.blockId} (${this.props.blockType}) crashed:`, error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: '6px',
            border: '1px solid var(--border-default)',
            background: 'var(--bg-secondary)',
            fontSize: '12px',
            color: 'var(--text-tertiary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <span>Failed to render {this.props.blockType} block: {this.state.message}</span>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ fontSize: '11px', padding: '2px 8px' }}
            onClick={() => this.setState({ hasError: false, message: '' })}
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

interface BlockRendererProps {
  blockId: string;
  index?: number;
}

const BlockRenderer = memo<BlockRendererProps>(({ blockId, index }: BlockRendererProps) => {
  // Granular selector: subscribes strictly to this block's identity to prevent cascade re-renders
  const block = useBlockStore(useCallback(s => s.blocks?.[blockId] ?? s.blockMap[blockId], [blockId]));
  const isSelected = useBlockStore(useCallback(s => s.selectedBlockIds.includes(blockId), [blockId]));
  // Performance: incremental child map instead of O(n) filter
  const childBlockIds = useChildBlockIds(blockId);
  const engine = useEditorEngine(block?.pageId);
  const virtualizer = useVirtualizerContext();
  const { activeId, overId, dropPosition } = useContext(DragDropContext);

  // ── ALL hooks must be called unconditionally (Rules of Hooks) ──
  const wrapperRef = useRef(null);
  const resizeObserverRef = useRef(null);
  const [menuPos, setMenuPos] = useState(null);

  // Per-block visibility via useSyncExternalStore
  const isVisible = useBlockVisible(blockId);

  // Register with IntersectionObserver
  const setWrapperRef = useCallback((node) => {
    if (wrapperRef.current && virtualizer) {
      virtualizer.unobserve(wrapperRef.current);
    }
    wrapperRef.current = node;
    if (node && virtualizer) {
      virtualizer.observe(node, blockId);
    }
  }, [virtualizer, blockId]);

  // ResizeObserver: cache measured heights for placeholders
  useEffect(() => {
    if (!isVisible || !wrapperRef.current) return;

    const element = wrapperRef.current;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
        if (height > 0) {
          setCachedHeight(blockId, height);
        }
      }
    });

    ro.observe(element);
    resizeObserverRef.current = ro;

    return () => {
      ro.disconnect();
      resizeObserverRef.current = null;
    };
  }, [isVisible, blockId]);


  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: blockId });

  // Combine sortable ref with our virtualizer ref
  const combinedRef = useCallback((node) => {
    setNodeRef(node);
    setWrapperRef(node);
  }, [setNodeRef, setWrapperRef]);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.3 : 1,
  };

  // ── Early returns AFTER all hooks ─────────────────────────────
  if (!block) return null;

  // Placeholder for offscreen blocks
  if (!isVisible) {
    const placeholderHeight = getCachedHeight(blockId);
    return (
      <div
        ref={combinedRef}
        style={{
          ...style,
          height: placeholderHeight,
          minHeight: 28,
        }}
        className="block-wrapper block-placeholder"
        data-block-id={block.id}
        {...attributes}
      />
    );
  }

  // ── Full render for visible blocks ────────────────────────────

  const renderBlockContent = () => {
    if (block._isDecrypting) {
      return (
        <div style={{ padding: '6px 0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div className="skeleton skeleton-text" style={{ width: '80%' }} />
        </div>
      );
    }

    switch (block.type) {
      case BLOCK_TYPES.TEXT:
        return <TextBlock block={block} />;
      case BLOCK_TYPES.QUOTE:
        return <QuoteBlock block={block} />;
      case BLOCK_TYPES.CALLOUT:
        return <CalloutBlock block={block} />;
      case BLOCK_TYPES.BULLET:
        return <BulletBlock block={block} />;
      case BLOCK_TYPES.NUMBERED:
        return <NumberedBlock block={block} />;
      case BLOCK_TYPES.CODE:
        return (
          <Suspense fallback={<div className="block-loading-placeholder" style={{ minHeight: 48 }} />}>
            <CodeBlock block={block} />
          </Suspense>
        );
      
      case BLOCK_TYPES.HEADING1:
      case BLOCK_TYPES.HEADING2:
      case BLOCK_TYPES.HEADING3:
        return <HeadingBlock block={block} />;
        
      case BLOCK_TYPES.TODO:
        return <TodoBlock block={block} />;
        
      case BLOCK_TYPES.DIVIDER:
        return <DividerBlock block={block} />;

      case BLOCK_TYPES.IMAGE:
        return <ImageBlock block={block} />;

      case BLOCK_TYPES.MATH:
        return (
          <Suspense fallback={<div className="block-loading-placeholder" style={{ minHeight: 32 }} />}>
            <MathBlock block={block} />
          </Suspense>
        );

      case BLOCK_TYPES.TRACKER:
        return (
          <Suspense fallback={<div className="block-loading-placeholder" style={{ minHeight: 48 }} />}>
            <TrackerBlock block={block} />
          </Suspense>
        );
        
      case BLOCK_TYPES.TABLE:
        return (
          <Suspense fallback={<div className="block-loading-placeholder" style={{ minHeight: 64 }} />}>
            <TableBlock block={block} />
          </Suspense>
        );
      case 'database':
        return (
          <Suspense fallback={<div className="block-loading-placeholder" style={{ minHeight: 64 }} />}>
            <DatabaseBlock block={block} />
          </Suspense>
        );

      case BLOCK_TYPES.TOGGLE:
        return <ToggleBlock block={block} />;

      case 'toggle_heading1':
      case 'toggle_heading2':
      case 'toggle_heading3':
      case BLOCK_TYPES.TOGGLE_HEADING1:
      case BLOCK_TYPES.TOGGLE_HEADING2:
      case BLOCK_TYPES.TOGGLE_HEADING3:
        return <ToggleHeadingBlock block={block} />;

      case 'table_of_contents':
      case BLOCK_TYPES.TABLE_OF_CONTENTS:
        return <TableOfContentsBlock block={block} />;

      case 'bookmark':
      case BLOCK_TYPES.BOOKMARK:
        return <BookmarkBlock block={block} />;

      case BLOCK_TYPES.EMBED:
        return (
          <Suspense fallback={<div className="block-loading-placeholder" style={{ minHeight: 48 }} />}>
            <EmbedBlock block={block} />
          </Suspense>
        );

      case BLOCK_TYPES.COUNTDOWN:
      case BLOCK_TYPES.POMODORO:
      case BLOCK_TYPES.PROGRESS_BAR:
      case BLOCK_TYPES.WIDGET:
        return (
          <Suspense fallback={<div className="block-loading-placeholder" style={{ minHeight: 48 }} />}>
            <WidgetBlock block={block} />
          </Suspense>
        );

      case BLOCK_TYPES.SYNCED_REFERENCE:
      case BLOCK_TYPES.SYNCED_BLOCK:
      case 'synced_block':
        return <SyncedBlock block={block} />;

      case BLOCK_TYPES.COLUMN_LIST:
        return <ColumnListBlock block={block} />;

      case BLOCK_TYPES.COLUMN:
        return <ColumnBlock block={block} />;

      case BLOCK_TYPES.PAGE:
        return <PageBlock block={block} />;

      case 'file':
      case BLOCK_TYPES.FILE:
        return <FileBlock block={block} />;

      case 'audio':
      case BLOCK_TYPES.AUDIO:
        return <AudioBlock block={block} />;

      case 'video':
      case BLOCK_TYPES.VIDEO:
        return <VideoBlock block={block} />;

      case 'pdf':
      case BLOCK_TYPES.PDF:
        return <PDFBlock block={block} />;

      case 'button':
      case BLOCK_TYPES.BUTTON:
        return <ButtonBlock block={block} />;

      case 'diagram':
      case BLOCK_TYPES.DIAGRAM:
        return (
          <Suspense fallback={<div className="block-loading-placeholder" style={{ minHeight: 48 }} />}>
            <DiagramBlock block={block} />
          </Suspense>
        );

      case 'breadcrumb':
      case BLOCK_TYPES.BREADCRUMB:
        return <BreadcrumbBlock block={block} />;

      case 'template':
      case BLOCK_TYPES.TEMPLATE:
        return <TemplateBlock block={block} />;

      case 'flashcard':
      case BLOCK_TYPES.FLASHCARD:
        return <FlashcardBlock block={block} />;

      case 'linked_database':
      case BLOCK_TYPES.LINKED_DATABASE:
        return (
          <Suspense fallback={<div className="block-loading-placeholder" style={{ minHeight: 64 }} />}>
            <DatabaseBlock block={block} />
          </Suspense>
        );
        
      default:
        return <TextBlock block={block} />;
    }
  };

  const handleMenuClick = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.shiftKey || e.altKey) {
      useBlockStore.getState().toggleBlockSelection(block.id);
      return;
    }
    setMenuPos({ x: e.clientX, y: e.clientY });
  };

  const handleMoveUp = () => {
    const { blockOrder, blockMap } = useBlockStore.getState();
    const idx = blockOrder.indexOf(block.id);
    if (idx <= 0) return;
    for (let i = idx - 1; i >= 0; i--) {
      const candidateId = blockOrder[i];
      const candidate = blockMap[candidateId];
      if ((candidate?.parentId || null) === (block.parentId || null)) {
        const prevIdx = i - 1;
        let afterId = null;
        for (let j = prevIdx; j >= 0; j--) {
          if ((blockMap[blockOrder[j]]?.parentId || null) === (block.parentId || null)) {
            afterId = blockOrder[j];
            break;
          }
        }
        engine.move(block.id, block.parentId || null, afterId);
        return;
      }
    }
  };

  const handleMoveDown = () => {
    const { blockOrder, blockMap } = useBlockStore.getState();
    const idx = blockOrder.indexOf(block.id);
    for (let i = idx + 1; i < blockOrder.length; i++) {
      const candidateId = blockOrder[i];
      const candidate = blockMap[candidateId];
      if ((candidate?.parentId || null) === (block.parentId || null)) {
        engine.move(block.id, block.parentId || null, candidateId);
        return;
      }
    }
  };

  const handleDuplicate = async () => {
    if (block.type === 'page' && block.properties?.pageId) {
      const { usePageStore } = await import('../../stores/pageStore');
      const newPage = await usePageStore.getState().duplicatePage(block.properties.pageId);
      const properties = { ...block.properties, ...(newPage ? { pageId: newPage.id } : {}) };
      await dispatch({
        type: 'block/create',
        payload: {
          pageId: block.pageId,
          type: block.type,
          parentId: block.parentId,
          afterBlockId: block.id,
          content: block.content,
          properties,
        }
      });
      return;
    }
    // Use Transaction.duplicateBlock to preserve all nested children & richText spans
    await engine.startTransaction().duplicateBlock(block.id, block.id).commit();
  };

  const handleDelete = () => {
    engine.deleteBlock(block.id);
  };

  const handleCopyBlockLink = async () => {
    try {
      const url = `${window.location.origin}/app/page/${block.pageId}#${block.id}`;
      await navigator.clipboard.writeText(url);
      const { useUIStore } = await import('../../stores/uiStore');
      useUIStore.getState().addToast('Copied direct link to block', 'success');
    } catch {
      const { useUIStore } = await import('../../stores/uiStore');
      useUIStore.getState().addToast('Failed to copy block link', 'error');
    }
  };

  const menuItems = [
    {
      label: 'Turn into...',
      icon: RefreshCw,
      children: [
        { label: 'Text', icon: FileText, action: () => engine.convertType(block.id, 'text') },
        { label: 'Heading 1', icon: Heading1, action: () => engine.convertType(block.id, 'heading1') },
        { label: 'Heading 2', icon: Heading2, action: () => engine.convertType(block.id, 'heading2') },
        { label: 'Heading 3', icon: Heading3, action: () => engine.convertType(block.id, 'heading3') },
        'divider',
        { label: 'To-do List', icon: CheckSquare, action: () => engine.convertType(block.id, 'todo') },
        { label: 'Bulleted List', icon: List, action: () => engine.convertType(block.id, 'bullet') },
        { label: 'Numbered List', icon: ListOrdered, action: () => engine.convertType(block.id, 'numbered') },
        { label: 'Toggle List', icon: ChevronRight, action: () => engine.convertType(block.id, 'toggle') },
        'divider',
        { label: 'Code Block', icon: Code, action: () => engine.convertType(block.id, 'code') },
        { label: 'Callout', icon: Lightbulb, action: () => engine.convertType(block.id, 'callout') },
        { label: 'Quote', icon: Quote, action: () => engine.convertType(block.id, 'quote') },
        { label: 'Math Equation', icon: Sigma, action: () => engine.convertType(block.id, 'math') },
        { label: 'Divider', icon: Minus, action: () => engine.convertType(block.id, 'divider') },
      ]
    },
    'divider',
    { label: 'Copy Block Link', icon: Link2, action: handleCopyBlockLink },
    { label: 'Duplicate', icon: Copy, action: handleDuplicate },
    'divider',
    { label: 'Move Up', icon: ArrowUp, action: handleMoveUp },
    { label: 'Move Down', icon: ArrowDown, action: handleMoveDown },
    'divider',
    { label: 'Delete', icon: Trash2, action: handleDelete, danger: true },
  ];

  const isOver = overId === blockId && activeId !== blockId;

  const blockTint = block.properties?.color;
  const blockTextColor = block.properties?.textColor;

  return (
    <div
      ref={combinedRef}
      style={{
        ...style,
        ...(blockTextColor ? { color: blockTextColor } : {}),
        ...(isSelected ? { outline: '1px solid var(--color-border-focus, var(--text-primary))', borderRadius: '6px', background: 'var(--color-selection, rgba(128,128,128,0.12))' } : {}),
      }}
      className={`block-wrapper block-${block.type.replace(/_/g, '-')} ${isDragging ? 'dragging' : ''} ${isSelected ? 'is-selected' : ''} ${blockTint ? `block-tint-${blockTint}` : ''}`}
      data-block-id={block.id}
      data-selected={isSelected ? 'true' : undefined}
      data-tint={blockTint || undefined}
      {...attributes}
    >
      {isOver && dropPosition === 'top' && (
        <div className="block-drop-indicator top" />
      )}
      <div
        className="block-gutter-controls"
        contentEditable={false}
        suppressContentEditableWarning
      >
        <button
          className="block-add-btn"
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            engine.insertAfter(block.id, 'text');
          }}
          title="Add block below (+)"
        >
          <Plus size={13} style={{ pointerEvents: 'none' }} />
        </button>
        <div
          className="block-handle"
          {...listeners}
          onClick={handleMenuClick}
          title="Drag to move or click for options (⋮⋮)"
        >
          <GripVertical size={13} style={{ pointerEvents: 'none' }} />
        </div>
      </div>
      
      {menuPos && (
        <ContextMenu 
          items={menuItems} 
          position={menuPos} 
          onClose={() => setMenuPos(null)} 
        />
      )}
      <div className="block-content">
        <BlockErrorBoundary blockId={block.id} blockType={block.type}>
          {renderBlockContent()}
        </BlockErrorBoundary>
      </div>
      {/* Skip generic child rendering for blocks that manage their own children */}
      {childBlockIds.length > 0 && 
       block.type !== BLOCK_TYPES.TOGGLE && 
       block.type !== 'toggle_heading1' &&
       block.type !== 'toggle_heading2' &&
       block.type !== 'toggle_heading3' &&
       block.type !== 'synced_block' &&
       block.type !== 'synced_reference' &&
       block.type !== 'database' &&
       block.type !== 'linked_database' &&
       block.type !== BLOCK_TYPES.COLUMN_LIST && 
       block.type !== BLOCK_TYPES.COLUMN && (
        <div className="block-children">
          {childBlockIds.filter(Boolean).map((childId, i) => (
            <BlockRenderer key={childId} blockId={childId} index={i} />
          ))}
        </div>
      )}
      {isOver && dropPosition === 'bottom' && (
        <div className="block-drop-indicator bottom" />
      )}
    </div>
  );
});

export default BlockRenderer;
