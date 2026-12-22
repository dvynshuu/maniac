import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { getCommandsByCategory } from '../../core/slashCommandRegistry';
import { resolveDynamicIcon } from '../Common/IconResolver';
import EmojiIcon from '../Common/EmojiIcon';
import { Zap } from 'lucide-react';

interface SlashMenuProps {
  editor: any;
  query: string;
  onSelect: (type: any, options?: any) => void;
  onClose: () => void;
  onLinkPage?: (item: any) => void;
}

export default function SlashMenu({ editor, query, onSelect, onClose, onLinkPage }: SlashMenuProps) {
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [categories, setCategories] = useState(new Map());
  const [loading, setLoading] = useState(false);
  const menuRef = useRef(null);

  // Calculate coordinates relative to the cursor with smooth bounds checking
  const updateCoords = useCallback(() => {
    if (!editor) return;
    try {
      const { selection } = editor.state;
      const r = editor.view.coordsAtPos(selection.from);
      if (r) {
        const scrollTop = window.scrollY || document.documentElement.scrollTop;
        const scrollLeft = window.scrollX || document.documentElement.scrollLeft;

        let top = r.bottom + scrollTop + 4;
        let left = r.left + scrollLeft;

        const menuHeight = 340;
        const menuWidth = 290;

        if (r.bottom + menuHeight > window.innerHeight) {
          top = r.top + scrollTop - menuHeight - 8;
        }

        if (r.left + menuWidth > window.innerWidth) {
          left = window.innerWidth + scrollLeft - menuWidth - 16;
        }

        left = Math.max(16, left);
        setCoords({ top, left });
      }
    } catch (e) {
      console.warn('[SlashMenu] Positioning failed:', e);
    }
  }, [editor]);

  useEffect(() => {
    updateCoords();
  }, [updateCoords, query]);

  // Flatten categories to a single list for keyboard navigation
  const flatItems = useMemo(() => {
    const items = [];
    for (const [cat, cmds] of categories) {
      for (const cmd of cmds) {
        items.push({ ...cmd, _category: cat });
      }
    }
    return items;
  }, [categories]);

  // Fetch commands from registry with zero-delay for empty queries and light debounce for typed search
  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const runFetch = async () => {
      try {
        const result = await getCommandsByCategory(query);
        if (!cancelled) {
          setCategories(result);
          setSelectedIndex(0);
        }
      } catch (e) {
        console.warn('[SlashMenu] Failed to fetch commands:', e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    if (!query) {
      runFetch();
      return () => { cancelled = true; };
    }

    const timeout = setTimeout(runFetch, 25);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [query]);

  const handleSelect = useCallback((item) => {
    if (!item) return;
    if (item.action === 'link_page' && onLinkPage) {
      onLinkPage({ id: item.pageId, title: item.label, icon: item.pageIcon });
    } else if (item.action === 'insert_text') {
      if (editor && item.insertText) {
        const { state } = editor;
        const { from } = state.selection;
        const textBefore = state.doc.textBetween(0, from, '\n', '\0');
        const slashOffset = textBefore.lastIndexOf('/');
        if (slashOffset >= 0) {
          // Map textBefore offset back to ProseMirror document position safely
          const charsToDelete = textBefore.length - slashOffset;
          const deleteFrom = Math.max(1, from - charsToDelete);
          editor.chain().focus().deleteRange({ from: deleteFrom, to: from }).insertContent({ type: 'text', text: String(item.insertText) }).run();
        } else {
          editor.chain().focus().insertContent({ type: 'text', text: String(item.insertText) }).run();
        }
      }
      onClose();
    } else if (item.action === 'create_block') {
      onSelect(item.type);
    } else if (item.action === 'change_type') {
      onSelect(item.type, 'change_type');
    } else if (item.action === 'create_columns') {
      onSelect(item.type, { action: 'create_columns', count: item.count });
    } else {
      onSelect(item.type);
    }
  }, [editor, onClose, onLinkPage, onSelect]);

  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if (flatItems.length === 0) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((prev) => (prev + 1) % flatItems.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (flatItems[selectedIndex]) {
          handleSelect(flatItems[selectedIndex]);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('keydown', handleGlobalKeyDown, true);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown, true);
  }, [flatItems, selectedIndex, onClose, handleSelect]);

  useEffect(() => {
    if (menuRef.current) {
      const items = menuRef.current.querySelectorAll('.slash-menu-item');
      const selectedEl = items[selectedIndex];
      if (selectedEl) {
        selectedEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [selectedIndex]);

  if (flatItems.length === 0 && !loading) return null;

  // Track global index for keyboard nav
  let globalIndex = 0;
  let lastCategory = null;

  return createPortal(
    <div 
      className="slash-menu" 
      ref={menuRef} 
      contentEditable={false}
      style={{
        position: 'absolute',
        top: coords.top,
        left: coords.left,
      }}
    >
      {loading && flatItems.length === 0 && (
        <div className="slash-menu-loading">
          <span style={{ color: 'var(--text-tertiary)', fontSize: '12px', padding: '8px 12px' }}>Loading...</span>
        </div>
      )}
      {flatItems.map((item) => {
        const idx = globalIndex++;
        const showCategoryHeader = item._category !== lastCategory;
        lastCategory = item._category;
        
        const IconComponent = resolveDynamicIcon(item.icon, Zap);
        
        return (
          <div key={item.id}>
            {showCategoryHeader && (
              <div className="slash-menu-category">
                {item._category}
              </div>
            )}
            <div
              className={`slash-menu-item ${idx === selectedIndex ? 'active' : ''}`}
              onClick={() => handleSelect(item)}
              onMouseEnter={() => setSelectedIndex(idx)}
            >
              <div className="slash-menu-item-icon">
                {item.pageIcon ? (
                  <EmojiIcon emoji={item.pageIcon} size="18px" />
                ) : (
                  <IconComponent size={18} strokeWidth={1.5} />
                )}
              </div>
              <div className="slash-menu-item-text">
                <span className="slash-menu-item-label">{item.label}</span>
                <span className="slash-menu-item-desc">{item.description}</span>
              </div>
              {item.category === 'Pages' && (
                <span style={{ fontSize: '10px', color: 'var(--text-tertiary)', marginLeft: 'auto', paddingLeft: '8px' }}>
                  page
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>,
    document.body
  );
}
