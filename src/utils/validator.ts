import { sanitize, sanitizeObject, sanitizeUrl } from './sanitizer';
import { normalizeBlock, normalizePage } from '../core/model/schemas';
import { SecurityService } from './securityService';

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

function isValidString(val: any): val is string {
  return typeof val === 'string';
}

function isValidNumber(val: any): val is number {
  return typeof val === 'number' && !isNaN(val);
}

function isValidBoolean(val: any): val is boolean {
  return typeof val === 'boolean';
}

function validatePage(page: any): Record<string, any> | null {
  if (!page || typeof page !== 'object') return null;
  if (!isValidString(page.id)) return null;

  const normalized = normalizePage(page);
  const isEncrypted = !!normalized._isEncrypted || SecurityService.isEncrypted(normalized.title);
  return {
    ...normalized,
    title: isValidString(normalized.title) ? (isEncrypted ? normalized.title : sanitize(normalized.title)) : '',
    icon: isValidString(normalized.icon) ? sanitize(normalized.icon) : '📝',
    coverImage: isValidString(normalized.coverImage) ? sanitizeUrl(normalized.coverImage) : null,
  };
}

function validateBlock(block: any): Record<string, any> | null {
  if (!block || typeof block !== 'object') return null;
  if (!isValidString(block.id)) return null;
  if (!isValidString(block.pageId)) return null;

  const normalized = normalizeBlock(block, block.pageId);
  const isEncryptedContent = !!normalized._isEncrypted || SecurityService.isEncrypted(normalized.content);
  const isEncryptedProps = !!normalized._isEncrypted || SecurityService.isEncrypted(normalized.properties);
  const cleanProperties = isEncryptedProps
    ? normalized.properties
    : (sanitizeObject(normalized.properties) || {});

  return {
    ...normalized,
    type: isValidString(normalized.type) ? sanitize(normalized.type) : 'text',
    content: isValidString(normalized.content) ? (isEncryptedContent ? normalized.content : sanitize(normalized.content)) : '',
    properties: cleanProperties,
  };
}

function validateTracker(tracker: any): Record<string, any> | null {
  if (!tracker || typeof tracker !== 'object') return null;
  if (!isValidString(tracker.id)) return null;

  const isEncrypted = isValidBoolean(tracker._isEncrypted) ? tracker._isEncrypted : SecurityService.isEncrypted(tracker.name);
  const safeName = isValidString(tracker.name)
    ? (isEncrypted ? tracker.name : sanitize(tracker.name))
    : 'Untitled Tracker';
  const safeFields = isEncrypted && typeof tracker.fields === 'string'
    ? tracker.fields
    : (Array.isArray(tracker.fields) ? tracker.fields.filter(f => f && typeof f === 'object') : []);
  
  return {
    id: tracker.id,
    name: safeName,
    description: isValidString(tracker.description) ? (isEncrypted ? tracker.description : sanitize(tracker.description)) : '',
    icon: isValidString(tracker.icon) ? sanitize(tracker.icon) : '📊',
    fields: safeFields,
    viewType: isValidString(tracker.viewType) ? sanitize(tracker.viewType) : 'table',
    createdAt: isValidNumber(tracker.createdAt) ? tracker.createdAt : Date.now(),
    updatedAt: isValidNumber(tracker.updatedAt) ? tracker.updatedAt : Date.now(),
    ...(isEncrypted ? { _isEncrypted: true } : {}),
  };
}

function validateTrackerEntry(entry: any): Record<string, any> | null {
  if (!entry || typeof entry !== 'object') return null;
  if (!isValidString(entry.id)) return null;
  if (!isValidString(entry.trackerId)) return null;

  const isEncrypted = isValidBoolean(entry._isEncrypted) ? entry._isEncrypted : SecurityService.isEncrypted(entry.data);
  const safeData = isEncrypted && typeof entry.data === 'string'
    ? entry.data
    : ((entry.data && typeof entry.data === 'object' && !Array.isArray(entry.data)) ? sanitizeObject(entry.data) : {});
  
  return {
    id: entry.id,
    trackerId: entry.trackerId,
    data: safeData,
    createdAt: isValidNumber(entry.createdAt) ? entry.createdAt : Date.now(),
    updatedAt: isValidNumber(entry.updatedAt) ? entry.updatedAt : Date.now(),
    ...(isEncrypted ? { _isEncrypted: true } : {}),
  };
}

function validateDatabaseRow(row: any): Record<string, any> | null {
  if (!row || typeof row !== 'object') return null;
  if (!isValidString(row.id)) return null;
  return {
    id: row.id,
    blockId: isValidString(row.blockId) ? row.blockId : '',
    createdAt: isValidNumber(row.createdAt) ? row.createdAt : Date.now(),
    updatedAt: isValidNumber(row.updatedAt) ? row.updatedAt : Date.now(),
  };
}

function validateDatabaseCell(cell: any): Record<string, any> | null {
  if (!cell || typeof cell !== 'object') return null;
  if (!isValidString(cell.id)) return null;
  const isEncrypted = isValidBoolean(cell._isEncrypted) ? cell._isEncrypted : false;
  let safeValue = cell.value !== undefined ? cell.value : null;
  if (!isEncrypted && safeValue !== null) {
    if (typeof safeValue === 'string') {
      safeValue = SecurityService.isEncrypted(safeValue) ? safeValue : sanitize(safeValue);
    } else if (typeof safeValue === 'object') {
      safeValue = sanitizeObject(safeValue);
    }
  }
  return {
    id: cell.id,
    rowId: isValidString(cell.rowId) ? cell.rowId : '',
    propertyId: isValidString(cell.propertyId) ? cell.propertyId : '',
    blockId: isValidString(cell.blockId) ? cell.blockId : '',
    value: safeValue,
    createdAt: isValidNumber(cell.createdAt) ? cell.createdAt : Date.now(),
    updatedAt: isValidNumber(cell.updatedAt) ? cell.updatedAt : Date.now(),
    _isEncrypted: isEncrypted,
  };
}

export interface BackupValidationResult {
  pages: any[];
  blocks: any[];
  databaseRows: any[];
  databaseCells: any[];
  relations: any[];
  trackers: any[];
  entries: any[];
  blobs: any[];
  quarantined: any[];
  _validated: boolean;
}

export function validateBackupData(file: { size: number; name?: string }, data: any): BackupValidationResult {
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`File size exceeds 50MB limit (${Math.round(file.size / 1024 / 1024)}MB)`);
  }

  if (!data || typeof data !== 'object') {
    throw new Error('Invalid backup format: root must be an object.');
  }

  if (data.version !== undefined && data.version !== null && data.version !== '') {
    const ver = Number(data.version);
    if (Number.isNaN(ver) || ver > 2) {
      throw new Error(`Unsupported schema version: ${data.version}. Please upgrade your application.`);
    }
  }

  const MAX_RECORDS = 50000;
  const totalRecords =
    (Array.isArray(data.pages) ? data.pages.length : 0) +
    (Array.isArray(data.blocks) ? data.blocks.length : 0) +
    (Array.isArray(data.databaseRows) ? data.databaseRows.length : 0) +
    (Array.isArray(data.databaseCells) ? data.databaseCells.length : 0) +
    (Array.isArray(data.trackers) ? data.trackers.length : 0) +
    (Array.isArray(data.entries) ? data.entries.length : 0) +
    (Array.isArray(data.blobs) ? data.blobs.length : 0);
  if (totalRecords > MAX_RECORDS) {
    throw new Error(`Payload exceeds maximum record limit of ${MAX_RECORDS}.`);
  }

  const result: BackupValidationResult = {
    pages: [],
    blocks: [],
    databaseRows: [],
    databaseCells: [],
    relations: [],
    trackers: [],
    entries: [],
    blobs: [],
    quarantined: [],
    _validated: false
  };

  if (Array.isArray(data.pages)) {
    for (const p of data.pages) {
      const parsed = validatePage(p);
      if (parsed) result.pages.push(parsed);
      else result.quarantined.push({ type: 'page', raw: p });
    }
  }
  
  if (Array.isArray(data.blocks)) {
    for (const b of data.blocks) {
      const parsed = validateBlock(b);
      if (parsed) result.blocks.push(parsed);
      else result.quarantined.push({ type: 'block', raw: b });
    }
  }

  if (Array.isArray(data.databaseRows)) {
    for (const r of data.databaseRows) {
      const parsed = validateDatabaseRow(r);
      if (parsed) result.databaseRows.push(parsed);
      else result.quarantined.push({ type: 'database_row', raw: r });
    }
  }

  if (Array.isArray(data.databaseCells)) {
    for (const c of data.databaseCells) {
      const parsed = validateDatabaseCell(c);
      if (parsed) result.databaseCells.push(parsed);
      else result.quarantined.push({ type: 'database_cell', raw: c });
    }
  }

  if (Array.isArray(data.trackers)) {
    for (const t of data.trackers) {
      const parsed = validateTracker(t);
      if (parsed) result.trackers.push(parsed);
      else result.quarantined.push({ type: 'tracker', raw: t });
    }
  }

  if (Array.isArray(data.entries)) {
    for (const e of data.entries) {
      const parsed = validateTrackerEntry(e);
      if (parsed) result.entries.push(parsed);
      else result.quarantined.push({ type: 'entry', raw: e });
    }
  }

  if (Array.isArray(data.relations)) {
    for (const rel of data.relations) {
      if (rel && typeof rel.edgeId === 'string' && typeof rel.fromId === 'string' && typeof rel.toId === 'string') {
        result.relations.push({
          edgeId: rel.edgeId,
          fromEntity: isValidString(rel.fromEntity) ? rel.fromEntity : undefined,
          fromId: rel.fromId,
          toEntity: isValidString(rel.toEntity) ? rel.toEntity : undefined,
          toId: rel.toId,
          relationType: isValidString(rel.relationType) ? sanitize(rel.relationType) : 'link',
          metadata: (rel.metadata && typeof rel.metadata === 'object' && !Array.isArray(rel.metadata)) ? sanitizeObject(rel.metadata) : {},
        });
      } else {
        result.quarantined.push({ type: 'relation', raw: rel });
      }
    }
  }

  if (Array.isArray(data.blobs)) {
    for (const b of data.blobs) {
      if (b && typeof b.hash === 'string' && typeof b.base64 === 'string' && b.base64.startsWith('data:')) {
        const isEnc = Boolean(b._isEncrypted && Array.isArray(b.iv) && b.iv.length > 0);
        result.blobs.push({
          hash: b.hash,
          base64: b.base64,
          mimeType: typeof b.mimeType === 'string' ? b.mimeType : 'application/octet-stream',
          size: typeof b.size === 'number' ? b.size : undefined,
          createdAt: typeof b.createdAt === 'number' ? b.createdAt : Date.now(),
          ...(isEnc ? { _isEncrypted: true, iv: b.iv } : {}),
        });
      } else {
        result.quarantined.push({ type: 'blob', raw: b });
      }
    }
  }

  result._validated = true;
  return result;
}
