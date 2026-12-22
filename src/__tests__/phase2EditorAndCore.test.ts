import { describe, it, expect, beforeEach } from 'vitest';
import { commandBus } from '../core/commandBus';
import '../core/commandHandlers';
import { EditorEngine } from '../core/editor/Engine';
import { Normalizer } from '../core/editor/Normalizer';
import { useBlockStore } from '../stores/blockStore';
import { usePageStore } from '../stores/pageStore';
import { db } from '../db/database';
import { debounce } from '../utils/helpers';

describe('Phase 2 Core Editing & CommandBus Reliability', () => {
  beforeEach(async () => {
    commandBus.clearHistory();
    await db.pages.clear();
    await db.blocks.clear();
    useBlockStore.setState({ blockMap: {}, blockOrder: [], focusBlockId: null });
    usePageStore.setState({ pages: [], archivedPages: [], currentPageId: null });
  });

  it('crdt/update never pollutes undo stack or wipes redo stack', async () => {
    const page = await usePageStore.getState().addPage('Undo Test');
    usePageStore.getState().setCurrentPage(page.id);
    await useBlockStore.getState().loadBlocks(page.id);

    await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'b-undo', pageId: page.id, type: 'text', content: 'Keep me' }
    });
    const undoCountBefore = commandBus.getUndoStack().length;
    expect(undoCountBefore).toBe(2); // page/create + block/create

    await commandBus.undo();
    expect(commandBus.canRedo()).toBe(true);
    const undoCountAfter = commandBus.getUndoStack().length;

    // 100 CRDT keystroke deltas must NOT wipe redo stack or pollute undo stack
    for (let i = 0; i < 100; i++) {
      await commandBus.dispatch({
        type: 'crdt/update',
        payload: { pageId: page.id, update: new Uint8Array([1, 2, i]) }
      });
    }
    expect(commandBus.getUndoStack()).toHaveLength(undoCountAfter);
    expect(commandBus.canRedo()).toBe(true);
  });

  it('block/update undo removes newly added property keys via replaceProperties', async () => {
    const page = await usePageStore.getState().addPage('Prop Undo Page');
    usePageStore.getState().setCurrentPage(page.id);
    await useBlockStore.getState().loadBlocks(page.id);

    await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'b-prop', pageId: page.id, type: 'text', content: 'Hello', properties: { color: 'blue' } }
    });

    await commandBus.dispatch({
      type: 'block/update',
      payload: { blockId: 'b-prop', updates: { properties: { color: 'red', extraTag: 'temp' } } }
    });
    expect(useBlockStore.getState().blockMap['b-prop'].properties.extraTag).toBe('temp');

    await commandBus.undo();
    const reverted = useBlockStore.getState().blockMap['b-prop'];
    expect(reverted.properties.color).toBe('blue');
    expect(reverted.properties.extraTag).toBeUndefined();
  });

  it('block/create does not inject foreign page blocks into active blockStore', async () => {
    const pageA = await usePageStore.getState().addPage('Page A');
    const pageB = await usePageStore.getState().addPage('Page B');
    usePageStore.getState().setCurrentPage(pageA.id);
    await useBlockStore.getState().loadBlocks(pageA.id);

    await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'b-page-a', pageId: pageA.id, type: 'text', content: 'On A' }
    });
    await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'b-page-b', pageId: pageB.id, type: 'text', content: 'On B' }
    });

    expect(useBlockStore.getState().blockMap['b-page-a']).toBeDefined();
    expect(useBlockStore.getState().blockMap['b-page-b']).toBeUndefined();
  });

  it('block/reorder scopes strictly to matching parentId siblings', async () => {
    const page = await usePageStore.getState().addPage('Reorder Page');
    usePageStore.getState().setCurrentPage(page.id);
    await useBlockStore.getState().loadBlocks(page.id);

    await commandBus.dispatch({ type: 'block/create', payload: { id: 'root-1', pageId: page.id, type: 'toggle', content: 'R1' } });
    await commandBus.dispatch({ type: 'block/create', payload: { id: 'child-1', pageId: page.id, parentId: 'root-1', type: 'text', content: 'C1' } });
    await commandBus.dispatch({ type: 'block/create', payload: { id: 'child-2', pageId: page.id, parentId: 'root-1', type: 'text', content: 'C2' } });
    await commandBus.dispatch({ type: 'block/create', payload: { id: 'root-2', pageId: page.id, type: 'text', content: 'R2' } });

    // child-1 is already the FIRST child of root-1, so reordering up must be a no-op
    const res = await commandBus.dispatch({ type: 'block/reorder', payload: { blockId: 'child-1', direction: 'up' } });
    expect(res).toBeNull();
  });

  it('page/move prevents cyclic moves and page/archive cascades descendants', async () => {
    const parent = await commandBus.dispatch({ type: 'page/create', payload: { title: 'Parent', parentId: null } });
    const child = await commandBus.dispatch({ type: 'page/create', payload: { title: 'Child', parentId: parent.id } });
    const grandchild = await commandBus.dispatch({ type: 'page/create', payload: { title: 'Grandchild', parentId: child.id } });

    const cyclic = await commandBus.dispatch({
      type: 'page/move',
      payload: { pageId: parent.id, newParentId: grandchild.id }
    });
    expect(cyclic).toBeNull();
    expect(usePageStore.getState().pages.find(p => p.id === parent.id)?.parentId).toBeNull();

    await commandBus.dispatch({ type: 'page/archive', payload: { pageId: parent.id } });
    expect(usePageStore.getState().pages).toHaveLength(0);
    expect(usePageStore.getState().archivedPages.map(p => p.id).sort()).toEqual(
      [parent.id, child.id, grandchild.id].sort()
    );
  });

  it('Normalizer.canHaveChildren blocks leaf/media/database/widget blocks', () => {
    for (const leafType of ['divider', 'image', 'audio', 'video', 'pdf', 'file', 'math', 'diagram', 'code', 'table', 'database', 'linked_database', 'flashcard', 'button']) {
      expect(Normalizer.canHaveChildren(leafType)).toBe(false);
    }
    expect(Normalizer.canHaveChildren('toggle')).toBe(true);
    expect(Normalizer.canHaveChildren('column')).toBe(true);
    expect(Normalizer.canHaveChildren('synced_block')).toBe(true);
  });

  it('Transaction.createColumns sets columnRatios matching count and duplicateBlock preserves children & richText', async () => {
    const page = await usePageStore.getState().addPage('Columns Page');
    usePageStore.getState().setCurrentPage(page.id);
    await useBlockStore.getState().loadBlocks(page.id);
    const engine = new EditorEngine(page.id);

    await engine.createColumns(null, 3);
    const colList = Object.values(useBlockStore.getState().blockMap).find(b => b.type === 'column_list');
    expect(colList).toBeDefined();
    expect(colList!.properties.columnRatios).toHaveLength(3);

    await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'tog-1', pageId: page.id, type: 'toggle', content: 'Parent Toggle' }
    });
    useBlockStore.setState(s => ({
      blockMap: {
        ...s.blockMap,
        'tog-1': { ...s.blockMap['tog-1'], richText: [{ text: 'Parent Toggle', annotations: { bold: true } }] } as any
      }
    }));
    await commandBus.dispatch({
      type: 'block/create',
      payload: { id: 'tog-child', pageId: page.id, parentId: 'tog-1', type: 'text', content: 'Inside Toggle' }
    });

    await engine.startTransaction().duplicateBlock('tog-1', 'tog-1').commit();
    const allBlocks = Object.values(useBlockStore.getState().blockMap);
    const dupToggle = allBlocks.find(b => b.id !== 'tog-1' && b.type === 'toggle');
    expect(dupToggle).toBeDefined();
    expect(dupToggle!.richText).toEqual([{ text: 'Parent Toggle', annotations: { bold: true } }]);
    const dupChild = allBlocks.find(b => b.parentId === dupToggle!.id);
    expect(dupChild?.content).toBe('Inside Toggle');
  });

  it('debounce.flush runs pending callback immediately', () => {
    let calledWith: string | null = null;
    const fn = debounce((val: string) => { calledWith = val; }, 5000);
    fn('hello');
    expect(calledWith).toBeNull();
    fn.flush();
    expect(calledWith).toBe('hello');
  });
});
