import { describe, it, expect, beforeEach } from 'vitest';
import { commandBus } from '../core/commandBus';
import '../core/commandHandlers';
import { EditorEngine } from '../core/editor/Engine';
import { useBlockStore } from '../stores/blockStore';
import { usePageStore } from '../stores/pageStore';
import { db } from '../db/database';
import { evaluateFormula } from '../core/formulaEngine';
import { applyFilters, applySorts, resolvePropertyValue } from '../core/queryEngine';
import { extractClozesFromText, extractQAFromText } from '../utils/activeRecallParser';
import { sanitizeUrl } from '../utils/sanitizer';
import { parseMarkdownToBlocks } from '../features/notion-import/parser/markdownParser';
import { parseCsvFile } from '../features/notion-import/parser/csvParser';
import { applyFidelityLayer } from '../utils/notionFidelityLayer';

describe('Audit Regression Fixes', () => {
  beforeEach(async () => {
    commandBus.clearHistory();
    await db.pages.clear();
    await db.blocks.clear();
    useBlockStore.setState({ blockMap: {}, blockOrder: [], focusBlockId: null });
    usePageStore.setState({ pages: [], archivedPages: [], currentPageId: null });
  });

  it('commandBus normalizes lowercase op types and merges partial properties on block/update', async () => {
    const page = await usePageStore.getState().addPage('Cmd Bus Page');
    usePageStore.getState().setCurrentPage(page.id);
    await useBlockStore.getState().loadBlocks(page.id);

    const created = await commandBus.dispatch({
      type: 'block/create',
      payload: {
        id: 'block-merge-props',
        pageId: page.id,
        type: 'todo',
        content: 'Hello',
        properties: { checked: true, color: 'blue' }
      }
    });
    expect(created.id).toBe('block-merge-props');

    await commandBus.dispatch({
      type: 'block/update',
      payload: {
        blockId: 'block-merge-props',
        updates: { properties: { color: 'green' } }
      }
    });

    const updated = useBlockStore.getState().blockMap['block-merge-props'];
    expect(updated?.properties?.checked).toBe(true);
    expect(updated?.properties?.color).toBe('green');
  });

  it('EditorEngine split places contentAfter on block.content and merge combines blocks & reparents children', async () => {
    const page = await usePageStore.getState().addPage('Split Merge Page');
    usePageStore.getState().setCurrentPage(page.id);
    await useBlockStore.getState().loadBlocks(page.id);
    const engine = new EditorEngine(page.id);

    const first = await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'b-first', pageId: page.id, type: 'text', content: 'First', sortOrder: 'b' }
    });
    const second = await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'b-second', pageId: page.id, type: 'text', content: 'AlphaBeta', sortOrder: 'd', afterId: first.id }
    });

    const child = await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'b-child', pageId: page.id, parentId: second.id, type: 'text', content: 'Nested Child', sortOrder: 'a' }
    });

    // Split second block
    await engine.split(second.id, 'Alpha', 'Beta');
    const stateAfterSplit = useBlockStore.getState();
    const origSecond = stateAfterSplit.blockMap[second.id];
    expect(origSecond?.content).toBe('Alpha');

    const splitSiblings = stateAfterSplit.blockOrder
      .map(id => stateAfterSplit.blockMap[id])
      .filter(b => b && b.parentId === null && b.id !== second.id && b.content === 'Beta');
    expect(splitSiblings).toHaveLength(1);
    expect(splitSiblings[0].properties?.content).toBeUndefined();

    // Merge second block backward into First while reparenting its direct child
    await engine.merge(second.id, first.id);
    const stateAfterMerge = useBlockStore.getState();
    expect(stateAfterMerge.blockMap[second.id]).toBeUndefined();
    expect(stateAfterMerge.blockMap[first.id]?.content).toContain('Alpha');
    expect(stateAfterMerge.blockMap[child.id]?.parentId).toBe(first.id);
  });

  it('EditorEngine nest targets nearest preceding sibling with matching parentId', async () => {
    const page = await usePageStore.getState().addPage('Nest Sibling Page');
    usePageStore.getState().setCurrentPage(page.id);
    await useBlockStore.getState().loadBlocks(page.id);
    const engine = new EditorEngine(page.id);

    const a = await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'nest-a', pageId: page.id, type: 'bullet', content: 'A', sortOrder: 'b' }
    });
    await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'nest-a-child', pageId: page.id, parentId: a.id, type: 'bullet', content: 'A-child', sortOrder: 'a' }
    });
    const b = await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'nest-b', pageId: page.id, type: 'bullet', content: 'B', sortOrder: 'd' }
    });

    await engine.nest(b.id);
    const nestedB = useBlockStore.getState().blockMap[b.id];
    expect(nestedB?.parentId).toBe(a.id);
  });

  it('formulaEngine safely handles trailing backslashes, unexpected trailing tokens, and short-circuiting', () => {
    const schema = [{ id: 'p1', name: 'Flag', type: 'checkbox' }];
    const row = { id: 'r1', values: { p1: false } };

    // Trailing backslash should not crash
    const escapedRes = evaluateFormula('"abc\\', row, schema, row.values, resolvePropertyValue);
    expect(escapedRes).toBe('abc');

    // Trailing unexpected token should return an error, not silently evaluate prefix
    const trailingTokenRes = evaluateFormula('1 2', row, schema, row.values, resolvePropertyValue);
    expect(String(trailingTokenRes)).toMatch(/^#ERROR:/);

    // if() / and() / or() short-circuit division-by-zero / error-throwing false branches
    expect(evaluateFormula('if(false, 1 / 0, 42)', row, schema, row.values, resolvePropertyValue)).toBe(42);
    expect(evaluateFormula('and(false, 1 / 0)', row, schema, row.values, resolvePropertyValue)).toBe(false);
    expect(evaluateFormula('or(true, 1 / 0)', row, schema, row.values, resolvePropertyValue)).toBe(true);
  });

  it('queryEngine numeric filters ignore empty cells and sorts place empty cells last', () => {
    const schema = [{ id: 'score', name: 'Score', type: 'number' }];
    const rows = [
      { id: 'r1', values: { score: '' } },
      { id: 'r2', values: { score: 10 } },
      { id: 'r3', values: { score: -5 } },
      { id: 'r4', values: { score: null } },
    ];

    const ltZero = applyFilters(rows, [{ propertyId: 'score', operator: 'less_than', value: '0' }], schema);
    expect(ltZero.map(r => r.id)).toEqual(['r3']);

    const sortedAsc = applySorts(rows, [{ propertyId: 'score', direction: 'asc' }], schema);
    expect(sortedAsc.map(r => r.id)).toEqual(['r3', 'r2', 'r1', 'r4']);
  });

  it('activeRecallParser handles colons inside cloze answers, masks multiple clozes, and parses multi-line Q&A', () => {
    const clozes = extractClozesFromText('Time {{c1::10:30::morning}} in {{c2::UTC+05:30}}.');
    expect(clozes).toHaveLength(2);
    expect(clozes[0].answer).toBe('10:30');
    expect(clozes[0].hint).toBe('morning');
    expect(clozes[0].masked).toBe('Time [ ... (morning) ] in UTC+05:30.');
    expect(clozes[1].answer).toBe('UTC+05:30');
    expect(clozes[1].masked).toBe('Time 10:30 in [ ... ].');

    const qas = extractQAFromText('>> What is E2EE? :: End-to-end encryption :: extra note\n>> Second? :: Yes');
    expect(qas).toHaveLength(2);
    expect(qas[0].question).toBe('What is E2EE?');
    expect(qas[0].answer).toBe('End-to-end encryption :: extra note');
    expect(qas[1].question).toBe('Second?');
    expect(qas[1].answer).toBe('Yes');
  });

  it('sanitizeUrl blocks dangerous schemes while keeping safe web and relative URLs', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBe('#');
    expect(sanitizeUrl('vbscript:msgbox(1)')).toBe('#');
    expect(sanitizeUrl('data:text/html,<script>alert(1)</script>')).toBe('#');
    expect(sanitizeUrl('https://maniacc.vercel.app/app')).toBe('https://maniacc.vercel.app/app');
    expect(sanitizeUrl('mailto:team@example.com')).toBe('mailto:team@example.com');
  });

  it('notion-import fixes numeric blockquotes, multiEntry word arrays, status option IDs, and nested numbered indices', () => {
    const blocks = parseMarkdownToBlocks('> 2026 roadmap\n\n> 💡 Launch timeline', 'page-1');
    expect(blocks[0].type).toBe('quote');
    expect(blocks[0].content).toBe('2026 roadmap');
    expect(Array.isArray(blocks[0].words)).toBe(true);
    expect(blocks[1].type).toBe('callout');
    expect(blocks[1].content).toBe('Launch timeline');

    const numberedWithNestedBullet: any[] = [
      { id: 'n1', type: 'numbered', parentId: null, properties: {}, content: 'Step 1' },
      { id: 'b1', type: 'bullet', parentId: 'n1', properties: {}, content: 'Detail' },
      { id: 'n2', type: 'numbered', parentId: null, properties: {}, content: 'Step 2' },
    ];
    applyFidelityLayer(numberedWithNestedBullet);
    expect(numberedWithNestedBullet[0].properties.listIndex).toBe(1);
    expect(numberedWithNestedBullet[2].properties.listIndex).toBe(2);

    const parsedCsv = parseCsvFile('Name,Status\nTask A,In Progress\nTask B,Done');
    const statusProp = parsedCsv.schema.find((p: any) => p.name === 'Status');
    expect(statusProp?.type).toBe('status');
    const optIds = statusProp.config.options.map((o: any) => o.id);
    expect(optIds).toContain(parsedCsv.rows[0][statusProp.id]);
    expect(optIds).toContain(parsedCsv.rows[1][statusProp.id]);
  });
});
