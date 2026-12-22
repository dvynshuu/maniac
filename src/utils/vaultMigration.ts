import { db, extractWords } from '../db/database';
import { SecurityService, type DerivedKeyBundle } from './securityService';
import { encryptBlobTransferable, decryptBlobTransferable } from './cryptoWorker';

const VERIFIER_KEY = 'maniac_verifier';

/**
 * Safely decodes and decrypts a block's `properties` field.
 * Handles plaintext object, JSON string, and encrypted `menc:` string.
 */
export async function resolveBlockProperties(
  block: any,
  key?: CryptoKey | null
): Promise<Record<string, any>> {
  if (!block) return {};
  const raw = block.properties;
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    if (SecurityService.isEncrypted(raw)) {
      if (!key) return {};
      try {
        const dec = await SecurityService.decrypt(raw, key);
        if (!dec) return {};
        const parsed = JSON.parse(dec);
        return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
      } catch {
        return {};
      }
    }
    try {
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * Checks whether ANY IndexedDB table contains encrypted records.
 */
export async function hasAnyEncryptedData(): Promise<boolean> {
  const checks = await Promise.all([
    db.pages.filter(p => Boolean(p._isEncrypted || SecurityService.isEncrypted(p.title))).first(),
    db.blocks.filter(b => Boolean(
      b._isEncrypted ||
      SecurityService.isEncrypted(b.content) ||
      SecurityService.isEncrypted(b.properties) ||
      SecurityService.isEncrypted(b.richText)
    )).first(),
    db.database_cells.filter(c => Boolean(c._isEncrypted || SecurityService.isEncrypted(c.value))).first(),
    db.trackers.filter(t => Boolean(
      (t as any)._isEncrypted ||
      SecurityService.isEncrypted(t.name) ||
      SecurityService.isEncrypted((t as any).fields)
    )).first(),
    db.tracker_entries.filter(e => Boolean((e as any)._isEncrypted || SecurityService.isEncrypted((e as any).data))).first(),
    db.blobs.filter(b => Boolean((b as any)._isEncrypted)).first(),
    db.crdt_updates.filter(u => Boolean((u as any)._isEncrypted)).first(),
  ]);
  return checks.some(Boolean);
}

/**
 * Attempts to decrypt a sample encrypted record from any table using the given AES key.
 * Returns true if decryption succeeded (or if no encrypted data exists), false on mismatch.
 */
export async function verifyKeyAgainstEncryptedData(aesKey: CryptoKey): Promise<boolean> {
  const testStringField = async (val: any): Promise<boolean | null> => {
    if (typeof val !== 'string' || !SecurityService.isEncrypted(val)) return null;
    const dec = await SecurityService.decryptWithKey(val, aesKey);
    return dec !== null;
  };

  const page = await db.pages.filter(p => Boolean(p._isEncrypted && SecurityService.isEncrypted(p.title))).first();
  if (page) {
    const ok = await testStringField(page.title);
    if (ok !== null) return ok;
  }

  const block = await db.blocks.filter(b => Boolean(
    b._isEncrypted && (
      SecurityService.isEncrypted(b.content) ||
      SecurityService.isEncrypted(b.properties) ||
      SecurityService.isEncrypted(b.richText)
    )
  )).first();
  if (block) {
    for (const field of [block.content, block.properties, block.richText]) {
      const ok = await testStringField(field);
      if (ok !== null) return ok;
    }
  }

  const cell = await db.database_cells.filter(c => Boolean(c._isEncrypted && SecurityService.isEncrypted(c.value))).first();
  if (cell) {
    const ok = await testStringField(cell.value);
    if (ok !== null) return ok;
  }

  const tracker: any = await db.trackers.filter(t => Boolean(
    (t as any)._isEncrypted && (SecurityService.isEncrypted(t.name) || SecurityService.isEncrypted((t as any).fields))
  )).first();
  if (tracker) {
    for (const field of [tracker.name, tracker.fields]) {
      const ok = await testStringField(field);
      if (ok !== null) return ok;
    }
  }

  const entry: any = await db.tracker_entries.filter(e => Boolean((e as any)._isEncrypted && SecurityService.isEncrypted((e as any).data))).first();
  if (entry) {
    const ok = await testStringField(entry.data);
    if (ok !== null) return ok;
  }

  const blob: any = await db.blobs.filter(b => Boolean((b as any)._isEncrypted && (b as any).iv && b.blob)).first();
  if (blob) {
    try {
      const buf = await blob.blob.arrayBuffer();
      await decryptBlobTransferable(buf, new Uint8Array(blob.iv), aesKey);
      return true;
    } catch {
      return false;
    }
  }

  const crdt: any = await db.crdt_updates.filter(u => Boolean((u as any)._isEncrypted && (u as any).iv && u.update)).first();
  if (crdt) {
    try {
      const raw = crdt.update instanceof Uint8Array
        ? crdt.update.buffer.slice(crdt.update.byteOffset, crdt.update.byteOffset + crdt.update.byteLength)
        : crdt.update;
      await decryptBlobTransferable(raw, new Uint8Array(crdt.iv), aesKey);
      return true;
    } catch {
      return false;
    }
  }

  // No encrypted records exist at all
  return true;
}

async function reencryptString(val: string, oldKey: CryptoKey, newKey: CryptoKey): Promise<{ plain: string; encrypted: string }> {
  if (!SecurityService.isEncrypted(val)) {
    return { plain: val, encrypted: val.length > 0 ? await SecurityService.encryptWithKey(val, newKey) : val };
  }
  const plain = await SecurityService.decryptWithKey(val, oldKey);
  if (plain === null) {
    throw new Error('Failed to decrypt existing record with current password.');
  }
  const encrypted = plain.length > 0 ? await SecurityService.encryptWithKey(plain, newKey) : plain;
  return { plain, encrypted };
}

/**
 * Re-encrypts ALL encrypted workspace tables under a freshly generated salt & new password,
 * atomically committing to IndexedDB before updating `maniac_master_salt` and `maniac_verifier`.
 */
export async function reencryptWorkspace(
  oldKeys: DerivedKeyBundle,
  newPassword: string
): Promise<DerivedKeyBundle> {
  if (!oldKeys?.aesKey) {
    throw new Error('Current vault key is unavailable. Please unlock again.');
  }

  const prevSaltB64 = SecurityService.getMasterSaltBase64();
  const prevVerifier = localStorage.getItem(VERIFIER_KEY);
  const newSalt = SecurityService.generateRandomSalt(16);
  const newKeys = await SecurityService.deriveKeys(newPassword, newSalt);
  const newVerifier = await SecurityService.createVerifierWithKey(newKeys.aesKey);

  const [pages, blocks, cells, trackers, entries, blobs, crdtUpdates, operations] = await Promise.all([
    db.pages.toArray(),
    db.blocks.toArray(),
    db.database_cells.toArray(),
    db.trackers.toArray(),
    db.tracker_entries.toArray(),
    db.blobs.toArray(),
    db.crdt_updates.toArray(),
    db.operations.toArray(),
  ]);

  const updatedPages = await Promise.all(pages.map(async (p: any) => {
    const next = { ...p };
    if (typeof next.title === 'string' && next.title.length > 0) {
      const { encrypted } = await reencryptString(next.title, oldKeys.aesKey, newKeys.aesKey);
      next.title = encrypted;
    }
    next._isEncrypted = true;
    return next;
  }));

  const updatedBlocks = await Promise.all(blocks.map(async (b: any) => {
    const next = { ...b };
    if (typeof next.content === 'string' && next.content.length > 0) {
      const { plain, encrypted } = await reencryptString(next.content, oldKeys.aesKey, newKeys.aesKey);
      next.content = encrypted;
      const words = extractWords(plain);
      const hashed = await Promise.all(words.map(w => SecurityService.hmacWord(w, newKeys.hmacKey)));
      next.words = hashed.filter(Boolean);
    }
    if (typeof next.properties === 'string' && SecurityService.isEncrypted(next.properties)) {
      const { encrypted } = await reencryptString(next.properties, oldKeys.aesKey, newKeys.aesKey);
      next.properties = encrypted;
    } else if (next.properties && typeof next.properties === 'object') {
      next.properties = await SecurityService.encryptWithKey(JSON.stringify(next.properties), newKeys.aesKey);
    }
    if (typeof next.richText === 'string' && SecurityService.isEncrypted(next.richText)) {
      const { encrypted } = await reencryptString(next.richText, oldKeys.aesKey, newKeys.aesKey);
      next.richText = encrypted;
    } else if (Array.isArray(next.richText) && next.richText.length > 0) {
      next.richText = await SecurityService.encryptWithKey(JSON.stringify(next.richText), newKeys.aesKey);
    }
    next._isEncrypted = true;
    return next;
  }));

  const updatedCells = await Promise.all(cells.map(async (c: any) => {
    const next = { ...c };
    if (typeof next.value === 'string' && SecurityService.isEncrypted(next.value)) {
      const { encrypted } = await reencryptString(next.value, oldKeys.aesKey, newKeys.aesKey);
      next.value = encrypted;
    } else if (next.value !== undefined) {
      next.value = await SecurityService.encryptWithKey(JSON.stringify(next.value), newKeys.aesKey);
    }
    next._isEncrypted = true;
    return next;
  }));

  const updatedTrackers = await Promise.all(trackers.map(async (t: any) => {
    const next = { ...t };
    if (typeof next.name === 'string' && next.name.length > 0) {
      const { encrypted } = await reencryptString(next.name, oldKeys.aesKey, newKeys.aesKey);
      next.name = encrypted;
    }
    if (typeof next.fields === 'string' && SecurityService.isEncrypted(next.fields)) {
      const { encrypted } = await reencryptString(next.fields, oldKeys.aesKey, newKeys.aesKey);
      next.fields = encrypted;
    } else if (Array.isArray(next.fields)) {
      next.fields = await SecurityService.encryptWithKey(JSON.stringify(next.fields), newKeys.aesKey);
    }
    next._isEncrypted = true;
    return next;
  }));

  const updatedEntries = await Promise.all(entries.map(async (e: any) => {
    const next = { ...e };
    if (typeof next.data === 'string' && SecurityService.isEncrypted(next.data)) {
      const { encrypted } = await reencryptString(next.data, oldKeys.aesKey, newKeys.aesKey);
      next.data = encrypted;
    } else if (next.data && typeof next.data === 'object') {
      next.data = await SecurityService.encryptWithKey(JSON.stringify(next.data), newKeys.aesKey);
    }
    next._isEncrypted = true;
    return next;
  }));

  const updatedBlobs = await Promise.all(blobs.map(async (b: any) => {
    const next = { ...b };
    if (!next.blob) return next;
    let plainBuf: ArrayBuffer;
    if (next._isEncrypted && next.iv) {
      const cipherBuf = await next.blob.arrayBuffer();
      const dec = await decryptBlobTransferable(cipherBuf, new Uint8Array(next.iv), oldKeys.aesKey);
      plainBuf = dec.buffer;
    } else {
      plainBuf = await next.blob.arrayBuffer();
    }
    const enc = await encryptBlobTransferable(plainBuf, newKeys.aesKey);
    next.blob = new Blob([enc.buffer], { type: 'application/octet-stream' });
    next.iv = Array.from(enc.iv);
    next._isEncrypted = true;
    return next;
  }));

  const updatedCrdt = await Promise.all(crdtUpdates.map(async (u: any) => {
    const next = { ...u };
    if (!next.update) return next;
    const rawBuf = next.update instanceof Uint8Array
      ? next.update.buffer.slice(next.update.byteOffset, next.update.byteOffset + next.update.byteLength)
      : next.update;
    let plainBuf: ArrayBuffer;
    if (next._isEncrypted && next.iv) {
      const dec = await decryptBlobTransferable(rawBuf, new Uint8Array(next.iv), oldKeys.aesKey);
      plainBuf = dec.buffer;
    } else {
      plainBuf = rawBuf;
    }
    const enc = await encryptBlobTransferable(plainBuf, newKeys.aesKey);
    next.update = new Uint8Array(enc.buffer);
    next.iv = Array.from(enc.iv);
    next._isEncrypted = true;
    return next;
  }));

  const updatedOps = await Promise.all(operations.map(async (o: any) => {
    const next = { ...o };
    if (typeof next.payload === 'string' && SecurityService.isEncrypted(next.payload)) {
      const { encrypted } = await reencryptString(next.payload, oldKeys.aesKey, newKeys.aesKey);
      next.payload = encrypted;
    } else if (next.payload !== undefined && next.payload !== null) {
      next.payload = await SecurityService.encryptWithKey(JSON.stringify(next.payload), newKeys.aesKey);
    }
    if (typeof next.prevPayload === 'string' && SecurityService.isEncrypted(next.prevPayload)) {
      const { encrypted } = await reencryptString(next.prevPayload, oldKeys.aesKey, newKeys.aesKey);
      next.prevPayload = encrypted;
    } else if (next.prevPayload !== undefined && next.prevPayload !== null) {
      next.prevPayload = await SecurityService.encryptWithKey(JSON.stringify(next.prevPayload), newKeys.aesKey);
    }
    next._isEncrypted = true;
    return next;
  }));

  // Commit ALL re-encrypted tables in one atomic transaction
  try {
    await db.transaction(
      'rw',
      [db.pages, db.blocks, db.database_cells, db.trackers, db.tracker_entries, db.blobs, db.crdt_updates, db.operations],
      async () => {
        if (updatedPages.length) await db.pages.bulkPut(updatedPages);
        if (updatedBlocks.length) await db.blocks.bulkPut(updatedBlocks);
        if (updatedCells.length) await db.database_cells.bulkPut(updatedCells);
        if (updatedTrackers.length) await db.trackers.bulkPut(updatedTrackers);
        if (updatedEntries.length) await db.tracker_entries.bulkPut(updatedEntries);
        if (updatedBlobs.length) await db.blobs.bulkPut(updatedBlobs);
        if (updatedCrdt.length) await db.crdt_updates.bulkPut(updatedCrdt);
        if (updatedOps.length) await db.operations.bulkPut(updatedOps);
      }
    );

    // Only commit new salt & verifier AFTER Dexie transaction succeeds
    SecurityService.setMasterSalt(newSalt);
    localStorage.setItem(VERIFIER_KEY, newVerifier);
    return newKeys;
  } catch (err) {
    // Restore previous localStorage metadata if anything failed
    if (prevSaltB64 !== null) SecurityService.setMasterSaltBase64(prevSaltB64);
    if (prevVerifier !== null) localStorage.setItem(VERIFIER_KEY, prevVerifier);
    throw err;
  }
}
