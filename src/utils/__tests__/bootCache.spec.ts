// @author ixxxxoooo
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  readBootUiCache,
  writeBootUiCache,
  readCachedDefaultItems,
  writeCachedDefaultItems,
} from '../bootCache';

describe('bootCache', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('读写主题/语言/紧凑模式缓存', () => {
    writeBootUiCache({ theme: 'dark', language: 'en-US', compactMode: true });
    const cache = readBootUiCache();
    expect(cache.theme).toBe('dark');
    expect(cache.language).toBe('en-US');
    expect(cache.compactMode).toBe(true);
  });

  it('忽略非法主题值', () => {
    localStorage.setItem('fasty-boot-theme', 'neon');
    expect(readBootUiCache().theme).toBeUndefined();
  });

  it('读写默认插件列表缓存', () => {
    const items = [
      {
        id: 'json-formatter',
        title: 'JSON',
        subtitle: '',
        icon: 'code',
        item_type: 'plugin' as const,
        keywords: [],
        score: 0,
        plugin_id: 'json-formatter',
      },
    ];
    writeCachedDefaultItems(items);
    expect(readCachedDefaultItems()?.[0]?.id).toBe('json-formatter');
  });
});
