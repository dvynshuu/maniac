import { useState, useMemo } from 'react';
import { 
  Type, 
  Maximize2, 
  Minimize2, 
  Lock, 
  Unlock, 
  Star, 
  Download, 
  Trash2, 
  FileText,
  Check,
  AlignLeft,
  Copy,
  Share2
} from 'lucide-react';
import { usePageStore } from '../../stores/pageStore';
import { useBlockStore } from '../../stores/blockStore';
import { useUIStore } from '../../stores/uiStore';
import { compressSnapshot } from '../../utils/shareUtils';

export default function PageOptionsMenu({ page, updatePage, onClose, position }) {
  const deletePage = usePageStore((s) => s.deletePage);
  const toggleFavorite = usePageStore((s) => s.toggleFavorite);
  const blockMap = useBlockStore((s) => s.blockMap);
  const blockOrder = useBlockStore((s) => s.blockOrder);
  const addToast = useUIStore((s) => s.addToast);

  // Compute Word Count & Character Count for active page
  const stats = useMemo(() => {
    let text = (page?.title || '') + ' ';
    for (const id of blockOrder) {
      const block = blockMap[id];
      if (block && block.pageId === page?.id && block.content) {
        // Strip HTML tags for clean text
        const clean = block.content.replace(/<[^>]*>/g, ' ');
        text += clean + ' ';
      }
    }
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    const chars = text.trim().length;
    return { words, chars };
  }, [page, blockMap, blockOrder]);

  const fontStyle = page?.fontStyle || 'sans';
  const isFullWidth = page?.fullWidth !== false;
  const isSmallText = !!page?.smallText;
  const isLocked = !!page?.isLocked;
  const isFav = !!page?.isFavorite;

  const htmlToMarkdownInline = (html = '') => {
    if (!html) return '';
    return String(html)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<strong\b[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**')
      .replace(/<b\b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**')
      .replace(/<em\b[^>]*>([\s\S]*?)<\/em>/gi, '*$1*')
      .replace(/<i\b[^>]*>([\s\S]*?)<\/i>/gi, '*$1*')
      .replace(/<s\b[^>]*>([\s\S]*?)<\/s>/gi, '~~$1~~')
      .replace(/<del\b[^>]*>([\s\S]*?)<\/del>/gi, '~~$1~~')
      .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
      .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .trim();
  };

  const handleExportMarkdown = () => {
    let md = `# ${page?.title || 'Untitled'}\n\n`;
    if (page?.description) {
      md += `> ${page.description}\n\n`;
    }
    const pageBlocks = blockOrder
      .map(id => blockMap[id])
      .filter(b => b && b.pageId === page?.id);

    const byParent = new Map<string | null, any[]>();
    for (const b of pageBlocks) {
      const pKey = b.parentId || null;
      if (!byParent.has(pKey)) byParent.set(pKey, []);
      byParent.get(pKey)!.push(b);
    }

    const renderBlock = (block: any, depth = 0): string => {
      const indent = '  '.repeat(depth);
      const rawText = block.content || '';
      const text = block.type === 'code' || block.type === 'math' || block.type === 'diagram'
        ? rawText
        : htmlToMarkdownInline(rawText);
      const children = byParent.get(block.id) || [];
      const childMd = children.map(c => renderBlock(c, depth + 1)).join('');

      switch (block.type) {
        case 'heading1': return `# ${text}\n\n${childMd}`;
        case 'heading2': return `## ${text}\n\n${childMd}`;
        case 'heading3': return `### ${text}\n\n${childMd}`;
        case 'toggle_heading1':
          return `<details>\n<summary># ${text}</summary>\n\n${childMd}</details>\n\n`;
        case 'toggle_heading2':
          return `<details>\n<summary>## ${text}</summary>\n\n${childMd}</details>\n\n`;
        case 'toggle_heading3':
          return `<details>\n<summary>### ${text}</summary>\n\n${childMd}</details>\n\n`;
        case 'toggle':
          return `<details>\n<summary>${text || 'Toggle'}</summary>\n\n${childMd}</details>\n\n`;
        case 'bullet': return `${indent}- ${text}\n${childMd}`;
        case 'numbered': return `${indent}1. ${text}\n${childMd}`;
        case 'todo': return `${indent}- [${block.properties?.checked ? 'x' : ' '}] ${text}\n${childMd}`;
        case 'quote': return `> ${text}\n\n${childMd}`;
        case 'callout': {
          const emoji = block.properties?.emoji || '💡';
          return `> ${emoji} ${text}\n\n${childMd}`;
        }
        case 'code':
          return `\`\`\`${block.properties?.language || ''}\n${text}\n\`\`\`\n\n`;
        case 'math':
          return `$$\n${text}\n$$\n\n`;
        case 'diagram':
          return `\`\`\`mermaid\n${block.properties?.code || text}\n\`\`\`\n\n`;
        case 'table': {
          const cells: string[][] = Array.isArray(block.properties?.cells) ? block.properties.cells : [];
          if (cells.length === 0) return '';
          const fmtRow = (r: string[]) => `| ${r.map(c => htmlToMarkdownInline(c).replace(/\|/g, '\\|')).join(' | ')} |`;
          const header = fmtRow(cells[0]);
          const sep = `| ${cells[0].map(() => '---').join(' | ')} |`;
          const body = cells.slice(1).map(fmtRow).join('\n');
          return `${header}\n${sep}${body ? `\n${body}` : ''}\n\n`;
        }
        case 'image':
          return `![${block.properties?.caption || 'Image'}](${block.properties?.src || block.properties?.url || ''})\n\n`;
        case 'bookmark':
          return `[${block.properties?.title || block.properties?.url || 'Bookmark'}](${block.properties?.url || ''})\n\n`;
        case 'file':
        case 'audio':
        case 'video':
        case 'pdf':
          return `[${block.properties?.name || block.type.toUpperCase()}](${block.properties?.src || ''})\n\n`;
        case 'flashcard':
          if (block.properties?.cardType === 'cloze') {
            return `> **Flashcard:** ${block.properties?.clozeText || text}\n\n`;
          }
          return `> **Q:** ${block.properties?.question || text}\n> **A:** ${block.properties?.answer || ''}\n\n`;
        case 'divider':
          return `---\n\n`;
        case 'column_list':
        case 'column':
        case 'synced_block':
        case 'synced_reference':
          return childMd;
        default:
          return `${text ? `${indent}${text}\n\n` : ''}${childMd}`;
      }
    };

    const roots = byParent.get(null) || [];
    md += roots.map(b => renderBlock(b, 0)).join('');

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(page?.title || 'Untitled').replace(/[/\\?%*:|"<>]/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('Exported markdown file', 'success');
    onClose();
  };

  const handleShareSnapshot = async () => {
    try {
      const pageBlocks = blockOrder
        .map(id => blockMap[id])
        .filter(b => b && b.pageId === page?.id);

      const snapshot = {
        title: page?.title || 'Untitled',
        icon: page?.icon || '📄',
        coverImage: page?.coverImage || null,
        fullWidth: page?.fullWidth !== false,
        blocks: pageBlocks.map(b => ({
          id: b.id,
          type: b.type,
          content: b.content || '',
          properties: b.properties || {},
          sortOrder: b.sortOrder
        }))
      };

      const compressed = await compressSnapshot(snapshot);
      const shareUrl = `${window.location.origin}/share#data=${compressed}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      addToast('Copied shareable link to clipboard! Anyone can preview & clone.', 'success');
      onClose();
    } catch (err) {
      console.error('Failed to generate share link:', err);
      addToast('Failed to generate share link', 'error');
    }
  };

  return (
    <>
      <div className="page-options-overlay" onClick={onClose} />
      <div 
        className="page-options-popover" 
        style={{ top: position.top, right: position.right }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Font Style Switcher */}
        <div className="page-options-section">
          <div className="page-options-section-label">STYLE</div>
          <div className="page-font-style-grid">
            <button
              className={`page-font-style-btn font-sans ${fontStyle === 'sans' ? 'active' : ''}`}
              onClick={() => updatePage(page.id, { fontStyle: 'sans' })}
            >
              <span className="font-preview-title">Default</span>
              <span className="font-preview-sub">Clean sans-serif</span>
              {fontStyle === 'sans' && <Check size={13} className="font-check-icon" />}
            </button>
            <button
              className={`page-font-style-btn font-serif ${fontStyle === 'serif' ? 'active' : ''}`}
              onClick={() => updatePage(page.id, { fontStyle: 'serif' })}
            >
              <span className="font-preview-title">Serif</span>
              <span className="font-preview-sub">Editorial & calm</span>
              {fontStyle === 'serif' && <Check size={13} className="font-check-icon" />}
            </button>
            <button
              className={`page-font-style-btn font-mono ${fontStyle === 'mono' ? 'active' : ''}`}
              onClick={() => updatePage(page.id, { fontStyle: 'mono' })}
            >
              <span className="font-preview-title">Mono</span>
              <span className="font-preview-sub">Code & technical</span>
              {fontStyle === 'mono' && <Check size={13} className="font-check-icon" />}
            </button>
          </div>
        </div>

        <div className="page-options-divider" />

        {/* Toggles: Small Text & Full Width */}
        <div className="page-options-section">
          <div 
            className="page-options-row" 
            onClick={() => updatePage(page.id, { smallText: !isSmallText })}
          >
            <span className="page-options-row-label">Small text</span>
            <div className={`page-options-toggle-switch ${isSmallText ? 'is-on' : ''}`}>
              <div className="page-options-toggle-thumb" />
            </div>
          </div>

          <div 
            className="page-options-row" 
            onClick={() => updatePage(page.id, { fullWidth: !isFullWidth })}
          >
            <span className="page-options-row-label">Full width</span>
            <div className={`page-options-toggle-switch ${isFullWidth ? 'is-on' : ''}`}>
              <div className="page-options-toggle-thumb" />
            </div>
          </div>

          <div 
            className="page-options-row" 
            onClick={() => updatePage(page.id, { isLocked: !isLocked })}
          >
            <span className="page-options-row-label">Lock page</span>
            <div className={`page-options-toggle-switch ${isLocked ? 'is-on' : ''}`}>
              <div className="page-options-toggle-thumb" />
            </div>
          </div>
        </div>

        <div className="page-options-divider" />

        {/* Actions & Export */}
        <div className="page-options-section">
          <button 
            className="page-options-btn"
            onClick={handleShareSnapshot}
          >
            <Share2 size={15} />
            <span>Share Web Link / Template</span>
          </button>

          <button 
            className="page-options-btn"
            onClick={() => {
              toggleFavorite(page.id);
              onClose();
            }}
          >
            <Star size={15} style={isFav ? { color: 'var(--color-fg)', fill: 'var(--color-fg)' } : {}} />
            <span>{isFav ? 'Remove from Favorites' : 'Add to Favorites'}</span>
          </button>

          <button 
            className="page-options-btn"
            onClick={handleExportMarkdown}
          >
            <Download size={15} />
            <span>Export as Markdown</span>
          </button>

          <button 
            className="page-options-btn page-options-btn-danger"
            onClick={() => {
              deletePage(page.id);
              onClose();
            }}
          >
            <Trash2 size={15} />
            <span>Delete page</span>
          </button>
        </div>

        <div className="page-options-divider" />

        {/* Document Stats */}
        <div className="page-options-footer-stats">
          <span>Word count: <strong>{stats.words}</strong></span>
          <span>•</span>
          <span>Characters: <strong>{stats.chars}</strong></span>
        </div>
      </div>
    </>
  );
}
