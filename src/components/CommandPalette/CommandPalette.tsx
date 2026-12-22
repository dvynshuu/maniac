import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePageStore } from '../../stores/pageStore';
import { useUIStore } from '../../stores/uiStore';
import { db } from '../../db/database';
import { Search, FileText, Plus, Star, Type } from 'lucide-react';
import { useSecurityStore } from '../../stores/securityStore';
import DOMPurify from 'dompurify';

export default function CommandPalette({ onClose }: { onClose: () => void }) {
    const pages = usePageStore(s => s.pages);
    const addPage = usePageStore(s => s.addPage);
    const setCurrentPage = usePageStore(s => s.setCurrentPage);
    const [query, setQuery] = useState('');
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [blockResults, setBlockResults] = useState<any[]>([]);
    const inputRef = useRef<HTMLInputElement>(null);
    const navigate = useNavigate();
    const isEncrypted = useSecurityStore(s => !!s.derivedKey);

    useEffect(() => {
        if (inputRef.current) inputRef.current.focus();
    }, []);

    const lowerQuery = query.toLowerCase();
    
    // Page results
    const pageResults = useMemo(() => 
        pages
            .filter(p => !p.isArchived && !p.isDatabaseRow && (p.title || 'Untitled').toLowerCase().includes(lowerQuery))
            .map(p => ({ ...p, resultType: 'page' }))
            .slice(0, 6),
        [pages, lowerQuery]
    );

    // Full-text block content search (async, debounced)
    // Uses plain text search for unencrypted, and blind indexing (HMAC) for encrypted
    useEffect(() => {
        if (query.length < 2) {
            setBlockResults([]);
            return;
        }
        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                const queryWords = lowerQuery.split(/[\s\W]+/).filter(w => w.length > 1);
                let matches = [];
                
                if (queryWords.length > 0) {
                    const { hmacKey } = useSecurityStore.getState();
                    const { SecurityService } = await import('../../utils/securityService');
                    
                    let searchWords = queryWords;
                    if (isEncrypted && hmacKey) {
                        searchWords = await Promise.all(queryWords.map(w => SecurityService.hmacWord(w, hmacKey)));
                    }

                    // For encrypted words we need exact matches of the HMAC string.
                    // For plaintext we can use startsWithAnyOfIgnoreCase.
                    let rawMatches = [];
                    if (isEncrypted) {
                        if (hmacKey) {
                            rawMatches = await db.blocks.where('words').anyOf(searchWords).limit(10).toArray();
                        }
                    } else {
                        rawMatches = await db.blocks.where('words').startsWithAnyOfIgnoreCase(searchWords).limit(10).toArray();
                    }
                        
                    const uniqueMatches = [];
                    const seen = new Set();
                    for (const m of rawMatches) {
                        if (!seen.has(m.id)) {
                            seen.add(m.id);
                            uniqueMatches.push(m);
                        }
                    }
                    matches = uniqueMatches.slice(0, 5);
                }
                if (cancelled) return;

                // Enrich with page info and decrypt snippet if needed
                const { derivedKey } = useSecurityStore.getState();
                const { SecurityService } = await import('../../utils/securityService');
                const storePages = usePageStore.getState().pages;

                const enrichedRaw = await Promise.all(matches.map(async (b) => {
                    const storePage = storePages.find(p => p.id === b.pageId);
                    const page = storePage || (await db.pages.get(b.pageId));
                    if (!page || page.isArchived) return null;
                    let pageTitle = page?.title || 'Untitled';
                    if (!storePage && page?._isEncrypted && derivedKey && typeof page.title === 'string' && SecurityService.isEncrypted(page.title)) {
                        try {
                            pageTitle = (await SecurityService.decrypt(page.title, derivedKey)) ?? '🔒 Encrypted Page';
                        } catch {
                            pageTitle = '🔒 Encrypted Page';
                        }
                    }
                    
                    let plainText = b.content || '';
                    if (isEncrypted && b._isEncrypted && derivedKey) {
                        try {
                            plainText = (await SecurityService.decrypt(b.content, derivedKey)) ?? '🔒 Decryption Failed';
                        } catch {
                            plainText = '🔒 Encrypted Content';
                        }
                    }
                    
                    plainText = DOMPurify.sanitize(plainText || '', { ALLOWED_TAGS: [] });
                    const idx = plainText.toLowerCase().indexOf(lowerQuery);
                    const start = Math.max(0, idx - 30);
                    // if idx is -1 (due to stemming or exact hmac match vs substring), we just show start
                    const end = Math.min(plainText.length, (idx > -1 ? idx : 30) + lowerQuery.length + 30);
                    const snippet = (start > 0 ? '...' : '') + plainText.slice(start, end) + (end < plainText.length ? '...' : '');
                    
                    return {
                        id: b.id,
                        pageId: b.pageId,
                        pageTitle,
                        pageIcon: page?.icon || '📄',
                        blockType: b.type,
                        snippet,
                        resultType: 'block',
                    };
                }));
                const enriched = enrichedRaw.filter(Boolean);
                if (!cancelled) {
                    setBlockResults(enriched);
                }
            } catch (e) {
                console.error("Search failed:", e);
                if (!cancelled) {
                    setBlockResults([]);
                }
            }
        }, 200);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [query, lowerQuery, isEncrypted]);
        
    const cmds = [
        { id: 'cmd-new-page', title: 'Create new page', icon: Plus, run: async () => {
            const p = await addPage();
            setCurrentPage(p.id);
            navigate(`/app/page/${p.id}`);
            onClose();
        }},
        { id: 'cmd-dashboard', title: 'Go to Dashboard', icon: FileText, run: () => {
            navigate('/app');
            onClose();
        }},
        { id: 'cmd-toggle-sidebar', title: 'Toggle Sidebar', icon: Search, run: () => {
            useUIStore.getState().toggleSidebar();
            onClose();
        }},
        { id: 'cmd-toggle-theme', title: 'Toggle Light/Dark Theme', icon: Star, run: async () => {
            const { useSettingsStore } = await import('../../stores/settingsStore');
            const currentTheme = useSettingsStore.getState().theme;
            const nextTheme = currentTheme === 'light' ? 'dark' : 'light';
            useSettingsStore.getState().setSetting('theme', nextTheme);
            document.documentElement.setAttribute('data-theme', nextTheme);
            useUIStore.getState().addToast(`Theme switched to ${nextTheme} mode`, 'success');
            onClose();
        }},
        { id: 'cmd-open-settings', title: 'Open Settings', icon: FileText, run: () => {
            useUIStore.getState().openModal({ type: 'settings' });
            onClose();
        }}
    ].filter(c => c.title.toLowerCase().includes(lowerQuery));

    const results = [...pageResults, ...blockResults, ...cmds];

    useEffect(() => {
        setSelectedIndex(0);
    }, [query]);

    const handleKeyDown = (e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (results.length === 0) return;
            setSelectedIndex(prev => (prev + 1) % results.length);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (results.length === 0) return;
            setSelectedIndex(prev => (prev - 1 + results.length) % results.length);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (results[selectedIndex]) {
                const item = results[selectedIndex];
                if (item.resultType === 'page') {
                    setCurrentPage(item.id);
                    navigate(`/app/page/${item.id}`);
                    onClose();
                } else if (item.resultType === 'block') {
                    setCurrentPage(item.pageId);
                    navigate(`/app/page/${item.pageId}`);
                    onClose();
                } else if (item.run) {
                    item.run();
                }
            }
        }
    };

    // Highlight matching query text safely
    const highlightMatch = (text, q) => {
        if (!text || !q || q.length < 1) return text;
        const index = text.toLowerCase().indexOf(q.toLowerCase());
        if (index === -1) return text;
        const before = text.substring(0, index);
        const match = text.substring(index, index + q.length);
        const after = text.substring(index + q.length);
        return (
            <>
                {before}
                <mark className="cp-highlight">{match}</mark>
                {after}
            </>
        );
    };

    return (
        <div className="command-palette-overlay" onClick={onClose}>
            <div className="command-palette" onClick={e => e.stopPropagation()}>
                <div className="command-palette-input-wrapper">
                    <Search className="text-tertiary" size={18} style={{ color: 'var(--color-fg-tertiary)', flexShrink: 0 }} />
                    <input
                        ref={inputRef}
                        className="command-palette-input"
                        placeholder="Search pages, blocks, or type a command..."
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        onKeyDown={handleKeyDown}
                    />
                    {query && (
                      <button 
                        onClick={() => setQuery('')}
                        style={{ background: 'none', border: 'none', color: 'var(--text-tertiary)', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center' }}
                      >
                        <span style={{ fontSize: '11px', background: 'var(--bg-active)', borderRadius: '10px', padding: '2px 6px' }}>Clear</span>
                      </button>
                    )}
                </div>
                
                <div className="command-palette-results">
                    {results.length === 0 ? (
                        <div className="command-palette-empty" style={{ padding: '32px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                            <Search size={24} style={{ opacity: 0.3 }} />
                            <span style={{ color: 'var(--text-secondary)', fontSize: '13.5px', fontWeight: 500 }}>No results for "{query}"</span>
                            <span style={{ color: 'var(--text-tertiary)', fontSize: '12px' }}>Try searching by title, content keyword, or create a new page</span>
                        </div>
                    ) : (
                        results.map((item, idx) => {
                            const isSelected = idx === selectedIndex;
                            if (item.resultType === 'page') {
                                return (
                                    <div 
                                        key={item.id} 
                                        className={`command-palette-item ${isSelected ? 'active' : ''}`}
                                        onMouseEnter={() => setSelectedIndex(idx)}
                                        onClick={() => {
                                            setCurrentPage(item.id);
                                            navigate(`/app/page/${item.id}`);
                                            onClose();
                                        }}
                                    >
                                        <div className="command-palette-item-icon">
                                            {item.icon === '📝' ? <FileText size={16} /> : <span>{item.icon}</span>}
                                        </div>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                          <span className="command-palette-item-label">
                                            {highlightMatch(item.title || 'Untitled', query)}
                                          </span>
                                        </div>
                                        <span className="command-palette-item-kbd">Page</span>
                                    </div>
                                )
                            } else if (item.resultType === 'block') {
                                return (
                                    <div 
                                        key={item.id} 
                                        className={`command-palette-item ${isSelected ? 'active' : ''}`}
                                        onMouseEnter={() => setSelectedIndex(idx)}
                                        onClick={() => {
                                            setCurrentPage(item.pageId);
                                            navigate(`/app/page/${item.pageId}`);
                                            onClose();
                                        }}
                                    >
                                        <div className="command-palette-item-icon">
                                            <Type size={14} />
                                        </div>
                                        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                          <span className="command-palette-item-label" style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                                            {item.pageIcon} {highlightMatch(item.pageTitle, query)}
                                          </span>
                                          <span style={{ fontSize: '11px', color: 'var(--text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {highlightMatch(item.snippet, query)}
                                          </span>
                                        </div>
                                        <span className="command-palette-item-kbd">Block</span>
                                    </div>
                                )
                            } else {
                                const Icon = item.icon;
                                return (
                                    <div 
                                        key={item.id} 
                                        className={`command-palette-item ${isSelected ? 'active' : ''}`}
                                        onMouseEnter={() => setSelectedIndex(idx)}
                                        onClick={item.run}
                                    >
                                        <div className="command-palette-item-icon">
                                            <Icon size={16} style={{ color: 'var(--accent-primary)' }} />
                                        </div>
                                        <span className="command-palette-item-label">{item.title}</span>
                                        <span className="command-palette-item-kbd">Action</span>
                                    </div>
                                )
                            }
                        })
                    )}
                </div>

                <div className="command-palette-footer">
                  <div className="command-palette-hint">
                    <span className="cp-key">↑</span>
                    <span className="cp-key">↓</span>
                    <span>Navigate</span>
                  </div>
                  <div className="command-palette-hint">
                    <span className="cp-key">↵</span>
                    <span>Select</span>
                  </div>
                  <div className="command-palette-hint">
                    <span className="cp-key">Esc</span>
                    <span>Close</span>
                  </div>
                </div>
            </div>
        </div>
    );
}
