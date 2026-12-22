/**
 * Deterministic ID Generator for Notion Importer
 * 
 * Generates reproducible, collision-resistant 21-character IDs for all
 * imported entities (pages, databases, rows, blocks, assets).
 * 
 * Complies with Maniac's 21-character ID schema without requiring schema changes.
 */

import { IMPORT_CONSTANTS } from '../model/types.js';

/**
 * Pure JavaScript synchronous SHA-256 implementation
 * Guarantees consistent hashing in both browser and Node/Vitest environments.
 * @param {string} ascii
 * @returns {string} 64-char hex string
 */
export function sha256(ascii) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let lengthProperty = 'length';
  let i, j; // Used as counter across the whole file
  let result = '';

  const words = [];

  // Initial hash values: first 32 bits of the fractional parts of the square roots of the first 8 primes
  let hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ];

  // First 32 bits of the fractional parts of the cube roots of the first 64 primes 2..311
  const k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  let isCandidatePrime = 2;
  // Convert UTF-8/ascii to 32-bit words, then compute bit length from UTF-8 bytes
  const utf8 = unescape(encodeURIComponent(ascii));
  const utf8BitLength = utf8[lengthProperty] * 8;
  for (i = 0; i < utf8[lengthProperty]; i++) {
    const charCode = utf8.charCodeAt(i);
    words[i >> 2] |= charCode << (24 - (i % 4) * 8);
  }

  // Padding
  words[utf8BitLength >> 5] |= 0x80 << (24 - (utf8BitLength % 32));
  words[(((utf8BitLength + 64) >> 9) << 4) + 15] = utf8BitLength;

  const w = new Array(64);

  for (i = 0; i < words[lengthProperty]; i += 16) {
    const oldHash = hash.slice(0);

    for (j = 0; j < 64; j++) {
      if (j < 16) {
        w[j] = words[i + j] | 0;
      } else {
        const gamma0 = rightRotate(w[j - 15], 7) ^ rightRotate(w[j - 15], 18) ^ (w[j - 15] >>> 3);
        const gamma1 = rightRotate(w[j - 2], 17) ^ rightRotate(w[j - 2], 19) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + gamma0 + w[j - 7] + gamma1) | 0;
      }

      const s1 = rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25);
      const ch = (hash[4] & hash[5]) ^ (~hash[4] & hash[6]);
      const temp1 = (hash[7] + s1 + ch + k[j] + w[j]) | 0;
      const s0 = rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22);
      const maj = (hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2]);
      const temp2 = (s0 + maj) | 0;

      hash[7] = hash[6];
      hash[6] = hash[5];
      hash[5] = hash[4];
      hash[4] = (hash[3] + temp1) | 0;
      hash[3] = hash[2];
      hash[2] = hash[1];
      hash[1] = hash[0];
      hash[0] = (temp1 + temp2) | 0;
    }

    for (j = 0; j < 8; j++) {
      hash[j] = (hash[j] + oldHash[j]) | 0;
    }
  }

  for (i = 0; i < 8; i++) {
    for (j = 3; j >= 0; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }

  return result;
}

/**
 * Truncates and encodes a hash to produce an exact target length string.
 * @param {string} inputString
 * @param {number} targetLength
 * @returns {string}
 */
function hashToFixedLength(inputString, targetLength) {
  const hex = sha256(inputString);
  // Take first 16 bytes (32 hex characters) and slice as needed
  return hex.substring(0, targetLength);
}

/**
 * Generates a deterministic 21-character Maniac Page ID
 * Prefix: 'ni-p-' (5 chars) + 16 chars hash = 21 chars
 * @param {string} notionUUID - Canonical Notion UUID or path fingerprint
 * @returns {string}
 */
export function generatePageId(notionUUID) {
  if (!notionUUID) throw new Error('generatePageId requires notionUUID');
  const clean = String(notionUUID).trim().toLowerCase();
  const hashPart = hashToFixedLength(`page:${clean}`, 16);
  return `${IMPORT_CONSTANTS.PAGE_ID_PREFIX}${hashPart}`;
}

/**
 * Generates a deterministic 21-character Maniac Database Block ID
 * Prefix: 'ni-d-' (5 chars) + 16 chars hash = 21 chars
 * @param {string} notionUUID - Canonical Notion database UUID or title fingerprint
 * @returns {string}
 */
export function generateDatabaseId(notionUUID) {
  if (!notionUUID) throw new Error('generateDatabaseId requires notionUUID');
  const clean = String(notionUUID).trim().toLowerCase();
  const hashPart = hashToFixedLength(`db:${clean}`, 16);
  return `${IMPORT_CONSTANTS.DATABASE_ID_PREFIX}${hashPart}`;
}

/**
 * Generates a deterministic 21-character Maniac Database Row ID
 * Prefix: 'ni-r-' (5 chars) + 16 chars hash = 21 chars
 * 
 * Uses database UUID + row index + title/content fingerprint for multi-tier matching.
 * 
 * @param {string} databaseNotionUUID
 * @param {number} rowIndex
 * @param {string} [rowFingerprint='']
 * @returns {string}
 */
export function generateRowId(databaseNotionUUID, rowIndex, rowFingerprint = '') {
  if (!databaseNotionUUID && databaseNotionUUID !== 0) {
    throw new Error('generateRowId requires databaseNotionUUID');
  }
  const cleanDb = String(databaseNotionUUID).toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const cleanFingerprint = String(rowFingerprint).trim().toLowerCase();
  const seed = `row:${cleanDb}:${rowIndex}:${cleanFingerprint}`;
  const hashPart = hashToFixedLength(seed, 16);
  return `${IMPORT_CONSTANTS.ROW_ID_PREFIX}${hashPart}`;
}

/**
 * Generates a deterministic 21-character Maniac Block ID
 * Prefix: 'ni-b-' (5 chars) + 16 chars hash = 21 chars
 * 
 * @param {string} pageIdOrUUID
 * @param {number} blockIndex
 * @param {string} [type='']
 * @returns {string}
 */
export function generateBlockId(pageIdOrUUID, blockIndex, type = '') {
  if (!pageIdOrUUID) throw new Error('generateBlockId requires pageIdOrUUID');
  const cleanPage = String(pageIdOrUUID).toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const seed = `block:${cleanPage}:${blockIndex}:${type}`;
  const hashPart = hashToFixedLength(seed, 16);
  return `${IMPORT_CONSTANTS.BLOCK_ID_PREFIX}${hashPart}`;
}

/**
 * Generates a deterministic 21-character Maniac Asset ID
 * Prefix: 'ni-a-' (5 chars) + 16 chars hash = 21 chars
 * 
 * @param {string} assetHashOrPath - SHA-256 hash of binary or canonical file path
 * @returns {string}
 */
export function generateAssetId(assetHashOrPath) {
  if (!assetHashOrPath) throw new Error('generateAssetId requires assetHashOrPath');
  const clean = String(assetHashOrPath).toLowerCase();
  const hashPart = hashToFixedLength(`asset:${clean}`, 16);
  return `${IMPORT_CONSTANTS.ASSET_ID_PREFIX}${hashPart}`;
}

/**
 * Generates an export fingerprint from archive metadata
 * @param {string[]} fileList
 * @returns {string}
 */
export function generateExportId(fileList = []) {
  const sorted = [...fileList].sort().join('|');
  return hashToFixedLength(sorted, 16);
}
