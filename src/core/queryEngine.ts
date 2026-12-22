/**
 * ─── Query Engine ───────────────────────────────────────────────
 * Shared filter/sort/group logic for all database views.
 * Extracted from DatabaseBlock.jsx for reuse across
 * Table, Board, Calendar, Timeline, and Gallery views.
 */

import { useShallow } from 'zustand/react/shallow';
import { useBlockStore } from '../stores/blockStore';
import { useDatabaseStore } from '../stores/databaseStore';
import { useBacklinkStore } from '../stores/backlinkStore';
import { evaluateFormula } from './formulaEngine';

const EMPTY_ARRAY = [];

/**
 * Resolves a property value, including dynamic aggregation for Rollups.
 */
export function resolvePropertyValue(row, prop, schema, visited = new Set()) {
  if (!prop) return undefined;
  
  if (prop.type === 'rollup') {
    if (visited.has(prop.id)) {
      return '#CYCLE!';
    }
    visited.add(prop.id);

    try {
      const { relationPropertyId, targetPropertyId, calculate } = prop.config || {};
      if (!relationPropertyId || !targetPropertyId) return '';

      const relationVal = row.values[relationPropertyId];
      const relatedRowIds = Array.isArray(relationVal) ? relationVal : [];
      if (relatedRowIds.length === 0) return '';

      const relationProperty = schema.find(p => p.id === relationPropertyId);
      const relatedDatabaseId = relationProperty?.config?.relatedDatabaseId;
      if (!relatedDatabaseId) return '';

      const relatedDb = useDatabaseStore.getState().databases[relatedDatabaseId];
      const relatedRows = relatedDb?.rows || [];
      if (relatedRows.length === 0) return '';

      const values = relatedRowIds.map(id => {
        const r = relatedRows.find(item => item.id === id);
        // Pass the visited set to target property resolution to prevent loops
        return r ? resolvePropertyValue(r, relatedDb.schema.find(p => p.id === targetPropertyId), relatedDb.schema, visited) : null;
      }).filter(v => v !== undefined && v !== null && v !== '');

      switch (calculate) {
        case 'count_all':
          return relatedRowIds.length;
        case 'count_unique':
          return new Set(values).size;
        case 'count_empty':
          return relatedRowIds.length - values.length;
        case 'count_not_empty':
          return values.length;
        case 'percent_empty':
          return relatedRowIds.length > 0 ? Math.round(((relatedRowIds.length - values.length) / relatedRowIds.length) * 100) : 0;
        case 'percent_not_empty':
          return relatedRowIds.length > 0 ? Math.round((values.length / relatedRowIds.length) * 100) : 0;
        case 'sum': {
          const nums = values.map(Number).filter(n => !isNaN(n));
          return nums.reduce((sum, n) => sum + n, 0);
        }
        case 'average': {
          const nums = values.map(Number).filter(n => !isNaN(n));
          return nums.length > 0 ? (nums.reduce((sum, n) => sum + n, 0) / nums.length) : 0;
        }
        case 'median': {
          const nums = values.map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
          if (nums.length === 0) return 0;
          const mid = Math.floor(nums.length / 2);
          return nums.length % 2 !== 0 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
        }
        case 'min': {
          const nums = values.map(Number).filter(n => !isNaN(n));
          return nums.length > 0 ? Math.min(...nums) : 0;
        }
        case 'max': {
          const nums = values.map(Number).filter(n => !isNaN(n));
          return nums.length > 0 ? Math.max(...nums) : 0;
        }
        case 'range': {
          const nums = values.map(Number).filter(n => !isNaN(n));
          return nums.length > 0 ? Math.max(...nums) - Math.min(...nums) : 0;
        }
        case 'show_original':
        default:
          return values.join(', ');
      }
    } finally {
      visited.delete(prop.id);
    }
  }

  if (prop.type === 'formula') {
    const formulaStr = prop.config?.formula;
    if (visited.has(prop.id)) {
      return '#CYCLE!';
    }
    visited.add(prop.id);
    const result = evaluateFormula(formulaStr, row, schema, row.values, resolvePropertyValue, visited);
    visited.delete(prop.id);
    return result;
  }

  return row.values[prop.id];
}

/**
 * Apply filters to rows.
 * @param {Array} rows - Database rows
 * @param {Array} filters - [{ propertyId, operator, value }]
 * @param {Array} schema - Property definitions
 * @returns {Array} Filtered rows
 */
export function applyFilters(rows, filters, schema) {
  if (!filters || filters.length === 0) return rows;

  let result = [...rows];
  for (const f of filters) {
    if (!f.propertyId) continue;

    const prop = schema.find(p => p.id === f.propertyId);

    result = result.filter(row => {
      const rawVal = resolvePropertyValue(row, prop, schema);
      const val = String(rawVal ?? '').toLowerCase();

      switch (f.operator) {
        case 'contains':
          return val.includes((f.value || '').toLowerCase());
        case 'not_contains':
          return !val.includes((f.value || '').toLowerCase());
        case 'equals':
          return val === (f.value || '').toLowerCase();
        case 'not_equals':
          return val !== (f.value || '').toLowerCase();
        case 'not_empty':
          return val.length > 0;
        case 'empty':
          return val.length === 0;
        case 'greater_than': {
          const isNumericProp = prop?.type === 'number' || prop?.type === 'rollup' || prop?.type === 'formula';
          if (!isNumericProp || rawVal === '' || rawVal === null || rawVal === undefined) return false;
          const numVal = Number(rawVal);
          const filterNum = Number(f.value);
          return !isNaN(numVal) && !isNaN(filterNum) && numVal > filterNum;
        }
        case 'less_than': {
          const isNumericProp = prop?.type === 'number' || prop?.type === 'rollup' || prop?.type === 'formula';
          if (!isNumericProp || rawVal === '' || rawVal === null || rawVal === undefined) return false;
          const numVal = Number(rawVal);
          const filterNum = Number(f.value);
          return !isNaN(numVal) && !isNaN(filterNum) && numVal < filterNum;
        }
        case 'date_before': {
          if (prop?.type !== 'date' || !rawVal) return false;
          const dVal = typeof rawVal === 'object' ? rawVal.start : rawVal;
          return dVal ? new Date(dVal) < new Date(f.value) : false;
        }
        case 'date_after': {
          if (prop?.type !== 'date' || !rawVal) return false;
          const dVal = typeof rawVal === 'object' ? rawVal.start : rawVal;
          return dVal ? new Date(dVal) > new Date(f.value) : false;
        }
        case 'is_checked':
          return rawVal === true;
        case 'is_unchecked':
          return rawVal !== true;
        default:
          return true;
      }
    });
  }

  return result;
}

/**
 * Apply sorts to rows.
 * @param {Array} rows - Database rows
 * @param {Array} sorts - [{ propertyId, direction: 'asc'|'desc' }]
 * @param {Array} schema - Property definitions
 * @returns {Array} Sorted rows
 */
export function applySorts(rows, sorts, schema) {
  if (!sorts || sorts.length === 0) return rows;

  const sorted = [...rows];
  sorted.sort((a, b) => {
    for (const s of sorts) {
      if (!s.propertyId) continue;
      const prop = schema.find(p => p.id === s.propertyId);
      const aVal = resolvePropertyValue(a, prop, schema);
      const bVal = resolvePropertyValue(b, prop, schema);

      let cmp = 0;
      const isNumericType = prop?.type === 'number' || prop?.type === 'rollup' || prop?.type === 'formula';
      const aNum = (aVal !== '' && aVal !== null && aVal !== undefined) ? Number(aVal) : NaN;
      const bNum = (bVal !== '' && bVal !== null && bVal !== undefined) ? Number(bVal) : NaN;
      if (isNumericType && (!isNaN(aNum) || !isNaN(bNum))) {
        if (isNaN(aNum) && isNaN(bNum)) cmp = 0;
        else if (isNaN(aNum)) cmp = 1;
        else if (isNaN(bNum)) cmp = -1;
        else cmp = aNum - bNum;
      } else if (prop?.type === 'date') {
        const aDate = aVal && typeof aVal === 'object' ? aVal.start : aVal;
        const bDate = bVal && typeof bVal === 'object' ? bVal.start : bVal;
        const aMs = aDate ? new Date(aDate).getTime() : NaN;
        const bMs = bDate ? new Date(bDate).getTime() : NaN;
        if (isNaN(aMs) && isNaN(bMs)) cmp = 0;
        else if (isNaN(aMs)) cmp = 1;
        else if (isNaN(bMs)) cmp = -1;
        else cmp = aMs - bMs;
      } else if (prop?.type === 'checkbox') {
        cmp = (aVal === true ? 1 : 0) - (bVal === true ? 1 : 0);
      } else {
        cmp = String(aVal ?? '').localeCompare(String(bVal ?? ''), undefined, { numeric: true });
      }

      if (cmp !== 0) return s.direction === 'desc' ? -cmp : cmp;
    }
    return 0;
  });

  return sorted;
}

/**
 * Group rows by a property value.
 * @param {Array} rows - Database rows
 * @param {string} propertyId - Property to group by
 * @param {Array} schema - Property definitions
 * @returns {Map<string, Array>} Grouped rows
 */
export function applyGroupBy(rows, propertyId, schema) {
  if (!propertyId) return new Map([['All', rows]]);

  const prop = schema.find(p => p.id === propertyId);
  const groups = new Map();

  // For select/status properties, pre-populate with configured options using canonical IDs
  if ((prop?.type === 'select' || prop?.type === 'status') && prop?.config?.options) {
    for (const opt of prop.config.options) {
      groups.set(opt.id || opt.value || opt.name || opt.label || opt, []);
    }
    groups.set('No Value', []);
  }

  for (const row of rows) {
    const val = row.values[propertyId];
    const key = val !== undefined && val !== null && val !== '' ? String(val) : 'No Value';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  return groups;
}

// ─── Reactive Query Engine (Computed Selectors Layer) ────────────────

/**
 * Creates a memoized selector with dependency graphing.
 * Prevents expensive O(N) operations from running on every store update.
 */
function createSelector(cacheKey, inputSelectors, computeFn) {
  let lastDeps = null;
  let lastResult = null;
  
  return (state) => {
    const deps = inputSelectors.map(sel => sel(state));
    
    let depsChanged = false;
    if (!lastDeps || lastDeps.length !== deps.length) {
      depsChanged = true;
    } else {
      for (let i = 0; i < deps.length; i++) {
        if (lastDeps[i] !== deps[i]) {
          depsChanged = true;
          break;
        }
      }
    }
    
    if (depsChanged) {
      lastResult = computeFn(...deps);
      lastDeps = deps;
    }
    
    return lastResult;
  };
}

// ─── LRU Cache Implementation to prevent selector memory leaks ───
// ─── LRU Cache Implementation to prevent selector memory leaks ───
class LRUCache<K = any, V = any> {
  maxSize: number;
  cache: Map<K, V>;

  constructor(maxSize = 50) {
    this.maxSize = maxSize;
    this.cache = new Map();
  }

  has(key: K): boolean {
    return this.cache.has(key);
  }

  get(key: K): V | undefined {
    if (!this.cache.has(key)) return undefined;
    const value = this.cache.get(key)!;
    // Refresh key order for LRU
    this.cache.delete(key);
    this.cache.set(key, value);
    return value;
  }

  set(key: K, value: V): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      // Evict oldest item
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, value);
  }

  clear(): void {
    this.cache.clear();
  }
}

// Global LRU caches to persist selector instances across hook calls without leaking memory
const selectorCaches = {
  visibleBlocks: new LRUCache(30),
  filteredRows: new LRUCache(50),
  backlinks: new LRUCache(50),
};


/**
 * 1. useVisibleBlocks
 * Memoized selector for blocks belonging to a page.
 * Avoids O(N) traversal unless blockOrder or blockMap changes.
 */
export function useVisibleBlocks(pageId: string) {
  if (!selectorCaches.visibleBlocks.has(pageId)) {
    const selector = createSelector(
      `visibleBlocks_${pageId}`,
      [
        (state: any) => state.blockOrder,
        (state: any) => state.blockMap
      ],
      (blockOrder: any, blockMap: any) => {
        return blockOrder.map((id: string) => blockMap[id]).filter((b: any) => b && b.pageId === pageId);
      }
    );
    selectorCaches.visibleBlocks.set(pageId, selector);
  }
  
  const selector = selectorCaches.visibleBlocks.get(pageId);
  return useBlockStore(useShallow(selector));
}

/**
 * 2. useFilteredDatabaseRows
 * Recomputes filters and sorts only when rows, schema, or queries change.
 * Huge unlock for database views.
 */
export function useFilteredDatabaseRows(blockId: string, filters = [], sorts = []) {
  // To avoid useDatabaseStore re-evaluating getDatabaseData constantly,
  // we select just the primitive references we need.
  const cacheKey = `${blockId}_${JSON.stringify(filters)}_${JSON.stringify(sorts)}`;
  
  if (!selectorCaches.filteredRows.has(cacheKey)) {
    const selector = createSelector(
      `filteredRows_${cacheKey}`,
      [
        (state: any) => state.getDatabaseData(blockId).rows,
        (state: any) => state.getDatabaseData(blockId).schema,
        (state: any) => {
          const schema = state.getDatabaseData(blockId).schema;
          return Array.isArray(schema) && schema.some((p: any) => p.type === 'rollup')
            ? state.databases
            : null;
        }
      ],
      (rows: any, schema: any) => {
        if (!rows || !schema) return EMPTY_ARRAY;
        let result = applyFilters(rows, filters, schema);
        result = applySorts(result, sorts, schema);
        return result;
      }
    );
    selectorCaches.filteredRows.set(cacheKey, selector);
  }
  
  const selector = selectorCaches.filteredRows.get(cacheKey);
  const rows = useDatabaseStore(useShallow(selector));
  
  return rows;
}

/**
 * 3. useBacklinks
 * Reactive graph lookup without recalculating the graph.
 */
export function useBacklinks(blockId: string) {
  if (!selectorCaches.backlinks.has(blockId)) {
    const selector = createSelector(
      `backlinks_${blockId}`,
      [
        (state: any) => state.backwardLinks[blockId],
        (state: any) => state.backlinkDetails[blockId]
      ],
      (links: any, details: any) => ({
        links: links || [],
        details: details || []
      })
    );
    selectorCaches.backlinks.set(blockId, selector);
  }
  
  const selector = selectorCaches.backlinks.get(blockId);
  return useBacklinkStore(useShallow(selector));
}

const EMPTY_DETAILS: any[] = [];

/**
 * 4. useMentionReferences
 * Derived cache for blocks mentioning the current block.
 */
export function useMentionReferences(blockId: string) {
  // Uses backlinkStore's forwardLinks to find where this block is mentioned.
  return useBacklinkStore(useShallow(state => {
    const details = state.backlinkDetails[blockId];
    return details || EMPTY_DETAILS;
  }));
}

