// @author ixxxxoooo
/**
 * 小说章节正文 IndexedDB 缓存存储系统
 *
 * 采用 IndexedDB 存储大文本正文（key: `${bookId}:${chapterIndex}`），
 * 避免数百万字挤占 SQLite 单行 JSON 导致的序列化卡顿与内存激增。
 */

import { logger } from '@/utils/logger';

const DB_NAME = 'fasty_novel_cache';
const DB_VERSION = 1;
const STORE_NAME = 'chapters';

let dbInstance: IDBDatabase | null = null;
const memoryFallback = new Map<string, string>();

/** 打开或获取 IndexedDB 实例 */
function getDb(): Promise<IDBDatabase> {
  if (dbInstance) {
    return Promise.resolve(dbInstance);
  }

  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not supported in current environment'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = (event) => {
      dbInstance = (event.target as IDBOpenDBRequest).result;
      resolve(dbInstance);
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}

/**
 * 保存章节正文
 * @param bookId 书籍 ID
 * @param chapterIndex 章节序号
 * @param content 正文字符串
 */
export async function saveChapterContent(bookId: string, chapterIndex: number, content: string): Promise<void> {
  const key = `${bookId}:${chapterIndex}`;
  try {
    const db = await getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(content, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }
  catch (e: unknown) {
    logger.debug('novel-reader', 'IndexedDB 保存章节失败，降级内存存储', e);
    memoryFallback.set(key, content);
  }
}

/**
 * 获取章节正文
 * @param bookId 书籍 ID
 * @param chapterIndex 章节序号
 */
export async function getChapterContent(bookId: string, chapterIndex: number): Promise<string | null> {
  const key = `${bookId}:${chapterIndex}`;
  try {
    const db = await getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as string) || null);
      req.onerror = () => reject(req.error);
    });
  }
  catch (e: unknown) {
    logger.debug('novel-reader', 'IndexedDB 读取章节失败，降级内存存储', e);
    return memoryFallback.get(key) || null;
  }
}

/**
 * 批量保存整本书的章节正文（如导入本地 TXT 或全本下载时）
 */
export async function batchSaveChapters(bookId: string, chapters: { index: number, content: string }[]): Promise<void> {
  try {
    const db = await getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const item of chapters) {
        store.put(item.content, `${bookId}:${item.index}`);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  catch (e: unknown) {
    logger.debug('novel-reader', 'IndexedDB 批量保存失败，降级内存存储', e);
    for (const item of chapters) {
      memoryFallback.set(`${bookId}:${item.index}`, item.content);
    }
  }
}

/**
 * 删除整本书的所有缓存章节
 * @param bookId 书籍 ID
 */
export async function deleteBookChapters(bookId: string): Promise<void> {
  const prefix = `${bookId}:`;
  try {
    const db = await getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
        if (cursor) {
          const key = String(cursor.key);
          if (key.startsWith(prefix)) {
            cursor.delete();
          }
          cursor.continue();
        }
        else {
          resolve();
        }
      };
      req.onerror = () => reject(req.error);
    });
  }
  catch (e: unknown) {
    logger.debug('novel-reader', 'IndexedDB 删除书籍章节失败，降级内存存储', e);
    for (const key of Array.from(memoryFallback.keys())) {
      if (key.startsWith(prefix)) {
        memoryFallback.delete(key);
      }
    }
  }
}
