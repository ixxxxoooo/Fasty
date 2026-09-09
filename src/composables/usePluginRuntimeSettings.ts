// @author ixxxxoooo
/**
 * 插件运行时设置 composable — 管理每个插件的用户级行为设置
 *
 * 存储到 SQLite settings 表，key 格式：plugin_rt:{pluginId}:{settingName}
 * 复用已有的 get_setting / set_setting Tauri 命令
 */

import type { Ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { ref, watch } from 'vue';
import { logger } from '@/utils/logger';

/** 插件运行时设置键名 */
export type PluginRtKey = 'auto_detach' | 'exit_kill' | 'auto_start' | 'allow_push';

/** 所有支持的设置项及默认值 */
const DEFAULTS: Record<PluginRtKey, boolean> = {
  auto_detach: false,
  exit_kill: false,
  auto_start: false,
  allow_push: true,
};

/**
 * 生成 settings 表的完整 key
 * @param pluginId 插件 ID
 * @param key 设置项名称
 */
function settingsKey(pluginId: string, key: PluginRtKey): string {
  return `plugin_rt:${pluginId}:${key}`;
}

/**
 * 读取单个插件运行时设置
 * @param pluginId 插件 ID
 * @param key 设置项名称
 * @returns 设置值，未设置时返回默认值
 */
export async function getPluginRtSetting(pluginId: string, key: PluginRtKey): Promise<boolean> {
  try {
    const val = await invoke<string | null>('get_setting', { key: settingsKey(pluginId, key) });
    if (val === null || val === undefined)
      return DEFAULTS[key];
    return val === 'true';
  }
  catch (e: unknown) {
    logger.debug('pluginRtSettings', `读取插件运行时设置失败: ${pluginId}/${key}`, e);
    return DEFAULTS[key];
  }
}

/**
 * 写入单个插件运行时设置
 * @param pluginId 插件 ID
 * @param key 设置项名称
 * @param value 设置值
 */
export async function setPluginRtSetting(pluginId: string, key: PluginRtKey, value: boolean): Promise<void> {
  await invoke('set_setting', {
    key: settingsKey(pluginId, key),
    value: String(value),
  });
}

/**
 * 插件运行时设置 composable
 *
 * 提供 4 个响应式 ref + 加载/切换方法，供 PluginView 菜单使用
 * @param pluginId 响应式插件 ID
 */
export function usePluginRuntimeSettings(pluginId: Ref<string>) {
  /** 自动分离为独立窗口 */
  const autoDetach = ref(DEFAULTS.auto_detach);
  /** 退出到后台立即结束运行 */
  const exitKill = ref(DEFAULTS.exit_kill);
  /** 跟随主程序同时启动运行 */
  const autoStart = ref(DEFAULTS.auto_start);
  /** 允许推送内容到搜索框 */
  const allowPush = ref(DEFAULTS.allow_push);

  /** ref 映射表，方便按 key 访问 */
  const refMap: Record<PluginRtKey, Ref<boolean>> = {
    auto_detach: autoDetach,
    exit_kill: exitKill,
    auto_start: autoStart,
    allow_push: allowPush,
  };

  /** 是否已加载 */
  const loaded = ref(false);

  /**
   * 从 SQLite 加载所有设置
   */
  async function load(): Promise<void> {
    const id = pluginId.value;
    if (!id)
      return;

    const keys: PluginRtKey[] = ['auto_detach', 'exit_kill', 'auto_start', 'allow_push'];
    await Promise.all(
      keys.map(async (key) => {
        refMap[key].value = await getPluginRtSetting(id, key);
      }),
    );
    loaded.value = true;
    logger.debug('pluginRtSettings', `已加载插件 ${id} 的运行时设置`);
  }

  /**
   * 切换指定设置（取反当前值并持久化）
   * @param key 设置项名称
   */
  async function toggle(key: PluginRtKey): Promise<void> {
    const id = pluginId.value;
    if (!id)
      return;

    const newVal = !refMap[key].value;
    refMap[key].value = newVal;
    await setPluginRtSetting(id, key, newVal);
    logger.info('pluginRtSettings', `插件 ${id} 设置 ${key} → ${newVal}`);
  }

  // 插件 ID 变化时重新加载
  watch(
    pluginId,
    (newId) => {
      if (newId) {
        loaded.value = false;
        void load();
      }
    },
    { immediate: true },
  );

  return {
    autoDetach,
    exitKill,
    autoStart,
    allowPush,
    loaded,
    load,
    toggle,
  };
}
