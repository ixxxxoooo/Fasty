import { invoke } from '@tauri-apps/api/core';
// @author ixxxxoooo
/**
 * 插件数据持久化 composable
 *
 * 提供 pluginData 的自动持久化能力：
 * - mount 时从 SQLite plugin_data 表加载数据
 * - 数据变化时自动防抖保存到 DB
 * - 使用 plugin_id + 'data' 作为 key
 *
 * @param pluginId 插件 ID
 * @param pluginData reactive 对象（PluginView 提供）
 */
import { onUnmounted, watch } from 'vue';
import { logger } from '@/utils/logger';

/** 保存防抖时间（毫秒） */
const SAVE_DEBOUNCE_MS = 500;

/**
 * 从 DB 加载插件数据到 pluginData 对象
 * @param pluginId 插件 ID
 * @param pluginData reactive 数据容器
 */
export async function loadPluginData(pluginId: string, pluginData: Record<string, unknown>): Promise<void> {
  if (!pluginId)
    return;
  try {
    const raw = await invoke<string | null>('db_get', { pluginId, key: 'data' });
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      Object.assign(pluginData, parsed);
      logger.debug('pluginStorage', `已加载插件 ${pluginId} 数据`);
    }
  }
  catch (e) {
    logger.error('pluginStorage', `加载插件 ${pluginId} 数据失败`, e);
  }
}

/**
 * 自动保存 pluginData 变化到 DB（防抖）
 * @param pluginId 插件 ID
 * @param pluginData reactive 数据容器
 */
export function usePluginAutoSave(pluginId: () => string, pluginData: Record<string, unknown>): void {
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** 是否已完成初始化加载（避免加载时触发 save） */
  let initialized = false;

  /**
   * 标记初始化完成，开启自动保存
   */
  function markInitialized() {
    initialized = true;
  }

  /** 防抖保存 */
  function scheduleSave() {
    if (!initialized)
      return;
    if (saveTimer)
      clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const id = pluginId();
      if (!id)
        return;
      try {
        const json = JSON.stringify(pluginData);
        await invoke('db_put', { pluginId: id, key: 'data', value: json });
        logger.debug('pluginStorage', `已保存插件 ${id} 数据 (${json.length} bytes)`);
      }
      catch (e) {
        logger.error('pluginStorage', `保存插件 ${id} 数据失败`, e);
      }
    }, SAVE_DEBOUNCE_MS);
  }

  watch(() => pluginData, scheduleSave, { deep: true });

  onUnmounted(() => {
    if (saveTimer)
      clearTimeout(saveTimer);
    // 组件卸载前立即保存（不再防抖）
    const id = pluginId();
    if (id && initialized && Object.keys(pluginData).length > 0) {
      const json = JSON.stringify(pluginData);
      void invoke('db_put', { pluginId: id, key: 'data', value: json }).catch(() => {});
    }
  });

  // 返回初始化标记函数，供外部调用
  // 使用 nextTick 延迟标记，确保加载的数据不会立即触发保存
  setTimeout(markInitialized, 100);
}
