import { db } from '../db/database';
import { SecurityService } from './securityService';
import { batchDecrypt } from './cryptoWorker';
import {
  workerComputeKnowledgeVelocity,
  workerScoreNextActions,
  workerScoreForgetting
} from '../core/transformWorker';

interface IntelligenceCache {
  nextActions: any[] | null;
  nextActionsTimestamp: number;
  nextActionsKeyed: boolean | null;
  forgetting: any | null;
  forgettingTimestamp: number;
  forgettingKeyed: boolean | null;
  weeklyFocus: any | null;
  weeklyFocusTimestamp: number;
  weeklyFocusKeyed: boolean | null;
  knowledgeVelocity: any | null;
  velocityTimestamp: number;
}

let _intelligenceCache: IntelligenceCache = {
  nextActions: null,
  nextActionsTimestamp: 0,
  nextActionsKeyed: null,
  forgetting: null,
  forgettingTimestamp: 0,
  forgettingKeyed: null,
  weeklyFocus: null,
  weeklyFocusTimestamp: 0,
  weeklyFocusKeyed: null,
  knowledgeVelocity: null,
  velocityTimestamp: 0,
};
const CACHE_TTL = 30000;

export class IntelligenceService {
  static invalidateCache(): void {
    _intelligenceCache = {
      nextActions: null,
      nextActionsTimestamp: 0,
      nextActionsKeyed: null,
      forgetting: null,
      forgettingTimestamp: 0,
      forgettingKeyed: null,
      weeklyFocus: null,
      weeklyFocusTimestamp: 0,
      weeklyFocusKeyed: null,
      knowledgeVelocity: null,
      velocityTimestamp: 0,
    };
  }

  static async getNextActions(key: CryptoKey | null): Promise<any[]> {
    const now = Date.now();
    const isKeyed = Boolean(key);
    if (
      _intelligenceCache.nextActions &&
      _intelligenceCache.nextActionsKeyed === isKeyed &&
      (now - _intelligenceCache.nextActionsTimestamp < CACHE_TTL)
    ) {
      return _intelligenceCache.nextActions;
    }

    const todosAll = await db.blocks
      .where('type')
      .equals('todo')
      .toArray();
    todosAll.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    const decryptTodo = async (todo: any, k: CryptoKey | null) => {
      let props = todo.properties || {};
      let content = todo.content || '';
      if (k && todo._isEncrypted) {
        try {
          if (typeof props === 'string') props = JSON.parse((await SecurityService.decrypt(props, k)) || '{}');
          if (typeof content === 'string') content = (await SecurityService.decrypt(content, k)) || '';
        } catch {
          props = {};
          content = 'Encrypted...';
        }
      }
      return { ...todo, properties: props, content };
    };

    const decrypted = key
      ? await batchDecrypt(todosAll.slice(0, 60), key, decryptTodo, 15)
      : todosAll.filter(t => !t.properties?.checked).slice(0, 30);
    const activeTodos = decrypted.filter(t => !t.properties?.checked).slice(0, 30);
    const result = await workerScoreNextActions(activeTodos);

    _intelligenceCache.nextActions = result;
    _intelligenceCache.nextActionsTimestamp = now;
    _intelligenceCache.nextActionsKeyed = isKeyed;
    return result;
  }

  static async getForgetting(key: CryptoKey | null): Promise<any> {
    const now = Date.now();
    const isKeyed = Boolean(key);
    if (
      _intelligenceCache.forgetting &&
      _intelligenceCache.forgettingKeyed === isKeyed &&
      (now - _intelligenceCache.forgettingTimestamp < CACHE_TTL)
    ) {
      return _intelligenceCache.forgetting;
    }

    const weekAgo = now - (7 * 24 * 60 * 60 * 1000);

    const stalePages = await db.pages
      .filter(p => !p.isArchived && !p.isDatabaseRow && ((p.lastViewedAt || p.updatedAt) ?? 0) < weekAgo)
      .limit(10)
      .toArray();

    const decryptPage = async (page: any, k: CryptoKey | null) => {
      let title = page.title || '';
      if (k && page._isEncrypted) {
        try {
          title = (await SecurityService.decrypt(title, k)) || '';
        } catch {
          title = 'Encrypted...';
        }
      }
      return { ...page, title };
    };

    const decryptedPages = key ? await batchDecrypt(stalePages, key, decryptPage, 10) : stalePages;

    const twoWeeksAgo = now - (14 * 24 * 60 * 60 * 1000);
    const abandonedTodosRaw = await db.blocks
      .where('type')
      .equals('todo')
      .and(b => b.updatedAt < twoWeeksAgo)
      .limit(20)
      .toArray();

    const decryptTodo = async (todo: any, k: CryptoKey | null) => {
      let props = todo.properties || {};
      let content = todo.content || '';
      if (k && todo._isEncrypted) {
        try {
          if (typeof props === 'string') props = JSON.parse((await SecurityService.decrypt(props, k)) || '{}');
          if (typeof content === 'string') content = (await SecurityService.decrypt(content, k)) || '';
        } catch {
          props = {};
          content = 'Encrypted...';
        }
      }
      return { ...todo, properties: props, content };
    };

    const decryptedTodos = key ? await batchDecrypt(abandonedTodosRaw, key, decryptTodo, 10) : abandonedTodosRaw;
    const result = await workerScoreForgetting(decryptedPages, decryptedTodos);

    _intelligenceCache.forgetting = result;
    _intelligenceCache.forgettingTimestamp = now;
    _intelligenceCache.forgettingKeyed = isKeyed;
    return result;
  }

  static async getWeeklyFocus(key: CryptoKey | null): Promise<any> {
    const now = Date.now();
    const isKeyed = Boolean(key);
    if (
      _intelligenceCache.weeklyFocus &&
      _intelligenceCache.weeklyFocusKeyed === isKeyed &&
      (now - _intelligenceCache.weeklyFocusTimestamp < CACHE_TTL)
    ) {
      return _intelligenceCache.weeklyFocus;
    }

    const weekAgo = now - (7 * 24 * 60 * 60 * 1000);

    const recentPages = await db.pages
      .where('updatedAt')
      .above(weekAgo)
      .filter(p => !p.isArchived && !p.isDatabaseRow)
      .toArray();

    const recentEntries = await db.tracker_entries
      .where('createdAt')
      .above(weekAgo)
      .toArray();

    const decryptPage = async (page: any, k: CryptoKey | null) => {
      let title = page.title || '';
      if (k && page._isEncrypted) {
        try {
          title = (await SecurityService.decrypt(title, k)) || '';
        } catch {
          title = 'Encrypted...';
        }
      }
      return { ...page, title };
    };

    const decryptedPages = key ? await batchDecrypt(recentPages, key, decryptPage, 10) : recentPages;
    
    const trackers = await db.trackers.toArray();
    const trackerStats = trackers.map(t => {
      const count = recentEntries.filter(e => e.trackerId === t.id).length;
      return { ...t, count };
    }).filter(t => t.count > 0);

    const result = {
      activePages: decryptedPages.length,
      trackerStats,
      topPages: decryptedPages.slice(0, 5)
    };
    _intelligenceCache.weeklyFocus = result;
    _intelligenceCache.weeklyFocusTimestamp = now;
    _intelligenceCache.weeklyFocusKeyed = isKeyed;
    return result;
  }

  static async getKnowledgeVelocity(): Promise<any> {
    const now = Date.now();
    if (_intelligenceCache.knowledgeVelocity && (now - _intelligenceCache.velocityTimestamp < CACHE_TTL)) {
      return _intelligenceCache.knowledgeVelocity;
    }

    const dayAgo = now - (24 * 60 * 60 * 1000);
    const weekAgo = now - (7 * 24 * 60 * 60 * 1000);

    const [dayBlocks, weekBlocks, totalBlocks, totalRelations] = await Promise.all([
      db.blocks.where('updatedAt').above(dayAgo).count(),
      db.blocks.where('updatedAt').above(weekAgo).count(),
      db.blocks.count(),
      db.relations.count()
    ]);

    const weeklyBlocks = await db.blocks.where('updatedAt').above(weekAgo).limit(100).toArray();
    const weeklyTimestamps = weeklyBlocks.map(b => b.updatedAt);

    const result = await workerComputeKnowledgeVelocity({
      dayBlocks,
      weekBlocks,
      totalBlocks,
      totalRelations,
      weeklyTimestamps,
      now
    });
    _intelligenceCache.knowledgeVelocity = result;
    _intelligenceCache.velocityTimestamp = now;
    return result;
  }
}
