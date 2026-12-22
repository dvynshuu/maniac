import { describe, it, expect, beforeEach } from 'vitest';
import { commandBus } from '../core/commandBus';
import '../core/commandHandlers';
import { useBlockStore } from '../stores/blockStore';
import { useDatabaseStore } from '../stores/databaseStore';
import { useTrackerStore } from '../stores/trackerStore';
import { useUIStore } from '../stores/uiStore';
import { db } from '../db/database';
import { safeUploadMediaFile, MAX_MEDIA_FILE_BYTES } from '../utils/mediaUpload';

describe('Follow-up Features & Hardening', () => {
  beforeEach(async () => {
    commandBus.clearHistory();
    await Promise.all([
      db.database_rows.clear(),
      db.database_cells.clear(),
      db.trackers.clear(),
      db.tracker_entries.clear(),
    ]);
    useBlockStore.setState({ selectedBlockIds: [] });
    useDatabaseStore.setState({ databases: {}, debouncedSaves: {} });
    useTrackerStore.setState({ trackers: [], entries: [], currentTrackerId: null });
    useUIStore.setState({ toasts: [] });
  });

  it('safeUploadMediaFile enforces 50MB limit and MIME prefix with error toast', async () => {
    const oversized = { size: MAX_MEDIA_FILE_BYTES + 1, type: 'image/png', name: 'huge.png' } as unknown as File;
    const res1 = await safeUploadMediaFile(oversized, { acceptPrefix: 'image/', label: 'image' });
    expect(res1).toBeNull();
    expect(useUIStore.getState().toasts.some(t => t.type === 'error' && t.message.includes('50 MB'))).toBe(true);

    const wrongMime = { size: 100, type: 'text/plain', name: 'notes.txt' } as unknown as File;
    const res2 = await safeUploadMediaFile(wrongMime, { acceptPrefix: 'image/', label: 'image' });
    expect(res2).toBeNull();
    expect(useUIStore.getState().toasts.some(t => t.message.includes('Unsupported'))).toBe(true);
  });

  it('blockStore toggleBlockSelection and clearBlockSelection manage multi-block selection', () => {
    useBlockStore.getState().toggleBlockSelection('b1');
    useBlockStore.getState().toggleBlockSelection('b2');
    expect(useBlockStore.getState().selectedBlockIds).toEqual(['b1', 'b2']);

    useBlockStore.getState().toggleBlockSelection('b1');
    expect(useBlockStore.getState().selectedBlockIds).toEqual(['b2']);

    useBlockStore.getState().clearBlockSelection();
    expect(useBlockStore.getState().selectedBlockIds).toEqual([]);
  });

  it('databaseStore row add/delete and cell update route through CommandBus with undo/redo', async () => {
    const schema = [{ id: 'title', name: 'Title', type: 'text' as const, width: 200, config: {} }];
    await useDatabaseStore.getState().initializeDatabase('db-cmd-1', schema, []);
    commandBus.clearHistory();

    const row = await useDatabaseStore.getState().addRow('db-cmd-1', { title: 'Row Alpha' });
    expect(commandBus.getUndoStack().length).toBeGreaterThanOrEqual(1);

    await useDatabaseStore.getState().updateCellImmediate('db-cmd-1', row.id, 'title', 'Row Beta', { skipPageSync: true });
    expect(useDatabaseStore.getState().getDatabaseData('db-cmd-1').rows.find(r => r.id === row.id)?.values.title).toBe('Row Beta');

    await commandBus.undo();
    expect(useDatabaseStore.getState().getDatabaseData('db-cmd-1').rows.find(r => r.id === row.id)?.values.title).toBe('Row Alpha');

    await useDatabaseStore.getState().deleteRow('db-cmd-1', row.id);
    expect(useDatabaseStore.getState().getDatabaseData('db-cmd-1').rows.some(r => r.id === row.id)).toBe(false);

    await commandBus.undo();
    expect(useDatabaseStore.getState().getDatabaseData('db-cmd-1').rows.some(r => r.id === row.id)).toBe(true);
  });

  it('trackerStore add/entry/delete route through CommandBus with undo/redo', async () => {
    const tracker = await useTrackerStore.getState().addTracker({ name: 'Reading' });
    useTrackerStore.setState({ currentTrackerId: tracker.id });
    expect(useTrackerStore.getState().trackers.some(t => t.id === tracker.id)).toBe(true);

    const entry = await useTrackerStore.getState().addEntry(tracker.id, { pages: 20 });
    expect(useTrackerStore.getState().entries.some(e => e.id === entry.id)).toBe(true);

    await commandBus.undo();
    expect(useTrackerStore.getState().entries.some(e => e.id === entry.id)).toBe(false);

    await commandBus.redo();
    expect(useTrackerStore.getState().entries.some(e => e.id === entry.id)).toBe(true);
  });
});
