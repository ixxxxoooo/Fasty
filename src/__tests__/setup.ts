// @author ixxxxoooo
/* eslint-disable ts/no-explicit-any -- 测试 setup 文件中 mock 数据允许使用 any */
/**
 * Vitest 全局 setup —— 修复 Node.js 22+ 与 jsdom 的 localStorage 兼容问题。
 *
 * Node.js 22+ 在 globalThis 上定义了实验性 localStorage getter，
 * 未指定 --localstorage-file 时返回 undefined，遮蔽了 jsdom 在 window 上
 * 注入的完整 Web Storage 实现。此 setup 强制用内存 polyfill 覆盖。
 */

// 如果 localStorage 不可用，提供一个内存实现
if (typeof globalThis.localStorage === 'undefined' || globalThis.localStorage === null) {
  class MemoryStorage implements Storage {
    private store = new Map<string, string>();
    get length() {
      return this.store.size;
    }

    clear() {
      this.store.clear();
    }

    getItem(key: string) {
      return this.store.get(key) ?? null;
    }

    key(index: number) {
      return [...this.store.keys()][index] ?? null;
    }

    removeItem(key: string) {
      this.store.delete(key);
    }

    setItem(key: string, value: string) {
      this.store.set(key, String(value));
    }

    [Symbol.iterator]() {
      return this.store.keys();
    }

    [key: string]: any;
  }

  try {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new MemoryStorage(),
      writable: true,
      configurable: true,
    });
  }
  catch {
    (globalThis as any).localStorage = new MemoryStorage();
  }
}

if (typeof globalThis.sessionStorage === 'undefined' || globalThis.sessionStorage === null) {
  // sessionStorage 复用同样的内存实现
  class MemoryStorage implements Storage {
    private store = new Map<string, string>();
    get length() {
      return this.store.size;
    }

    clear() {
      this.store.clear();
    }

    getItem(key: string) {
      return this.store.get(key) ?? null;
    }

    key(index: number) {
      return [...this.store.keys()][index] ?? null;
    }

    removeItem(key: string) {
      this.store.delete(key);
    }

    setItem(key: string, value: string) {
      this.store.set(key, String(value));
    }

    [Symbol.iterator]() {
      return this.store.keys();
    }

    [key: string]: any;
  }

  try {
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: new MemoryStorage(),
      writable: true,
      configurable: true,
    });
  }
  catch {
    (globalThis as any).sessionStorage = new MemoryStorage();
  }
}
