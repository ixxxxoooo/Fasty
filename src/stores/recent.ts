// @author ixxxxoooo
/**
 * 最近使用记录 — 供 Launcher「最近使用」展示
 * 持久化到 settings.recent_usage（JSON）
 */
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { setSetting, getAllSettings } from '@/services/tauri';
import type { SearchItem } from '@/types';

const MAX_RECENT = 30;
const SHOW_COUNT = 10;

export const useRecentStore = defineStore('recent', () => {
  const items = ref<SearchItem[]>([]);
  const loaded = ref(false);

  /** 前 N 条最近使用 */
  const topRecent = computed(() => items.value.slice(0, SHOW_COUNT));

  /** 从设置加载 */
  async function load() {
    if (loaded.value) return;
    try {
      const all = await getAllSettings();
      const row = all.find((s) => s.key === 'recent_usage');
      if (row?.value) {
        const parsed = JSON.parse(row.value) as SearchItem[];
        if (Array.isArray(parsed)) {
          items.value = parsed.slice(0, MAX_RECENT);
        }
      }
    } catch {
      items.value = [];
    } finally {
      loaded.value = true;
    }
  }

  /** 持久化 */
  async function persist() {
    try {
      await setSetting('recent_usage', JSON.stringify(items.value));
    } catch {
      // 忽略
    }
  }

  /**
   * 记录一次使用（置顶去重）
   * @param item 被激活的搜索项
   */
  async function record(item: SearchItem) {
    if (!item?.id || item.item_type === 'push') return;
    const snapshot: SearchItem = {
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      icon: item.icon,
      item_type: item.item_type,
      keywords: item.keywords || [],
      score: 0,
      plugin_id: item.plugin_id,
    };
    items.value = [
      snapshot,
      ...items.value.filter((x) => x.id !== snapshot.id),
    ].slice(0, MAX_RECENT);
    await persist();
  }

  return {
    items,
    topRecent,
    loaded,
    load,
    record,
  };
});
