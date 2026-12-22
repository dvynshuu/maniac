import { nanoid } from 'nanoid';
import type { Page, Block, BlockType } from '../types';
import type { Tracker, TrackerEntry, TrackerField } from '../types/tracker';
import type { DatabaseProperty, DatabaseRow } from '../types/database';

export function createId(): string {
  return nanoid();
}

export function createPage(overrides: Partial<Page> = {}): Page {
  const now = Date.now();
  const sortOrder = overrides.sortOrder || (overrides as any).orderKey || 'm';
  return {
    workspaceId: overrides.workspaceId || 'local',
    parentId: overrides.parentId !== undefined ? overrides.parentId : null,
    title: overrides.title || '',
    icon: overrides.icon || '📝',
    coverImage: overrides.coverImage !== undefined ? overrides.coverImage : null,
    fullWidth: overrides.fullWidth !== undefined ? overrides.fullWidth : true,
    version: overrides.version !== undefined ? overrides.version : 1,
    actorId: overrides.actorId || 'local-actor',
    updatedLogical: overrides.updatedLogical !== undefined ? overrides.updatedLogical : now,
    isArchived: !!overrides.isArchived,
    createdBy: overrides.createdBy || 'local-actor',
    createdAt: overrides.createdAt || now,
    updatedAt: overrides.updatedAt || now,
    lastViewedAt: overrides.lastViewedAt || now,
    ...overrides,
    id: (overrides.id && String(overrides.id).trim() !== '' && overrides.id !== 'undefined') ? overrides.id : createId(),
    sortOrder,
    orderKey: sortOrder,
  };
}

export function createBlock(pageId: string, type: BlockType = 'text', overrides: Partial<Block> = {}): Block {
  const now = Date.now();
  const sortOrder = overrides.sortOrder || (overrides as any).orderKey || 'm';
  return {
    pageId,
    parentId: overrides.parentId !== undefined ? overrides.parentId : null,
    type,
    content: overrides.content || '',
    properties: overrides.properties || {},
    richText: overrides.richText || [],
    version: overrides.version !== undefined ? overrides.version : 1,
    actorId: overrides.actorId || 'local-actor',
    updatedLogical: overrides.updatedLogical !== undefined ? overrides.updatedLogical : now,
    createdAt: overrides.createdAt || now,
    updatedAt: overrides.updatedAt || now,
    ...overrides,
    id: (overrides.id && String(overrides.id).trim() !== '' && overrides.id !== 'undefined') ? overrides.id : createId(),
    sortOrder,
    orderKey: sortOrder,
  };
}

export function createTracker(overrides: Partial<Tracker> = {}): Tracker {
  const now = Date.now();
  return {
    name: 'Untitled Tracker',
    description: '',
    icon: '📊',
    fields: [],
    viewType: 'table',
    createdAt: now,
    updatedAt: now,
    ...overrides,
    id: (overrides.id && String(overrides.id).trim() !== '' && overrides.id !== 'undefined') ? overrides.id : createId(),
  };
}

export function createTrackerEntry(trackerId: string, data: Record<string, any> = {}, overrides: Partial<TrackerEntry> = {}): TrackerEntry {
  const now = Date.now();
  return {
    trackerId,
    data,
    createdAt: overrides.createdAt || now,
    updatedAt: now,
    ...overrides,
    id: (overrides.id && String(overrides.id).trim() !== '' && overrides.id !== 'undefined') ? overrides.id : createId(),
  };
}

export function createTrackerField(overrides: Partial<TrackerField> = {}): TrackerField {
  return {
    name: '',
    type: 'text',
    options: [],
    defaultValue: null,
    ...overrides,
    id: (overrides.id && String(overrides.id).trim() !== '' && overrides.id !== 'undefined') ? overrides.id : createId(),
  };
}

export function buildPageTree(pages: Page[]): any[] {
  const map: Record<string, any> = {};
  const roots: any[] = [];

  pages.forEach((p) => {
    map[p.id] = { ...p, children: [] };
  });

  pages.forEach((p) => {
    if (p.parentId && map[p.parentId]) {
      map[p.parentId].children.push(map[p.id]);
    } else {
      roots.push(map[p.id]);
    }
  });

  // Sort children by sortOrder
  const sortChildren = (nodes: any[]) => {
    nodes.sort((a, b) => compareSortOrder(a.sortOrder, b.sortOrder));
    nodes.forEach((n) => sortChildren(n.children));
  };
  sortChildren(roots);

  return roots;
}

export type DebouncedFunction<T extends (...args: any[]) => any> = ((...args: Parameters<T>) => void) & {
  cancel: () => void;
  flush: () => void;
};

export function debounce<T extends (...args: any[]) => any>(fn: T, ms = 300): DebouncedFunction<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastArgs: Parameters<T> | undefined;
  const debounced = (...args: Parameters<T>) => {
    lastArgs = args;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const argsToCall = lastArgs;
      timer = undefined;
      lastArgs = undefined;
      if (argsToCall !== undefined) fn(...argsToCall);
    }, ms);
  };
  debounced.cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    lastArgs = undefined;
  };
  debounced.flush = () => {
    if (timer !== undefined && lastArgs !== undefined) {
      const argsToCall = lastArgs;
      clearTimeout(timer);
      timer = undefined;
      lastArgs = undefined;
      fn(...argsToCall);
    }
  };
  return debounced;
}

export function formatDate(timestamp: number | null | undefined): string {
  if (!timestamp) return '';
  return new Date(timestamp).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(timestamp: number | null | undefined): string {
  if (!timestamp) return '';
  return new Date(timestamp).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getPlainText(html: string | null | undefined): string {
  if (!html || typeof html !== 'string') return '';
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return (doc.body?.textContent || '').trim();
  }
  return html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

export function createProperty(overrides: Partial<DatabaseProperty> = {}): DatabaseProperty {
  return {
    id: createId(),
    name: 'Untitled',
    type: 'text',
    width: 200,
    config: {},
    ...overrides,
  };
}

const ROW_META_KEYS = new Set(['id', 'blockId', 'values', 'createdAt', 'updatedAt']);

export function createDatabaseRow(schema: DatabaseProperty[] = [], overrides: Partial<DatabaseRow> & Record<string, any> = {}): DatabaseRow {
  const now = Date.now();
  const values: Record<string, any> = {};
  schema.forEach(prop => {
    if (prop.type === 'created_time' || (prop.type as any) === 'created_at') {
      values[prop.id] = now;
    } else if (prop.type === 'checkbox') {
      values[prop.id] = false;
    } else {
      values[prop.id] = '';
    }
  });

  if (overrides.values && typeof overrides.values === 'object') {
    Object.assign(values, overrides.values);
  }
  for (const [k, v] of Object.entries(overrides)) {
    if (!ROW_META_KEYS.has(k) && v !== undefined) {
      values[k] = v;
    }
  }

  return {
    id: (overrides.id && String(overrides.id).trim() !== '' && overrides.id !== 'undefined') ? overrides.id : createId(),
    blockId: overrides.blockId || '',
    values,
    createdAt: overrides.createdAt || now,
    updatedAt: overrides.updatedAt || now,
  };
}

/**
 * Binary comparison for lexical sort order keys.
 * Immune to localeCompare case-folding and collation inconsistencies.
 */
export function compareSortOrder(a?: string | null, b?: string | null): number {
  const strA = a ?? '';
  const strB = b ?? '';
  return strA < strB ? -1 : strA > strB ? 1 : 0;
}

/**
 * Generates a lexical sort string strictly within lowercase ASCII [a-z] range.
 * Implementation based on fractional indexing to allow infinite insertions without collation drift.
 */
export function generateLexicalOrder(prev: string | null = null, next: string | null = null): string {
  if (!prev) prev = '';
  if (!next) {
    if (prev === '') return 'm';
    const last = prev[prev.length - 1];
    if (last >= 'a' && last < 'z') return prev.slice(0, -1) + String.fromCharCode(last.charCodeAt(0) + 1);
    return prev + 'm';
  }
  if (prev >= next) {
    return prev + 'm';
  }

  let prefix = '';
  let i = 0;
  while (i <= 100) {
    const charA = prev[i] || '`'; // ASCII 96, immediate predecessor of 'a' (97)
    const charB = next[i] || '{'; // ASCII 123, immediate successor of 'z' (122)

    if (charA === charB) {
      prefix += charA === '`' ? 'a' : charA;
      i++;
      continue;
    }

    const codeA = charA.charCodeAt(0);
    const codeB = charB.charCodeAt(0);

    if (codeB - codeA > 1) {
      return prefix + String.fromCharCode(Math.floor((codeA + codeB) / 2));
    }

    // codeB - codeA === 1: must stay strictly below next[i] by keeping the lower char
    prefix += charA === '`' ? '`' : charA;
    i++;
  }
  return prev + 'm';
}

/**
 * Merges two HTML strings by joining the inner contents of their root elements.
 * Preserves structural formatting tags (bold, italic, links).
 */
export function mergeHTML(html1: string | null | undefined, html2: string | null | undefined): string {
  if (!html1) return html2 || '<p></p>';
  if (!html2) return html1 || '<p></p>';

  if (typeof DOMParser === 'undefined') {
    const unwrap = (s: string) => s.trim().replace(/^<p(?:\s[^>]*)?>([\s\S]*)<\/p>$/i, '$1');
    return `${unwrap(html1)}${unwrap(html2)}`;
  }

  const parser = new DOMParser();
  const doc1 = parser.parseFromString(html1, 'text/html');
  const doc2 = parser.parseFromString(html2, 'text/html');

  const body1 = doc1.body;
  const body2 = doc2.body;

  const destContainer = body1.lastElementChild || body1;
  const sourceContainer = body2.firstElementChild || body2;

  if (sourceContainer && destContainer) {
    while (sourceContainer.firstChild) {
      destContainer.appendChild(sourceContainer.firstChild);
    }
    sourceContainer.remove();
  }

  while (body2.firstChild) {
    body1.appendChild(body2.firstChild);
  }

  return body1.innerHTML;
}
