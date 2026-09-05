// @author ygw
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useSearchStore } from '../search';

/** Mock Tauri search 接口 */
vi.mock('@/services/tauri', () => ({
  searchItems: vi.fn().mockResolvedValue([
    {
      id: 'json-formatter',
      title: 'JSON Formatter',
      subtitle: 'JSON 格式化',
      icon: 'braces',
      item_type: 'plugin',
      keywords: ['json'],
      score: 100,
      plugin_id: 'json-formatter',
    },
  ]),
}));

describe('useSearchStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  /** 测试初始状态 */
  it('初始状态应正确', () => {
    const store = useSearchStore();

    expect(store.query).toBe('');
    expect(store.results).toEqual([]);
    expect(store.selectedIndex).toBe(0);
    expect(store.isLoading).toBe(false);
  });

  /** 测试 query 更新 */
  it('更新 query 应触发搜索', async () => {
    const { searchItems } = await import('@/services/tauri');
    const store = useSearchStore();

    store.query = 'json';

    // 等待防抖
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(searchItems).toHaveBeenCalledWith('json');
    expect(store.results).toHaveLength(1);
    expect(store.results[0].id).toBe('json-formatter');
  });

  /** 测试 selectNext */
  it('selectNext 应选中下一项', () => {
    const store = useSearchStore();
    store.results = [
      { id: 'a', title: 'A', subtitle: '', icon: '', item_type: 'plugin', keywords: [], score: 0, plugin_id: 'a' },
      { id: 'b', title: 'B', subtitle: '', icon: '', item_type: 'plugin', keywords: [], score: 0, plugin_id: 'b' },
    ];

    store.selectNext();
    expect(store.selectedIndex).toBe(1);

    store.selectNext();
    expect(store.selectedIndex).toBe(1);
  });

  /** 测试 selectPrev */
  it('selectPrev 应选中上一项', () => {
    const store = useSearchStore();
    store.results = [
      { id: 'a', title: 'A', subtitle: '', icon: '', item_type: 'plugin', keywords: [], score: 0, plugin_id: 'a' },
      { id: 'b', title: 'B', subtitle: '', icon: '', item_type: 'plugin', keywords: [], score: 0, plugin_id: 'b' },
    ];
    store.selectedIndex = 1;

    store.selectPrev();
    expect(store.selectedIndex).toBe(0);

    store.selectPrev();
    expect(store.selectedIndex).toBe(0);
  });

  /** 测试 clearSearch */
  it('clearSearch 应重置搜索状态', () => {
    const store = useSearchStore();
    store.query = 'test';
    store.results = [
      { id: 'a', title: 'A', subtitle: '', icon: '', item_type: 'plugin', keywords: [], score: 0, plugin_id: 'a' },
    ];
    store.selectedIndex = 1;

    store.clearSearch();

    expect(store.query).toBe('');
    expect(store.results).toEqual([]);
    expect(store.selectedIndex).toBe(0);
  });
});
