/**
 * ─── Slash Command Registry ────────────────────────────────────
 * Provider-based command framework with fuzzy scoring,
 * async providers, categorization, and extension API.
 */

import { BLOCK_TYPE_META } from '../utils/constants';
import { usePageStore } from '../stores/pageStore';

export interface CommandItem {
  id: string;
  type?: string;
  label: string;
  description?: string;
  icon?: string;
  category?: string;
  score: number;
  action: string;
  providerId?: string;
  providerName?: string;
  pageId?: string;
  pageIcon?: string;
  count?: number;
  insertText?: string;
  [key: string]: any;
}

export interface CommandProvider {
  id: string;
  name: string;
  priority?: number;
  getItems: (query: string) => Promise<CommandItem[]>;
}

// ─── Fuzzy Scoring ──────────────────────────────────────────────

function fuzzyScore(query: string, target: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  
  if (t === q) return 100;
  if (t.startsWith(q)) return 80 + (q.length / t.length) * 20;
  const idx = t.indexOf(q);
  if (idx !== -1) return 50 + (q.length / t.length) * 20;
  const words = t.split(/\s+/);
  for (const word of words) {
    if (word.startsWith(q)) return 60 + (q.length / word.length) * 15;
  }
  let qi = 0;
  let matched = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) { matched++; qi++; }
  }
  if (qi === q.length) return 20 + (matched / t.length) * 20;
  return 0;
}

// ─── Provider Registry ──────────────────────────────────────────

const _providers: CommandProvider[] = [];

export function registerProvider(provider: CommandProvider): void {
  const existing = _providers.findIndex(p => p.id === provider.id);
  if (existing !== -1) {
    _providers[existing] = provider;
  } else {
    _providers.push(provider);
  }
  _providers.sort((a, b) => (a.priority || 50) - (b.priority || 50));
}

export async function getCommands(query: string): Promise<CommandItem[]> {
  const results = await Promise.all(
    _providers.map(async (provider) => {
      try {
        const items = await provider.getItems(query);
        return items.map(item => ({
          ...item,
          providerId: provider.id,
          providerName: provider.name,
        }));
      } catch (e) {
        console.warn(`[SlashRegistry] Provider "${provider.id}" failed:`, e);
        return [];
      }
    })
  );

  const all = results.flat();
  const seen = new Set<string>();
  const deduped: CommandItem[] = [];
  for (const item of all) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      deduped.push(item);
    }
  }

  return deduped
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score);
}

export async function getCommandsByCategory(query: string): Promise<Map<string, CommandItem[]>> {
  const commands = await getCommands(query);
  const categories = new Map<string, CommandItem[]>();
  
  for (const cmd of commands) {
    const cat = cmd.category || 'Other';
    if (!categories.has(cat)) categories.set(cat, []);
    categories.get(cat)!.push(cmd);
  }

  return categories;
}

// ─── Built-in Providers ─────────────────────────────────────────

// 1. Block Type Provider
registerProvider({
  id: 'block-types',
  name: 'Basic Blocks',
  priority: 10,
  getItems: async (query: string): Promise<CommandItem[]> => {
    const baseItems: CommandItem[] = Object.entries(BLOCK_TYPE_META)
      .filter(([type]) => type !== 'column' && type !== 'column_list')
      .map(([type, meta]) => {
        const labelScore = fuzzyScore(query, meta.label);
        const typeScore = fuzzyScore(query, type);
        const descScore = fuzzyScore(query, meta.description || '');
        let extraScore = 0;

        if (type === 'toggle_heading1') {
          extraScore = Math.max(fuzzyScore(query, 'th1'), fuzzyScore(query, 'toggle h1'), fuzzyScore(query, 'toggle heading 1'));
        } else if (type === 'toggle_heading2') {
          extraScore = Math.max(fuzzyScore(query, 'th2'), fuzzyScore(query, 'toggle h2'), fuzzyScore(query, 'toggle heading 2'));
        } else if (type === 'toggle_heading3') {
          extraScore = Math.max(fuzzyScore(query, 'th3'), fuzzyScore(query, 'toggle h3'), fuzzyScore(query, 'toggle heading 3'));
        } else if (type === 'table_of_contents') {
          extraScore = Math.max(fuzzyScore(query, 'toc'), fuzzyScore(query, 'outline'), fuzzyScore(query, 'contents'));
        } else if (type === 'bookmark') {
          extraScore = Math.max(fuzzyScore(query, 'url'), fuzzyScore(query, 'link'), fuzzyScore(query, 'preview'));
        } else if (type === 'synced_block' || type === 'synced_reference') {
          extraScore = Math.max(fuzzyScore(query, 'sync'), fuzzyScore(query, 'transclude'));
        } else if (type === 'file') {
          extraScore = Math.max(fuzzyScore(query, 'file'), fuzzyScore(query, 'attachment'), fuzzyScore(query, 'upload'));
        } else if (type === 'audio') {
          extraScore = Math.max(fuzzyScore(query, 'audio'), fuzzyScore(query, 'mp3'), fuzzyScore(query, 'music'), fuzzyScore(query, 'podcast'));
        } else if (type === 'video') {
          extraScore = Math.max(fuzzyScore(query, 'video'), fuzzyScore(query, 'mp4'), fuzzyScore(query, 'movie'), fuzzyScore(query, 'clip'));
        } else if (type === 'pdf') {
          extraScore = Math.max(fuzzyScore(query, 'pdf'), fuzzyScore(query, 'document'), fuzzyScore(query, 'reader'));
        } else if (type === 'button') {
          extraScore = Math.max(fuzzyScore(query, 'button'), fuzzyScore(query, 'action'), fuzzyScore(query, 'automation'));
        } else if (type === 'diagram') {
          extraScore = Math.max(fuzzyScore(query, 'mermaid'), fuzzyScore(query, 'diagram'), fuzzyScore(query, 'flowchart'), fuzzyScore(query, 'graph'));
        } else if (type === 'breadcrumb') {
          extraScore = Math.max(fuzzyScore(query, 'breadcrumb'), fuzzyScore(query, 'crumbs'), fuzzyScore(query, 'nav'));
        } else if (type === 'template') {
          extraScore = Math.max(fuzzyScore(query, 'template'), fuzzyScore(query, 'duplicate'), fuzzyScore(query, 'template button'));
        } else if (type === 'linked_database') {
          extraScore = Math.max(fuzzyScore(query, 'linked'), fuzzyScore(query, 'linked database'), fuzzyScore(query, 'linked view'), fuzzyScore(query, 'view'));
        } else if (type === 'flashcard') {
          extraScore = Math.max(
            fuzzyScore(query, 'flashcard'),
            fuzzyScore(query, 'card'),
            fuzzyScore(query, 'cloze'),
            fuzzyScore(query, 'recall'),
            fuzzyScore(query, 'srs'),
            fuzzyScore(query, 'quiz')
          );
        }

        const score = Math.max(labelScore, typeScore, descScore * 0.5, extraScore);

        let category = 'Basic';
        if (['heading1', 'heading2', 'heading3', 'toggle_heading1', 'toggle_heading2', 'toggle_heading3'].includes(type)) category = 'Basic';
        else if (['image', 'embed', 'code', 'math', 'bookmark', 'file', 'audio', 'video', 'pdf', 'diagram'].includes(type)) category = 'Media & Code';
        else if (['database', 'table', 'tracker', 'linked_database'].includes(type)) category = 'Database';
        else if (['toggle', 'callout', 'quote', 'divider', 'table_of_contents', 'synced_block', 'synced_reference', 'button', 'breadcrumb', 'template', 'flashcard'].includes(type)) category = 'Advanced';
        else if (['countdown', 'pomodoro', 'progress_bar', 'widget'].includes(type)) category = 'Widgets';

        return {
          id: `block:${type}`,
          type,
          label: meta.label,
          description: meta.description,
          icon: meta.icon,
          category,
          score,
          action: 'create_block',
        };
      });

    const col2Score = Math.max(fuzzyScore(query, '2 columns'), fuzzyScore(query, 'columns'), fuzzyScore(query, 'col2'), fuzzyScore(query, 'two'));
    const col3Score = Math.max(fuzzyScore(query, '3 columns'), fuzzyScore(query, 'columns'), fuzzyScore(query, 'col3'), fuzzyScore(query, 'three'));

    if (col2Score > 0) {
      baseItems.push({
        id: 'columns:2',
        type: 'column_list',
        label: '2 Columns',
        description: 'Create 2 side-by-side columns',
        icon: 'Columns',
        category: 'Advanced',
        score: col2Score,
        action: 'create_columns',
        count: 2,
      });
    }

    if (col3Score > 0) {
      baseItems.push({
        id: 'columns:3',
        type: 'column_list',
        label: '3 Columns',
        description: 'Create 3 side-by-side columns',
        icon: 'Columns',
        category: 'Advanced',
        score: col3Score,
        action: 'create_columns',
        count: 3,
      });
    }

    const boardScore = Math.max(
      fuzzyScore(query, 'board'), 
      fuzzyScore(query, 'habit'), 
      fuzzyScore(query, 'kanban'), 
      fuzzyScore(query, 'goals'),
      fuzzyScore(query, 'weekly')
    );
    if (boardScore > 0) {
      baseItems.push({
        id: 'block:board_custom',
        type: 'database',
        label: 'Board / Habit Tracker',
        description: 'Kanban board, habit tracker & multi-view database',
        icon: 'Layout',
        category: 'Database',
        score: Math.max(boardScore, 85),
        action: 'create_block',
      });
    }

    return baseItems;
  },
});

// 2. Page Link Provider
registerProvider({
  id: 'page-links',
  name: 'Link to Page',
  priority: 20,
  getItems: async (query: string): Promise<CommandItem[]> => {
    if (!query || query.length < 1) return [];
    
    const pages = usePageStore.getState().pages;
    return pages
      .filter(p => !p.isArchived)
      .map(p => {
        const title = p.title || 'Untitled';
        const score = fuzzyScore(query, title);
        return {
          id: `page:${p.id}`,
          pageId: p.id,
          label: title,
          description: 'Link to page',
          icon: 'FileText',
          category: 'Pages',
          score: score * 0.9,
          action: 'link_page',
          pageIcon: p.icon,
        };
      });
  },
});

// 3. Turn Into Provider
registerProvider({
  id: 'turn-into',
  name: 'Turn into',
  priority: 30,
  getItems: async (query: string): Promise<CommandItem[]> => {
    const turnQuery = query.toLowerCase();
    if (!turnQuery.startsWith('turn') && !turnQuery.startsWith('change') && !turnQuery.startsWith('convert')) {
      return [];
    }
    
    const subQuery = turnQuery
      .replace(/^(turn\s*into|change\s*to|convert\s*to)\s*/i, '')
      .trim();

    return Object.entries(BLOCK_TYPE_META).map(([type, meta]) => {
      const score = subQuery ? fuzzyScore(subQuery, meta.label) : 40;
      return {
        id: `turninto:${type}`,
        type,
        label: `Turn into ${meta.label}`,
        description: `Convert current block to ${meta.label.toLowerCase()}`,
        icon: meta.icon,
        category: 'Turn into',
        score,
        action: 'change_type',
      };
    });
  },
});

// ─── Safe Recursive-Descent Math Evaluator (no Function/eval) ──

function safeEvalArithmetic(rawExpr: string): number | null {
  const expr = rawExpr.replace(/,/g, '').replace(/\s+/g, '');
  if (!expr || !/^[\d+\-*/%().^]+$/.test(expr)) return null;

  let pos = 0;

  const peek = () => expr[pos];
  const consume = () => expr[pos++];

  const parseExpression = (): number => {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      val = op === '+' ? val + right : val - right;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      if (expr.slice(pos, pos + 2) === '**') break;
      const op = consume();
      const right = parsePower();
      if (op === '*') val *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        val /= right;
      } else {
        if (right === 0) throw new Error('Modulo by zero');
        val %= right;
      }
    }
    return val;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek() === '^') {
      consume();
      return Math.pow(base, parsePower());
    }
    if (expr.slice(pos, pos + 2) === '**') {
      pos += 2;
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    if (peek() === '+') { consume(); return parseUnary(); }
    if (peek() === '-') { consume(); return -parseUnary(); }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (peek() === '(') {
      consume();
      const inner = parseExpression();
      if (consume() !== ')') throw new Error('Unmatched parenthesis');
      return inner;
    }
    const start = pos;
    let seenDot = false;
    while (pos < expr.length) {
      const ch = expr[pos];
      if (ch >= '0' && ch <= '9') {
        pos++;
      } else if (ch === '.' && !seenDot) {
        seenDot = true;
        pos++;
      } else {
        break;
      }
    }
    if (pos === start) throw new Error('Expected number');
    const num = Number(expr.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Invalid number');
    return num;
  };

  try {
    const result = parseExpression();
    if (pos !== expr.length || typeof result !== 'number' || !Number.isFinite(result)) {
      return null;
    }
    return result;
  } catch {
    return null;
  }
}

// 4. Quick Calculator & Math Provider
registerProvider({
  id: 'quick-calc',
  name: 'Quick Calculator',
  priority: 5,
  getItems: async (query: string): Promise<CommandItem[]> => {
    if (!query) return [];
    let expr = query.trim();
    if (expr.toLowerCase().startsWith('calc')) {
      expr = expr.substring(4).trim();
    }

    if (!expr || !/^[\d\s+\-*/%().,^]+$/.test(expr)) return [];

    const calcResult = safeEvalArithmetic(expr);
    if (calcResult !== null && !isNaN(calcResult) && isFinite(calcResult)) {
      const formatted = Math.round(calcResult * 10000) / 10000;
      return [{
        id: `calc:${formatted}`,
        label: `${expr} = ${formatted}`,
        description: 'Insert calculation result',
        icon: 'Calculator',
        category: 'Calculations',
        score: 95,
        action: 'insert_text',
        insertText: String(formatted),
      }];
    }
    return [];
  },
});

// 5. Date & Productivity Helpers Provider
registerProvider({
  id: 'date-helpers',
  name: 'Date Helpers',
  priority: 15,
  getItems: async (query: string): Promise<CommandItem[]> => {
    const q = (query || '').toLowerCase().trim();
    const items: CommandItem[] = [];

    const now = new Date();
    const todayStr = now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    const timeStr = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

    if (fuzzyScore(q, 'today') > 0 || fuzzyScore(q, 'date') > 0) {
      items.push({
        id: 'helper:today',
        label: `Today: ${todayStr}`,
        description: 'Insert current date',
        icon: 'Calendar',
        category: 'Quick Helpers',
        score: Math.max(fuzzyScore(q, 'today'), fuzzyScore(q, 'date')),
        action: 'insert_text',
        insertText: todayStr,
      });
    }

    if (fuzzyScore(q, 'tomorrow') > 0) {
      items.push({
        id: 'helper:tomorrow',
        label: `Tomorrow: ${tomorrowStr}`,
        description: 'Insert tomorrow\'s date',
        icon: 'Calendar',
        category: 'Quick Helpers',
        score: fuzzyScore(q, 'tomorrow'),
        action: 'insert_text',
        insertText: tomorrowStr,
      });
    }

    if (fuzzyScore(q, 'time') > 0 || fuzzyScore(q, 'now') > 0) {
      items.push({
        id: 'helper:time',
        label: `Current Time: ${timeStr}`,
        description: 'Insert current timestamp',
        icon: 'Clock',
        category: 'Quick Helpers',
        score: Math.max(fuzzyScore(q, 'time'), fuzzyScore(q, 'now')),
        action: 'insert_text',
        insertText: `${todayStr} at ${timeStr}`,
      });
    }

    return items;
  },
});
