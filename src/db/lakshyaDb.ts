import {
  AIConversationMessage,
  AIExplanationCache,
  AppSettings,
  Book,
  DuelMatchRecord,
  LakshyaExportPayload,
  MistakeEntry,
  Question,
  RevisionItem,
  TestSession,
  UserProfile,
} from '../types/lakshya';

const DB_NAME = 'lakshya_offline_db';
const DB_VERSION = 1;

const STORES = {
  books: 'books',
  questions: 'questions',
  sessions: 'sessions',
  mistakes: 'mistakes',
  revisions: 'revisions',
  aiCache: 'aiCache',
  aiChats: 'aiChats',
  duels: 'duels',
  meta: 'meta',
} as const;

export const DEFAULT_PROFILE: UserProfile = {
  name: 'Aspirant',
  email: '',
  authMode: 'guest',
  targetExam: 'GATE',
  examDate: new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10),
  dailyTargetQuestions: 30,
  xp: 0,
  level: 1,
  streakDays: 0,
  lastStudyDate: new Date().toISOString().slice(0, 10),
  onboardingCompleted: false,
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  accent: 'neutral',
  fontScale: 'md',
  language: 'en',
  animationsEnabled: true,
  defaultDurationMin: 30,
  defaultPositiveMarks: 1,
  defaultNegativeMarks: 0.33,
  aiEnabled: true,
  aiConsentGranted: false,
  aiDailyLimit: 25,
  aiUsedToday: 0,
  aiUsageDate: new Date().toISOString().slice(0, 10),
  parsingProfile: 'Standard PYQ',
  autoQrScan: true,
  confidenceThreshold: 65,
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.books)) {
        const s = db.createObjectStore(STORES.books, { keyPath: 'id' });
        s.createIndex('fileHash', 'fileHash', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.questions)) {
        const s = db.createObjectStore(STORES.questions, { keyPath: 'id' });
        s.createIndex('bookId', 'bookId', { unique: false });
        s.createIndex('subject', 'subject', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.sessions)) {
        db.createObjectStore(STORES.sessions, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.mistakes)) {
        const s = db.createObjectStore(STORES.mistakes, { keyPath: 'id' });
        s.createIndex('questionId', 'questionId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.revisions)) {
        db.createObjectStore(STORES.revisions, { keyPath: 'questionId' });
      }
      if (!db.objectStoreNames.contains(STORES.aiCache)) {
        db.createObjectStore(STORES.aiCache, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORES.aiChats)) {
        db.createObjectStore(STORES.aiChats, { keyPath: 'questionId' });
      }
      if (!db.objectStoreNames.contains(STORES.duels)) {
        db.createObjectStore(STORES.duels, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore<T>(storeName: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function putManyInStore<T>(storeName: string, values: T[]): Promise<void> {
  if (values.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const v of values) {
      store.put(v);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function clearStore(storeName: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORES.meta, 'readonly');
    const req = tx.objectStore(STORES.meta).get(key);
    req.onsuccess = () => resolve(req.result ? (req.result.value as T) : fallback);
    req.onerror = () => resolve(fallback);
  });
}

async function setMeta<T>(key: string, value: T): Promise<void> {
  await putInStore(STORES.meta, { key, value });
}

export const lakshyaDb = {
  async loadAll() {
    const [books, questions, sessions, mistakes, revisions, aiCache, duels, profile, settings, bookmarks] =
      await Promise.all([
        getAllFromStore<Book>(STORES.books),
        getAllFromStore<Question>(STORES.questions),
        getAllFromStore<TestSession>(STORES.sessions),
        getAllFromStore<MistakeEntry>(STORES.mistakes),
        getAllFromStore<RevisionItem>(STORES.revisions),
        getAllFromStore<AIExplanationCache>(STORES.aiCache),
        getAllFromStore<DuelMatchRecord>(STORES.duels),
        getMeta<UserProfile>('profile', DEFAULT_PROFILE),
        getMeta<AppSettings>('settings', DEFAULT_SETTINGS),
        getMeta<string[]>('bookmarks', []),
      ]);
    return { books, questions, sessions, mistakes, revisions, aiCache, duels, profile, settings, bookmarks };
  },

  saveBook: (book: Book) => putInStore(STORES.books, book),
  deleteBook: async (bookId: string) => {
    await deleteFromStore(STORES.books, bookId);
    const allQ = await getAllFromStore<Question>(STORES.questions);
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORES.questions, 'readwrite');
      const store = tx.objectStore(STORES.questions);
      for (const q of allQ) {
        if (q.bookId === bookId) store.delete(q.id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  saveQuestion: (q: Question) => putInStore(STORES.questions, q),
  saveQuestions: (qs: Question[]) => putManyInStore(STORES.questions, qs),
  deleteQuestion: (id: string) => deleteFromStore(STORES.questions, id),

  saveSession: (session: TestSession) => putInStore(STORES.sessions, session),
  deleteSession: (id: string) => deleteFromStore(STORES.sessions, id),

  saveMistake: (mistake: MistakeEntry) => putInStore(STORES.mistakes, mistake),
  deleteMistake: (id: string) => deleteFromStore(STORES.mistakes, id),

  saveRevision: (rev: RevisionItem) => putInStore(STORES.revisions, rev),
  saveRevisions: (revs: RevisionItem[]) => putManyInStore(STORES.revisions, revs),

  saveAICache: (item: AIExplanationCache) => putInStore(STORES.aiCache, item),
  clearAICache: () => clearStore(STORES.aiCache),

  async getAIChat(questionId: string): Promise<AIConversationMessage[]> {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORES.aiChats, 'readonly');
      const req = tx.objectStore(STORES.aiChats).get(questionId);
      req.onsuccess = () => resolve(req.result?.messages || []);
      req.onerror = () => resolve([]);
    });
  },
  saveAIChat: (questionId: string, messages: AIConversationMessage[]) =>
    putInStore(STORES.aiChats, { questionId, messages }),

  saveDuel: (duel: DuelMatchRecord) => putInStore(STORES.duels, duel),

  saveProfile: (profile: UserProfile) => setMeta('profile', profile),
  saveSettings: (settings: AppSettings) => setMeta('settings', settings),
  saveBookmarks: (bookmarks: string[]) => setMeta('bookmarks', bookmarks),

  async exportBackup(): Promise<LakshyaExportPayload> {
    const data = await this.loadAll();
    return {
      version: 1,
      exportedAt: Date.now(),
      profile: data.profile,
      settings: data.settings,
      books: data.books,
      questions: data.questions,
      sessions: data.sessions,
      mistakes: data.mistakes,
      bookmarks: data.bookmarks,
      revisions: data.revisions,
      duels: data.duels,
    };
  },

  async importBackup(payload: LakshyaExportPayload): Promise<void> {
    if (!payload || !Array.isArray(payload.books) || !Array.isArray(payload.questions)) {
      throw new Error('Invalid LAKSHYA backup file format.');
    }
    await Promise.all([
      putManyInStore(STORES.books, payload.books),
      putManyInStore(STORES.questions, payload.questions),
      putManyInStore(STORES.sessions, payload.sessions || []),
      putManyInStore(STORES.mistakes, payload.mistakes || []),
      putManyInStore(STORES.revisions, payload.revisions || []),
      putManyInStore(STORES.duels, payload.duels || []),
      payload.profile ? setMeta('profile', payload.profile) : Promise.resolve(),
      payload.settings ? setMeta('settings', payload.settings) : Promise.resolve(),
      Array.isArray(payload.bookmarks) ? setMeta('bookmarks', payload.bookmarks) : Promise.resolve(),
    ]);
  },

  async clearAllLocalData(): Promise<void> {
    await Promise.all([
      clearStore(STORES.books),
      clearStore(STORES.questions),
      clearStore(STORES.sessions),
      clearStore(STORES.mistakes),
      clearStore(STORES.revisions),
      clearStore(STORES.aiCache),
      clearStore(STORES.aiChats),
      clearStore(STORES.duels),
      clearStore(STORES.meta),
    ]);
  },
};
