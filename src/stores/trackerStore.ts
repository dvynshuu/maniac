import { create } from 'zustand';
import { db } from '../db/database';
import { createTracker, createTrackerEntry, createTrackerField } from '../utils/helpers';
import { useUIStore } from './uiStore';
import { useSecurityStore } from './securityStore';
import { SecurityService } from '../utils/securityService';
import { dispatch } from '../core/commandBus';
import { Tracker, TrackerEntry, TrackerField } from '../types/tracker';

let _entriesLoadId = 0;
const _pendingEntryUpdates = new Map<string, Promise<any>>();

async function encryptTrackerForDB(tracker: any): Promise<any> {
  const key = useSecurityStore.getState().derivedKey;
  if (!key) return tracker;
  const copy = { ...tracker, _isEncrypted: true };
  if (typeof copy.name === 'string' && !SecurityService.isEncrypted(copy.name)) {
    copy.name = await SecurityService.encrypt(copy.name, key);
  }
  if (Array.isArray(copy.fields)) {
    copy.fields = await SecurityService.encrypt(JSON.stringify(copy.fields), key);
  }
  return copy;
}

async function decryptTrackerFromDB(tracker: any): Promise<Tracker> {
  const key = useSecurityStore.getState().derivedKey;
  if (!tracker._isEncrypted || !key) return tracker;
  let name = tracker.name;
  let fields = tracker.fields;
  if (typeof name === 'string' && SecurityService.isEncrypted(name)) {
    try { name = (await SecurityService.decrypt(name, key)) ?? '🔒 Encrypted Tracker'; } catch { name = '🔒 Encrypted Tracker'; }
  }
  if (typeof fields === 'string' && SecurityService.isEncrypted(fields)) {
    try {
      const dec = await SecurityService.decrypt(fields, key);
      fields = dec ? JSON.parse(dec) : [];
    } catch { fields = []; }
  }
  return { ...tracker, name, fields: Array.isArray(fields) ? fields : [] };
}

async function encryptEntryForDB(entry: any): Promise<any> {
  const key = useSecurityStore.getState().derivedKey;
  if (!key) return entry;
  const copy = { ...entry, _isEncrypted: true };
  if (copy.data && typeof copy.data === 'object') {
    copy.data = await SecurityService.encrypt(JSON.stringify(copy.data), key);
  }
  return copy;
}

export async function decryptEntryFromDB(entry: any): Promise<TrackerEntry> {
  const key = useSecurityStore.getState().derivedKey;
  if (!entry._isEncrypted || !key) return entry;
  let data = entry.data;
  if (typeof data === 'string' && SecurityService.isEncrypted(data)) {
    try {
      const dec = await SecurityService.decrypt(data, key);
      data = dec ? JSON.parse(dec) : {};
    } catch { data = {}; }
  }
  return { ...entry, data: (data && typeof data === 'object') ? data : {} };
}

export interface TrackerStore {
  trackers: Tracker[];
  currentTrackerId: string | null;
  entries: TrackerEntry[];

  loadTrackers: () => Promise<void>;
  loadEntries: (trackerId: string | null) => Promise<void>;
  addTracker: (overrides?: Partial<Tracker>) => Promise<Tracker>;
  updateTracker: (id: string, updates: Partial<Tracker>) => Promise<void>;
  deleteTracker: (id: string) => Promise<void>;
  addField: (trackerId: string, fieldOverrides?: Partial<TrackerField>) => Promise<TrackerField | undefined>;
  updateField: (trackerId: string, fieldId: string, updates: Partial<TrackerField>) => Promise<void>;
  deleteField: (trackerId: string, fieldId: string) => Promise<void>;
  addEntry: (trackerId: string, data?: Record<string, any>, overrides?: Partial<TrackerEntry>) => Promise<TrackerEntry>;
  updateEntry: (entryId: string, data: Record<string, any>) => Promise<void>;
  deleteEntry: (entryId: string) => Promise<void>;
}

export const useTrackerStore = create<TrackerStore>((set, get) => ({
  trackers: [],
  currentTrackerId: null,
  entries: [],

  loadTrackers: async () => {
    const rawTrackers = await db.trackers.toArray();
    const trackers = await Promise.all(rawTrackers.map(decryptTrackerFromDB));
    set({ trackers });
  },

  loadEntries: async (trackerId) => {
    const loadId = ++_entriesLoadId;
    if (!trackerId) {
      set({ entries: [], currentTrackerId: null });
      return;
    }
    const rawEntries = await db.tracker_entries
      .where('trackerId')
      .equals(trackerId)
      .reverse()
      .sortBy('createdAt');
    if (loadId !== _entriesLoadId) return;
    const entries = await Promise.all(rawEntries.map(decryptEntryFromDB));
    if (loadId !== _entriesLoadId) return;
    set({ entries, currentTrackerId: trackerId });
  },

  addTracker: async (overrides = {}) => {
    const tracker = createTracker(overrides);
    const dbTracker = await encryptTrackerForDB(tracker);
    await db.trackers.add(dbTracker);
    await get().loadTrackers();
    dispatch({ type: 'tracker/add', payload: { tracker } }).catch(() => {});
    useUIStore.getState().updateOnboarding('trackersAdded');
    return tracker;
  },

  updateTracker: async (id, updates) => {
    const raw = await db.trackers.get(id);
    if (!raw) return;
    const current = await decryptTrackerFromDB(raw);
    const merged = { ...current, ...updates, updatedAt: Date.now() };
    const dbTracker = await encryptTrackerForDB(merged);
    await db.trackers.put(dbTracker);
    await get().loadTrackers();
    dispatch({ type: 'tracker/update', payload: { trackerId: id, updates: merged, prev: current } }).catch(() => {});
  },

  deleteTracker: async (id) => {
    const raw = await db.trackers.get(id);
    const prev = raw ? await decryptTrackerFromDB(raw) : null;
    await db.tracker_entries.where('trackerId').equals(id).delete();
    await db.trackers.delete(id);
    await get().loadTrackers();
    dispatch({ type: 'tracker/delete', payload: { trackerId: id, prev } }).catch(() => {});
  },

  addField: async (trackerId, fieldOverrides = {}) => {
    const raw = await db.trackers.get(trackerId);
    if (!raw) return;
    const tracker = await decryptTrackerFromDB(raw);
    const field = createTrackerField(fieldOverrides);
    const fields = [...tracker.fields, field];
    const dbTracker = await encryptTrackerForDB({ ...tracker, fields, updatedAt: Date.now() });
    await db.trackers.put(dbTracker);
    await get().loadTrackers();
    return field;
  },

  updateField: async (trackerId, fieldId, updates) => {
    const raw = await db.trackers.get(trackerId);
    if (!raw) return;
    const tracker = await decryptTrackerFromDB(raw);
    const fields = tracker.fields.map((f) =>
      f.id === fieldId ? { ...f, ...updates } : f
    );
    const dbTracker = await encryptTrackerForDB({ ...tracker, fields, updatedAt: Date.now() });
    await db.trackers.put(dbTracker);
    await get().loadTrackers();
  },

  deleteField: async (trackerId, fieldId) => {
    const raw = await db.trackers.get(trackerId);
    if (!raw) return;
    const tracker = await decryptTrackerFromDB(raw);
    const fields = tracker.fields.filter((f) => f.id !== fieldId);
    const dbTracker = await encryptTrackerForDB({ ...tracker, fields, updatedAt: Date.now() });
    await db.trackers.put(dbTracker);
    await get().loadTrackers();
  },

  addEntry: async (trackerId, data = {}, overrides = {}) => {
    const entry = createTrackerEntry(trackerId, data, overrides);
    
    // Optimistic update
    set((s: any) => ({
      entries: [entry, ...s.entries].sort((a: any, b: any) => b.createdAt - a.createdAt)
    }));
    
    const dbEntry = await encryptEntryForDB(entry);
    await db.tracker_entries.add(dbEntry);
    dispatch({ type: 'tracker/addEntry', payload: { entry } }).catch(() => {});
    return entry;
  },

  updateEntry: async (entryId, data) => {
    const now = Date.now();
    const prevEntry = get().entries.find(e => e.id === entryId) || null;
    // Optimistic update
    set(s => ({
      entries: s.entries.map(e => 
        e.id === entryId 
          ? { ...e, data: { ...e.data, ...data }, updatedAt: now } 
          : e
      )
    }));
    
    const prevOp = _pendingEntryUpdates.get(entryId) || Promise.resolve();
    const nextOp = prevOp.then(async () => {
      const raw = await db.tracker_entries.get(entryId);
      if (!raw) return;
      const entry = await decryptEntryFromDB(raw);
      const mergedEntry = {
        ...entry,
        data: { ...entry.data, ...data },
        updatedAt: now,
      };
      const dbEntry = await encryptEntryForDB(mergedEntry);
      await db.tracker_entries.put(dbEntry);
      dispatch({ type: 'tracker/updateEntry', payload: { entryId, entry: mergedEntry, prev: prevEntry || entry } }).catch(() => {});
    })
      .catch(err => console.error('[trackerStore] updateEntry failed:', err))
      .finally(() => {
        if (_pendingEntryUpdates.get(entryId) === nextOp) {
          _pendingEntryUpdates.delete(entryId);
        }
      });
    _pendingEntryUpdates.set(entryId, nextOp);
    await nextOp;
  },

  deleteEntry: async (entryId) => {
    const prevEntry = get().entries.find(e => e.id === entryId) || null;
    // Optimistic update
    set(s => ({
      entries: s.entries.filter(e => e.id !== entryId)
    }));
    
    await db.tracker_entries.delete(entryId);
    dispatch({ type: 'tracker/deleteEntry', payload: { entryId, prev: prevEntry } }).catch(() => {});
  },
}));
