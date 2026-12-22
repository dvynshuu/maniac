import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { sha256, generatePageId, generateDatabaseId } from '../features/notion-import/normalization/idGenerator';
import { resolveAssetReferences } from '../features/notion-import/reconstruction/assetResolver';
import { matchDatabases } from '../features/notion-import/matching/databaseMatcher';
import { inferColumnType, coerceValue } from '../features/notion-import/parser/csvParser';
import { parseMarkdownToBlocks } from '../features/notion-import/parser/markdownParser';
import { applyFilters, applySorts, applyGroupBy, resolvePropertyValue } from '../core/queryEngine';
import { evaluateFormula } from '../core/formulaEngine';
import { createDiagnostics } from '../features/notion-import/diagnostics/diagnostics';

describe('Phase 3 Notion Importer & Parity Fixes', () => {
  it('sha256 matches Node crypto for ASCII and multi-byte UTF-8 strings', () => {
    for (const input of ['hello', '日本語ノート', 'Launch 🚀 Plan — 2026', 'café naïve']) {
      const expected = crypto.createHash('sha256').update(input, 'utf8').digest('hex');
      expect(sha256(input)).toBe(expected);
    }
  });

  it('generatePageId and generateDatabaseId do not collide for non-ASCII names', () => {
    expect(generatePageId('日本語.md')).not.toBe(generatePageId('中文.md'));
    expect(generateDatabaseId('タスクDB')).not.toBe(generateDatabaseId('目標DB'));
  });

  it('assetResolver resolves ../ relative asset paths cleanly', () => {
    const diag = createDiagnostics();
    const asset = { id: 'ni-a-1', hash: 'h1234', zipPath: 'assets/pic.png', filename: 'pic.png', mimeType: 'image/png' };
    const assetMap = new Map([['assets/pic.png', asset]]);
    const pages: any[] = [{ id: 'p1', title: 'Nested', sourcePath: 'docs/sub/page.md' }];
    const blocks: any[] = [{ id: 'b1', pageId: 'p1', type: 'image', _imageSrc: '../../assets/pic.png', properties: {} }];

    const count = resolveAssetReferences(blocks, pages, assetMap, diag);
    expect(count).toBe(1);
    expect(blocks[0].properties.src).toBe('blob://h1234');
  });

  it('matchDatabases collects childRowEntries for full-page (non-inline) databases', () => {
    const diag = createDiagnostics();
    const indexEntries: any[] = [
      { id: 'db-uuid', type: 'database', title: 'Projects', isInline: false, parentId: null, childIds: ['row-1', 'row-2'] },
      { id: 'row-1', type: 'page', title: 'Alpha', parentId: 'db-uuid', childIds: [] },
      { id: 'row-2', type: 'page', title: 'Beta', parentId: 'db-uuid', childIds: [] },
    ];
    const matched = matchDatabases(indexEntries, [], diag);
    expect(matched).toHaveLength(1);
    expect(matched[0].childRowEntries.map(r => r.id)).toEqual(['row-1', 'row-2']);
  });

  it('csvParser does not misclassify Update/Runtime/Candidate as dates and emits ISO YYYY-MM-DD', () => {
    expect(inferColumnType(['Added login', 'Fixed bug'], 'Update')).toBe('text');
    expect(inferColumnType(['42 min', '18 min'], 'Runtime')).toBe('text');
    expect(inferColumnType(['Alice', 'Bob'], 'Candidate')).toBe('text');
    expect(inferColumnType(['2026-03-01', '2026-03-15'], 'Due Date')).toBe('date');
    expect(coerceValue('2026-03-15', 'date')).toBe('2026-03-15');
  });

  it('markdownParser preserves HTML entities inside fenced code blocks', () => {
    const blocks = parseMarkdownToBlocks('```html\n<div>&lt;span&gt; &amp; ok</div>\n```', 'p1');
    const codeBlock = blocks.find(b => b.type === 'code');
    expect(codeBlock).toBeDefined();
    expect(codeBlock!.content).toContain('&lt;span&gt;');
    expect(codeBlock!.content).toContain('&amp;');
  });

  it('queryEngine handles { start, end } date ranges and option ID grouping', () => {
    const schema = [
      { id: 'when', name: 'When', type: 'date' },
      {
        id: 'status',
        name: 'Status',
        type: 'status',
        config: { options: [{ id: 'opt_todo', label: 'To Do' }, { id: 'opt_done', label: 'Done' }] }
      },
    ];
    const rows = [
      { id: 'r1', values: { when: { start: '2026-05-01', end: '2026-05-05' }, status: 'opt_done' } },
      { id: 'r2', values: { when: { start: '2026-01-10', end: '2026-01-12' }, status: 'opt_todo' } },
    ];

    const filtered = applyFilters(rows, [{ propertyId: 'when', operator: 'date_before', value: '2026-03-01' }], schema);
    expect(filtered.map(r => r.id)).toEqual(['r2']);

    const sorted = applySorts(rows, [{ propertyId: 'when', direction: 'asc' }], schema);
    expect(sorted.map(r => r.id)).toEqual(['r2', 'r1']);

    const grouped = applyGroupBy(rows, 'status', schema);
    expect(grouped.get('opt_todo')).toHaveLength(1);
    expect(grouped.get('opt_done')).toHaveLength(1);
  });

  it('formulaEngine safely handles unnamed properties and division by zero', () => {
    const schema = [{ id: 'p_empty', name: undefined, type: 'text' }, { id: 'p_num', name: 'Amount', type: 'number' }];
    const row = { id: 'r1', values: { p_empty: '', p_num: 10 } };
    expect(evaluateFormula('prop("Amount")', row, schema, row.values, resolvePropertyValue)).toBe(10);
    expect(evaluateFormula('if(1 / 0 > 5, "yes", "no")', row, schema, row.values, resolvePropertyValue)).toBe('no');
  });
});
