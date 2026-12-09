// @author ixxxxoooo
// 托盘信息面板业务逻辑 — 搜索、常用工具、最近复制与快捷开关

import type { ComputedRef, Ref } from 'vue';
import type { ComposerTranslation } from 'vue-i18n';
import type { ClipboardEntry, SearchItem } from '@/types';
import { emit } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { computed, onUnmounted, ref, watch } from 'vue';
import { fasty } from '@/services/fasty-api';
import { getClipboardHistory, openApp, searchItems } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';
import { DEFAULT_CONFIGURED_TOOL_IDS, KNOWN_TOOLS_META } from '@/views/super-panel/constants';
import { resolvePluginIconName } from '@/views/super-panel/superPanelDockUtils';
import {
  hitPluginId,
  isPanelHit,
  MAX_PANEL_CLIPS,
  MAX_PANEL_HITS,
  MAX_PANEL_TOOLS,
  PANEL_SEARCH_DEBOUNCE_MS,
  pluginAction,
  TRAY_PANEL_ACTION_EVENT,
} from '../trayPanelUtils';

/** 常用工具卡片 */
export interface PanelTool {
  id: string
  name: string
  icon: string
}

export interface TrayPanelState {
  query: Ref<string>
  hits: Ref<SearchItem[]>
  clips: Ref<ClipboardEntry[]>
  tools: ComputedRef<PanelTool[]>
  paused: ComputedRef<boolean>
  isDark: ComputedRef<boolean>
  pluginCount: ComputedRef<number>
  sendAction: (action: string) => Promise<void>
  openHit: (item: SearchItem) => Promise<void>
  copyClip: (entry: ClipboardEntry) => void
  refreshClips: () => Promise<void>
}

/** 面板搜索：防抖查询并只保留可直接打开的插件 / 应用 */
function useTrayPanelSearch(query: Ref<string>): Ref<SearchItem[]> {
  const hits = ref<SearchItem[]>([]);
  let searchTimer: ReturnType<typeof setTimeout> | null = null;

  async function runSearch(text: string): Promise<void> {
    try {
      const result = await searchItems(text);
      if (text !== query.value.trim())
        return;
      hits.value = result.filter(isPanelHit).slice(0, MAX_PANEL_HITS);
    }
    catch (e: unknown) {
      logger.warn('tray-panel', '面板搜索失败', e);
      hits.value = [];
    }
  }

  watch(query, (value) => {
    if (searchTimer)
      clearTimeout(searchTimer);
    const text = value.trim();
    if (!text) {
      hits.value = [];
      return;
    }
    searchTimer = setTimeout(() => void runSearch(text), PANEL_SEARCH_DEBOUNCE_MS);
  });

  onUnmounted(() => {
    if (searchTimer)
      clearTimeout(searchTimer);
  });

  return hits;
}

/** 托盘信息面板状态与行为 */
export function useTrayPanel(t: ComposerTranslation): TrayPanelState {
  const settings = useSettingsStore();
  const pluginsStore = usePluginsStore();
  const query = ref('');
  const hits = useTrayPanelSearch(query);
  const clips = ref<ClipboardEntry[]>([]);
  const tools = computed<PanelTool[]>(() =>
    DEFAULT_CONFIGURED_TOOL_IDS.slice(0, MAX_PANEL_TOOLS).map((id) => {
      const meta = KNOWN_TOOLS_META[id];
      const plugin = pluginsStore.plugins.find(p => p.id === id);
      return {
        id,
        name: meta?.nameKey ? t(meta.nameKey) : meta?.fallbackName || plugin?.name || id,
        icon: resolvePluginIconName(pluginsStore.plugins, id, meta?.fallbackIcon),
      };
    }),
  );
  const paused = computed(() => !settings.clipboardEnabled);
  const isDark = computed(() => settings.theme === 'dark');
  const pluginCount = computed(() => pluginsStore.plugins.filter(p => p.enabled).length);

  /** 向 Rust 托盘发送动作（与经典菜单共用处理逻辑） */
  async function sendAction(action: string): Promise<void> {
    try {
      await emit(TRAY_PANEL_ACTION_EVENT, action);
    }
    catch (e: unknown) {
      logger.warn('tray-panel', `发送面板动作失败: ${action}`, e);
    }
  }

  async function openHit(item: SearchItem): Promise<void> {
    if (item.item_type === 'app') {
      try {
        await openApp(item.id);
        await getCurrentWindow().hide();
      }
      catch (e: unknown) {
        logger.warn('tray-panel', `打开应用失败: ${item.id}`, e);
      }
      return;
    }
    await sendAction(pluginAction(hitPluginId(item)));
  }

  async function refreshClips(): Promise<void> {
    try {
      clips.value = (await getClipboardHistory(MAX_PANEL_CLIPS, 'text')).slice(0, MAX_PANEL_CLIPS);
    }
    catch (e: unknown) {
      logger.warn('tray-panel', '读取最近复制失败', e);
      clips.value = [];
    }
  }

  function copyClip(entry: ClipboardEntry): void {
    fasty.clipboard.write(entry.content);
  }

  return { query, hits, clips, tools, paused, isDark, pluginCount, sendAction, openHit, copyClip, refreshClips };
}
