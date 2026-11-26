import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { 
  ExternalLink, Play, Globe, Check, Trash2, 
  Copy, X, MessageSquare, MoreHorizontal 
} from 'lucide-react';
import { useEditorEngine } from '../../../hooks/useEditorEngine';
import { useBlockStore } from '../../../stores/blockStore';
import { dispatch } from '../../../core/commandBus';
import { sanitizeUrl } from '../../../utils/sanitizer';
import '../../../styles/embedBlock.css';

const WidgetBlock = lazy(() => import('./WidgetBlock'));

export function extractYouTubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/live\/)([^"&?\/\s]{11})/i;
  const match = url.match(regex);
  return match ? match[1] : null;
}

export default function EmbedBlock({ block }) {
  const rawUrl = block.properties?.url || '';
  const url = rawUrl ? sanitizeUrl(rawUrl) : '';
  const safeUrl = url === '#' ? '' : url;
  const caption = block.properties?.caption || '';
  const storedType = block.properties?.embedType || 'generic';
  const width = block.properties?.width || '100%';

  const engine = useEditorEngine(block.pageId);
  const focusBlockId = useBlockStore((s) => s.focusBlockId);

  const [inputUrl, setInputUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentInput, setCommentInput] = useState(caption);
  
  // Resizing state
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [isResizing, setIsResizing] = useState(false);
  const resizeStartRef = useRef<{ startX: number; startY: number; startWidth: number; startHeight: number } | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (caption) {
      setCommentInput(caption);
    }
  }, [caption]);

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
    };
  }, []);

  // If this block is a widget or widget selector, delegate to WidgetBlock
  const isWidgetBlock = ['countdown', 'pomodoro', 'progress_bar', 'widget'].includes(block.type);
  if (isWidgetBlock) {
    return (
      <Suspense fallback={<div className="block-loading-placeholder" style={{ minHeight: 48 }} />}>
        <WidgetBlock block={block} />
      </Suspense>
    );
  }

  // Auto-detect type only if URL yields a valid YouTube video ID
  const youtubeId = extractYouTubeId(safeUrl);
  const effectiveType = (storedType === 'generic' && youtubeId) || (storedType === 'youtube' && youtubeId)
    ? 'youtube' 
    : 'generic';

  if (block._isDecrypting) {
    return (
      <div className="block-embed-wrapper loading">
        <div className="block-embed-loading">
          <div className="spinner-small" />
          <span>Decrypting embed...</span>
        </div>
      </div>
    );
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === 'Backspace' || e.key === 'Delete') && !inputUrl && !url) {
      e.preventDefault();
      engine.deleteBlock(block.id);
    }
  };

  const handleSubmitUrl = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const rawTarget = inputUrl.trim();
    if (!rawTarget) return;
    const targetUrl = sanitizeUrl(rawTarget);
    if (targetUrl === '#') return;

    setIsSubmitting(true);
    const type = extractYouTubeId(targetUrl) ? 'youtube' : 'generic';

    await engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        url: targetUrl,
        embedType: type
      }
    });
    setIsSubmitting(false);
  };

  const handleSaveComment = async () => {
    await engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        caption: commentInput
      }
    });
    setCommentOpen(false);
  };

  const handleReset = async () => {
    await engine.updateBlock(block.id, {
      properties: {
        url: '',
        caption: '',
        embedType: 'generic',
        width: '100%',
        height: 'auto'
      }
    });
    setInputUrl('');
    setDropdownOpen(false);
    setCommentOpen(false);
  };

  const handleDuplicate = async () => {
    await dispatch({
      type: 'block/create',
      payload: {
        pageId: block.pageId,
        type: block.type,
        parentId: block.parentId,
        afterBlockId: block.id,
        content: block.content,
        properties: { ...block.properties }
      }
    });
    setDropdownOpen(false);
  };

  const startResizing = (e: React.MouseEvent, handle: 'right' | 'bottom' | 'corner') => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);

    const initialWidth = wrapperRef.current ? wrapperRef.current.offsetWidth : 400;
    const initialHeight = wrapperRef.current ? wrapperRef.current.offsetHeight : 300;

    resizeStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startWidth: initialWidth,
      startHeight: initialHeight
    };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!resizeStartRef.current || !wrapperRef.current) return;
      const dx = moveEvent.clientX - resizeStartRef.current.startX;
      const dy = moveEvent.clientY - resizeStartRef.current.startY;

      if (handle === 'right' || handle === 'corner') {
        const newWidth = Math.max(200, Math.min(1200, resizeStartRef.current.startWidth + dx));
        wrapperRef.current.style.width = `${newWidth}px`;
      }
      if (handle === 'bottom' || handle === 'corner') {
        const newHeight = Math.max(120, Math.min(800, resizeStartRef.current.startHeight + dy));
        wrapperRef.current.style.height = `${newHeight}px`;
      }
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      resizeCleanupRef.current = null;
    };

    const handleMouseUp = async () => {
      cleanup();
      setIsResizing(false);

      if (wrapperRef.current) {
        await engine.updateBlock(block.id, {
          properties: {
            ...block.properties,
            width: wrapperRef.current.style.width,
            height: wrapperRef.current.style.height
          }
        });
      }
    };

    resizeCleanupRef.current = cleanup;
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // 1. Populated URL Embed
  if (safeUrl) {
    let displayUrl = safeUrl;
    try {
      const parsed = new URL(safeUrl);
      displayUrl = parsed.hostname;
    } catch {
      // ignore
    }

    return (
      <div 
        ref={wrapperRef}
        className={`block-embed-wrapper ${effectiveType === 'youtube' ? 'has-video' : 'has-link'} ${isResizing ? 'resizing' : ''}`}
        style={{ width: width, height: block.properties?.height || 'auto' }}
        tabIndex={0}
      >
        <div className="block-embed-actions" contentEditable={false}>
          <button 
            className="block-embed-action-btn" 
            onClick={() => setCommentOpen(!commentOpen)}
            title="Add Caption / Note"
          >
            <MessageSquare size={14} />
            <span>Caption</span>
          </button>

          <a 
            href={safeUrl} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="block-embed-action-btn"
            title="Open Original Link"
          >
            <ExternalLink size={14} />
            <span>Open</span>
          </a>

          <div style={{ position: 'relative' }}>
            <button 
              className="block-embed-action-btn icon-only" 
              onClick={() => setDropdownOpen(!dropdownOpen)}
              title="Embed Options"
            >
              <MoreHorizontal size={14} />
            </button>

            {dropdownOpen && (
              <div className="block-embed-dropdown">
                <div className="block-embed-dropdown-item" onClick={handleReset}>
                  <X size={14} />
                  <span>Clear URL</span>
                </div>
                <div className="block-embed-dropdown-item" onClick={handleDuplicate}>
                  <Copy size={14} />
                  <span>Duplicate</span>
                </div>
                <div className="block-embed-dropdown-item danger" onClick={() => engine.deleteBlock(block.id)}>
                  <Trash2 size={14} />
                  <span>Delete</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="block-embed-container">
          {effectiveType === 'youtube' && youtubeId && (
            <iframe
              className="block-embed-iframe"
              src={`https://www.youtube.com/embed/${youtubeId}?rel=0&modestbranding=1`}
              title={caption || 'YouTube video'}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              sandbox="allow-scripts allow-same-origin allow-presentation"
              loading="lazy"
              allowFullScreen
              style={{ width: '100%', height: '100%', border: 'none' }}
            />
          )}

          {effectiveType === 'generic' && (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block-embed-link"
              style={{ height: '100%' }}
            >
              <div className="block-embed-link-icon">
                <Globe size={18} />
              </div>
              <div className="block-embed-link-text">
                <div className="block-embed-link-title">{caption || safeUrl}</div>
                <div className="block-embed-link-url">{displayUrl}</div>
              </div>
              <ExternalLink size={14} style={{ opacity: 0.5, marginLeft: '8px' }} />
            </a>
          )}
        </div>

        {commentOpen && (
          <div className="block-embed-comment-box" contentEditable={false}>
            <input 
              type="text" 
              className="block-embed-comment-input" 
              placeholder="Add annotation, caption or notes..."
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveComment()}
            />
            <button className="block-embed-comment-btn" onClick={handleSaveComment}>
              <Check size={14} />
            </button>
          </div>
        )}

        {/* Resize Handles */}
        <div className="embed-resizer-handle right" onMouseDown={(e) => startResizing(e, 'right')} />
        <div className="embed-resizer-handle bottom" onMouseDown={(e) => startResizing(e, 'bottom')} />
        <div className="embed-resizer-handle corner" onMouseDown={(e) => startResizing(e, 'corner')} />
      </div>
    );
  }

  // 2. Simple URL Embed Input Block
  return (
    <div className="block-embed-wrapper" tabIndex={0} onKeyDown={handleKeyDown}>
      <div className="block-embed-input-container">
        <form style={{ width: '100%' }} onSubmit={handleSubmitUrl}>
          <div className="block-embed-input-group">
            <input
              autoFocus
              type="text"
              className="block-embed-input"
              placeholder="Paste a YouTube or web link..."
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
            />
            <button 
              type="submit" 
              className="block-embed-submit-btn"
              disabled={!inputUrl || isSubmitting}
            >
              {isSubmitting ? 'Embedding...' : 'Embed'}
            </button>
          </div>
          <div className="block-embed-type-hint" style={{ marginTop: '12px', justifyContent: 'center' }}>
            <Play size={14} /> YouTube
            <span style={{ margin: '0 4px', opacity: 0.3 }}>•</span>
            <Globe size={14} /> Web Link
          </div>
        </form>
      </div>
    </div>
  );
}
