import { createPinia, setActivePinia } from 'pinia';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useRecentStore } from '../recent';

vi.mock('@/services/tauri', () => ({
  getRecentUsage: vi.fn(),
  setSetting: vi.fn().mockResolvedValue(undefined),
}));

function mockItem(id: string) {
  return {
    id,
    title: id,
    subtitle: '',
    icon: 'plugin',
    item_type: 'plugin' as const,
    keywords: [],
    score: 0,
    plugin_id: id,
  };
}

describe('useRecentStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it('初始状态应为空列表', () => {
    const store = useRecentStore();

    expect(store.items).toEqual([]);
    expect(store.topRecent).toEqual([]);
    expect(store.loaded).toBe(false);
  });

  it('load 应从后端加载最近使用记录', async () => {
    const { getRecentUsage } = await import('@/services/tauri');
    (getRecentUsage as ReturnType<typeof vi.fn>).mockResolvedValue([mockItem('a'), mockItem('b')]);

    const store = useRecentStore();
    await store.load();

    expect(getRecentUsage).toHaveBeenCalledTimes(1);
    expect(store.items).toHaveLength(2);
    expect(store.loaded).toBe(true);
  });

  it('record 应置顶去重并限制最多 30 条', async () => {
    const store = useRecentStore();
    store.items = Array.from({ length: 30 }, (_, i) => mockItem(`item-${i}`));

    await store.record(mockItem('new-item'));

    expect(store.items[0].id).toBe('new-item');
    expect(store.items).toHaveLength(30);
    expect(store.items.some((x) => x.id === 'item-29')).toBe(false);
  });

  it('record 重复项应移到顶部', async () => {
    const store = useRecentStore();
    store.items = [mockItem('a'), mockItem('b'), mockItem('c')];

    await store.record(mockItem('b'));

    expect(store.items[0].id).toBe('b');
    expect(store.items).toHaveLength(3);
  });

  it('topRecent 最多返回 10 条', () => {
    const store = useRecentStore();
    store.items = Array.from({ length: 15 }, (_, i) => mockItem(`item-${i}`));

    expect(store.topRecent).toHaveLength(10);
    expect(store.topRecent[0].id).toBe('item-0');
  });
});
