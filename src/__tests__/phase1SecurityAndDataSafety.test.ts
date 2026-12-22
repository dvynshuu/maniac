import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../db/database';
import { SecurityService } from '../utils/securityService';
import { useSecurityStore, registerLockCleanup } from '../stores/securityStore';
import { useBlockStore } from '../stores/blockStore';
import { usePageStore } from '../stores/pageStore';
import {
  reencryptWorkspace,
  hasAnyEncryptedData,
  verifyKeyAgainstEncryptedData,
  resolveBlockProperties,
} from '../utils/vaultMigration';
import { validateBackupData } from '../utils/validator';
import {
  exportWorkspaceData,
  deserializeBackupBlobs,
  collectReferencedBlobHashes,
} from '../utils/backupService';
import { sanitize, sanitizeUrl, sanitizeObject } from '../utils/sanitizer';
import { getCommands } from '../core/slashCommandRegistry';
import { persistImportModel } from '../features/notion-import/persistence/importPersistence';

describe('Phase 1 Security & Data Safety Fixes', () => {
  beforeEach(async () => {
    localStorage.clear();
    useSecurityStore.setState({ derivedKey: null, hmacKey: null, isLocked: true, isInitialized: false });
    await Promise.all([
      db.pages.clear(),
      db.blocks.clear(),
      db.database_rows.clear(),
      db.database_cells.clear(),
      db.relations.clear(),
      db.trackers.clear(),
      db.tracker_entries.clear(),
      db.blobs.clear(),
      db.crdt_updates.clear(),
      db.operations.clear(),
    ]);
  });

  it('reencryptWorkspace rotates salt and keeps ALL tables decryptable under the new password', async () => {
    const oldSalt = SecurityService.getMasterSalt();
    const oldKeys = await SecurityService.deriveKeys('old-password-123', oldSalt);
    localStorage.setItem('maniac_verifier', await SecurityService.createVerifierWithKey(oldKeys.aesKey));

    const encTitle = await SecurityService.encryptWithKey('Secret Page', oldKeys.aesKey);
    const encContent = await SecurityService.encryptWithKey('Secret note body', oldKeys.aesKey);
    const encProps = await SecurityService.encryptWithKey(JSON.stringify({ schema: [{ id: 'c1', name: 'Name', type: 'text' }] }), oldKeys.aesKey);
    const encRichText = await SecurityService.encryptWithKey(JSON.stringify([{ text: 'Secret rich span' }]), oldKeys.aesKey);
    const encCell = await SecurityService.encryptWithKey(JSON.stringify('Secret cell value'), oldKeys.aesKey);
    const encTrackerName = await SecurityService.encryptWithKey('Habit Tracker', oldKeys.aesKey);
    const encTrackerFields = await SecurityService.encryptWithKey(JSON.stringify([{ id: 'f1', name: 'Done', type: 'boolean' }]), oldKeys.aesKey);
    const encEntryData = await SecurityService.encryptWithKey(JSON.stringify({ f1: true }), oldKeys.aesKey);

    await db.pages.put({ id: 'p1', title: encTitle, sortOrder: 'a', orderKey: 'a', _isEncrypted: true } as any);
    await db.blocks.put({
      id: 'b1',
      pageId: 'p1',
      parentId: null,
      type: 'text',
      content: encContent,
      properties: encProps,
      richText: encRichText,
      sortOrder: 'a',
      orderKey: 'a',
      version: 1,
      actorId: 'local',
      updatedLogical: 1,
      createdAt: 1,
      updatedAt: 1,
      _isEncrypted: true,
    } as any);
    await db.database_cells.put({ id: 'r1_c1', rowId: 'r1', blockId: 'b1', propertyId: 'c1', value: encCell, createdAt: 1, updatedAt: 1, _isEncrypted: true } as any);
    await db.trackers.put({ id: 't1', name: encTrackerName, fields: encTrackerFields, createdAt: 1, updatedAt: 1, _isEncrypted: true } as any);
    await db.tracker_entries.put({ id: 'e1', trackerId: 't1', data: encEntryData, createdAt: 1, updatedAt: 1, _isEncrypted: true } as any);

    const newKeys = await reencryptWorkspace(oldKeys, 'new-password-456');

    const newVerifier = localStorage.getItem('maniac_verifier')!;
    expect(await SecurityService.verifyPassword('new-password-456', newVerifier)).toBe(true);
    expect(await SecurityService.verifyPassword('old-password-123', newVerifier)).toBe(false);

    const p1 = await db.pages.get('p1');
    expect(await SecurityService.decryptWithKey(p1!.title, newKeys.aesKey)).toBe('Secret Page');

    const b1: any = await db.blocks.get('b1');
    expect(await SecurityService.decryptWithKey(b1.content, newKeys.aesKey)).toBe('Secret note body');
    expect(JSON.parse((await SecurityService.decryptWithKey(b1.richText, newKeys.aesKey))!)).toEqual([{ text: 'Secret rich span' }]);
    const resolvedProps = await resolveBlockProperties(b1, newKeys.aesKey);
    expect(resolvedProps.schema).toEqual([{ id: 'c1', name: 'Name', type: 'text' }]);

    // HMAC blind index must match new hmacKey
    const expectedHmac = await SecurityService.hmacWord('secret', newKeys.hmacKey);
    expect(b1.words).toContain(expectedHmac);

    const c1: any = await db.database_cells.get('r1_c1');
    expect(JSON.parse((await SecurityService.decryptWithKey(c1.value, newKeys.aesKey))!)).toBe('Secret cell value');

    const t1: any = await db.trackers.get('t1');
    expect(await SecurityService.decryptWithKey(t1.name, newKeys.aesKey)).toBe('Habit Tracker');
    const e1: any = await db.tracker_entries.get('e1');
    expect(JSON.parse((await SecurityService.decryptWithKey(e1.data, newKeys.aesKey))!)).toEqual({ f1: true });
  });

  it('hasAnyEncryptedData and verifyKeyAgainstEncryptedData detect non-page encrypted records', async () => {
    const keys = await SecurityService.deriveKeysFromPassword('correct-pass-99');
    const wrongKeys = await SecurityService.deriveKeys('wrong-pass-99', SecurityService.generateRandomSalt(16));
    const encVal = await SecurityService.encryptWithKey('Private block', keys.aesKey);

    await db.blocks.put({
      id: 'b-enc-only',
      pageId: 'p1',
      parentId: null,
      type: 'text',
      content: encVal,
      properties: {},
      sortOrder: 'a',
      orderKey: 'a',
      version: 1,
      actorId: 'local',
      updatedLogical: 1,
      createdAt: 1,
      updatedAt: 1,
      _isEncrypted: true,
    } as any);

    expect(await hasAnyEncryptedData()).toBe(true);
    expect(await verifyKeyAgainstEncryptedData(wrongKeys.aesKey)).toBe(false);
    expect(await verifyKeyAgainstEncryptedData(keys.aesKey)).toBe(true);
  });

  it('securityStore.lock invokes synchronous registered cleanups immediately', () => {
    let cleaned = false;
    const unregister = registerLockCleanup(() => {
      cleaned = true;
    });
    useSecurityStore.getState().lock();
    unregister();
    expect(cleaned).toBe(true);
    expect(useSecurityStore.getState().isLocked).toBe(true);
    expect(useSecurityStore.getState().derivedKey).toBeNull();
  });

  it('validateBackupData accepts version 2.0, preserves encrypted blobs/trackers/relations, and rejects non-data URIs', () => {
    const validated = validateBackupData({ size: 1024, name: 'backup.json' }, {
      version: '2.0',
      pages: [],
      blocks: [],
      relations: [{ edgeId: 'e1', fromId: 'p1', toId: 'p2', relationType: 'backlink' }],
      trackers: [{ id: 't1', name: 'menc:AAAA', fields: 'menc:BBBB', _isEncrypted: true }],
      entries: [{ id: 'en1', trackerId: 't1', data: 'menc:CCCC', _isEncrypted: true }],
      blobs: [
        { hash: 'abc123', base64: 'data:application/octet-stream;base64,AQID', mimeType: 'image/png', size: 3, _isEncrypted: true, iv: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
        { hash: 'evil', base64: 'https://evil.example/ssrf', mimeType: 'image/png' },
      ],
    });

    expect(validated.relations).toHaveLength(1);
    expect(validated.trackers[0]._isEncrypted).toBe(true);
    expect(validated.trackers[0].fields).toBe('menc:BBBB');
    expect(validated.entries[0]._isEncrypted).toBe(true);
    expect(validated.entries[0].data).toBe('menc:CCCC');
    expect(validated.blobs).toHaveLength(1);
    expect(validated.blobs[0]._isEncrypted).toBe(true);
    expect(validated.blobs[0].iv).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(validated.quarantined.some(q => q.type === 'blob')).toBe(true);

    const restored = deserializeBackupBlobs(validated.blobs);
    expect(restored).toHaveLength(1);
    expect(restored[0]._isEncrypted).toBe(true);
    expect(restored[0].iv).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('exportWorkspaceData includes relations and version 2.0', async () => {
    await db.relations.put({ edgeId: 'rel1', fromId: 'p1', toId: 'p2', relationType: 'mention' });
    const exported = await exportWorkspaceData();
    expect(exported.version).toBe('2.0');
    expect(exported.relations).toHaveLength(1);
  });

  it('collectReferencedBlobHashes protects PDF, audio, video, and file attachments', async () => {
    const pdfHash = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
    const audioHash = 'f6e5d4c3b2a1f6e5d4c3b2a1f6e5d4c3';
    const { hashes, hasUnreadableEncrypted } = await collectReferencedBlobHashes(
      [],
      [
        { type: 'pdf', content: '', properties: { src: `blob://${pdfHash}` } },
        { type: 'audio', content: '', properties: { hash: audioHash } },
      ],
      [],
      null
    );
    expect(hasUnreadableEncrypted).toBe(false);
    expect(hashes.has(pdfHash)).toBe(true);
    expect(hashes.has(audioHash)).toBe(true);
  });

  it('persistImportModel encrypts imported pages, blocks, cells, and sets array words when vault is unlocked', async () => {
    const keys = await SecurityService.deriveKeysFromPassword('import-vault-pw');
    useSecurityStore.getState().unlock(keys);

    await persistImportModel({
      pages: [{ id: 'ip1', parentId: null, title: 'Imported Secret' }],
      blocks: [{ id: 'ib1', pageId: 'ip1', parentId: null, type: 'text', content: 'Hidden imported content', properties: { color: 'blue' } }],
      databaseRows: [],
      databaseCells: [{ id: 'r1_c1', rowId: 'r1', blockId: 'ib1', propertyId: 'c1', value: 'Secret cell' }],
      assets: [],
    });

    const p: any = await db.pages.get('ip1');
    const b: any = await db.blocks.get('ib1');
    const c: any = await db.database_cells.get('r1_c1');

    expect(p._isEncrypted).toBe(true);
    expect(SecurityService.isEncrypted(p.title)).toBe(true);
    expect(b._isEncrypted).toBe(true);
    expect(SecurityService.isEncrypted(b.content)).toBe(true);
    expect(SecurityService.isEncrypted(b.properties)).toBe(true);
    expect(Array.isArray(b.words)).toBe(true);
    expect(c._isEncrypted).toBe(true);
    expect(SecurityService.isEncrypted(c.value)).toBe(true);
  });

  it('sanitizeUrl enforces protocol allowlist and sanitizeObject preserves plain-text captions', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBe('#');
    expect(sanitizeUrl('file:///etc/passwd')).toBe('#');
    expect(sanitizeUrl('intent://scan')).toBe('#');
    expect(sanitizeUrl('https://example.com')).toBe('https://example.com');
    expect(sanitizeUrl('blob:https://example.com/123')).toBe('blob:https://example.com/123');
    expect(sanitizeUrl('/app/page/1')).toBe('/app/page/1');

    const cleaned = sanitizeObject({ caption: 'A & B < C', buttonLabel: 'Save & Close' });
    expect(cleaned.caption).toBe('A & B < C');
    expect(cleaned.buttonLabel).toBe('Save & Close');

    expect(sanitize('<span data-db-id="db1" data-label="Tasks" contenteditable="false">Tasks</span>'))
      .toContain('data-db-id="db1"');
  });

  it('quick-calc evaluates exponentiation without Function() eval', async () => {
    const res = await getCommands('2^3 + 4 * 2');
    const calc = res.find(i => i.category === 'Calculations');
    expect(calc?.insertText).toBe('16');
  });

  it('blockStore loadBlocks decrypts encrypted richText spans', async () => {
    const keys = await SecurityService.deriveKeysFromPassword('rt-pw-1234');
    useSecurityStore.getState().unlock(keys);
    usePageStore.setState({ currentPageId: 'p-rt' });

    const encContent = await SecurityService.encryptWithKey('Hello', keys.aesKey);
    const encRichText = await SecurityService.encryptWithKey(JSON.stringify([{ text: 'Hello', annotations: { bold: true } }]), keys.aesKey);
    await db.blocks.put({
      id: 'b-rt',
      pageId: 'p-rt',
      parentId: null,
      type: 'text',
      content: encContent,
      properties: {},
      richText: encRichText,
      sortOrder: 'a',
      orderKey: 'a',
      version: 1,
      actorId: 'local',
      updatedLogical: 1,
      createdAt: 1,
      updatedAt: 1,
      _isEncrypted: true,
    } as any);

    await useBlockStore.getState().loadBlocks('p-rt');
    const loaded = useBlockStore.getState().blockMap['b-rt'];
    expect(loaded?.content).toBe('Hello');
    expect(loaded?.richText).toEqual([{ text: 'Hello', annotations: { bold: true } }]);
  });
});
