import type { SearchItem } from '@/types';
// @author ixxxxoooo
/**
 * 最近使用记录 — 供 Launcher「最近使用」展示
 * 持久化到 settings.recent_usage（JSON）
 */
import { emit } from '@tauri-apps/api/event';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { getRecentUsage, setSetting } from '@/services/tauri';
import { logger } from '@/utils/logger';

const MAX_RECENT = 30;
const SHOW_COUNT = 10;

export const useRecentStore = defineStore('recent', () => {
  const items = ref<SearchItem[]>([]);
  const loaded = ref(false);

  /** 前 N 条最近使用 */
  const topRecent = computed(() => items.value.slice(0, SHOW_COUNT));

  /** 从后端加载（已过滤被禁用插件的条目） */
  async function load() {
    if (loaded.value)
      return;
    try {
      const parsed = await getRecentUsage();
      if (Array.isArray(parsed)) {
        items.value = parsed.slice(0, MAX_RECENT);
      }
    }
    catch (e: unknown) {
      logger.warn('recent', '加载最近使用记录失败', e);
      items.value = [];
    }
    finally {
      loaded.value = true;
    }
  }

  /** 持久化 */
  async function persist() {
    try {
      await setSetting('recent_usage', JSON.stringify(items.value));
      // 通知 Rust 托盘刷新「最近使用」子菜单（载荷不携带数据，托盘自行读取）
      await emit('setting-changed', { key: 'recent_usage', value: '' });
    }
    catch (e: unknown) {
      logger.warn('recent', '持久化最近使用记录失败', e);
    }
  }

  /**
   * 记录一次使用（置顶去重）
   * @param item 被激活的搜索项
   */
  async function record(item: SearchItem) {
    if (!item?.id || item.item_type === 'push')
      return;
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
    items.value = [snapshot, ...items.value.filter(x => x.id !== snapshot.id)].slice(0, MAX_RECENT);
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
