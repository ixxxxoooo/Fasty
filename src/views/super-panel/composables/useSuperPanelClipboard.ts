// @author ixxxxoooo
// 超级面板剪贴板与导航 composable — 读取、粘贴、选中文本透传及插件跳转

import type { Ref } from 'vue';
import type { ComposerTranslation } from 'vue-i18n';
import type { RecentUsageItem } from '@/components/super-panel/SuperPanelDockView.vue';
import type { ContentMatchResult } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import { emitTo } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useScopedTimeout } from '@/composables/useScopedTimeout';
import { getClipboardHistory, pasteAndReplaceText } from '@/services/tauri';
import { logger } from '@/utils/logger';

/** 复制成功后延迟关闭面板，给轻提示留出展示时间 */
const CLOSE_AFTER_COPY_DELAY_MS = 400;

export interface UseSuperPanelClipboardOptions {
  selectedText: Ref<string>
  latestClipboard: Ref<string>
  showToast: (msg: string) => void
  closePanel: () => Promise<void>
  t: ComposerTranslation
}

export function useSuperPanelClipboard(options: UseSuperPanelClipboardOptions) {
  const { selectedText, latestClipboard, showToast, closePanel, t } = options;
  const closeTimeout = useScopedTimeout();

  /** 是否需要透传选中文本给插件（剪贴板历史作为历史管理工具，绝不透传选中文本，避免污染搜索框） */
  function getPluginExtraQuery(targetPluginId: string): Record<string, string> | undefined {
    if (targetPluginId === 'clipboard-history')
      return undefined;
    return selectedText.value ? { text: selectedText.value } : undefined;
  }

  async function copyToClipboard(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(t('superPanel.action.copied'));
      closeTimeout.schedule(() => void closePanel(), CLOSE_AFTER_COPY_DELAY_MS);
    }
    catch (e: unknown) {
      logger.warn('super-panel', '写入剪贴板失败', e);
    }
  }

  async function handleReplaceOriginal(textToPaste: string) {
    try {
      await getCurrentWindow().hide();
      await pasteAndReplaceText(textToPaste);
      showToast(t('superPanel.action.replaced'));
    }
    catch (err) {
      logger.error('super-panel', `替换原文失败: ${err}`);
    }
  }

  async function handleFillLatestClipboard() {
    if (!latestClipboard.value)
      return;
    await handleReplaceOriginal(latestClipboard.value);
  }

  /** 加载最新一条剪贴板历史预览 */
  async function loadLatestClipboard() {
    try {
      const history = await getClipboardHistory(1);
      if (history && history.length > 0 && history[0].content?.trim()) {
        latestClipboard.value = history[0].content.trim().slice(0, 80);
      }
      else {
        latestClipboard.value = '';
      }
    }
    catch (e: unknown) {
      logger.debug('super-panel', '加载剪贴板预览失败', e);
      latestClipboard.value = '';
    }
  }

  async function openUrl(url: string) {
    try {
      await invoke('plugin:opener|open_url', { url });
    }
    catch (e: unknown) {
      logger.debug('super-panel', 'Tauri 打开链接失败，降级 window.open', e);
      window.open(url, '_blank');
    }
    await getCurrentWindow().hide();
  }

  async function selectPluginMatch(result: ContentMatchResult) {
    const query: Record<string, string> = {
      command: result.feature_code,
      matchType: result.match_type,
      from: 'super-panel',
    };
    if (selectedText.value) {
      query.initialContent = selectedText.value;
      query.text = selectedText.value;
    }

    await getCurrentWindow().hide();
    await emitTo('launcher', 'super-panel-navigate', {
      pluginId: result.plugin_id,
      query,
    });
    try {
      await invoke('show_main_window');
    }
    catch (e) {
      logger.warn('super-panel', '显示主窗口失败', e);
    }
  }

  async function launchQuickTool(pluginId: string, extraQuery?: Record<string, string>) {
    await getCurrentWindow().hide();
    const query: Record<string, string> = { from: 'super-panel', ...extraQuery };
    if (query.text && !query.initialContent) {
      query.initialContent = query.text;
    }
    if (query.initialContent && !query.text) {
      query.text = query.initialContent;
    }
    await emitTo('launcher', 'super-panel-navigate', { pluginId, query });
    try {
      await invoke('show_main_window');
    }
    catch (e) {
      logger.warn('super-panel', '显示主窗口失败', e);
    }
  }

  async function openSettings() {
    await getCurrentWindow().hide();
    await emitTo('launcher', 'super-panel-navigate', {
      pluginId: 'settings',
      query: { tab: 'super-panel', from: 'super-panel' },
    });
    try {
      await invoke('show_main_window');
    }
    catch (e) {
      logger.warn('super-panel', '显示主窗口失败', e);
    }
  }

  async function handleRecentClick(item: RecentUsageItem) {
    if (item.item_type === 'app') {
      try {
        await invoke('open_app', { path: item.subtitle || item.id });
        await closePanel();
      }
      catch (e) {
        logger.error('super-panel', '打开应用失败', e);
      }
      return;
    }
    const pid = item.plugin_id || item.id.replace(/^plugin:/, '');
    await launchQuickTool(pid, getPluginExtraQuery(pid));
  }

  return {
    getPluginExtraQuery,
    copyToClipboard,
    handleReplaceOriginal,
    handleFillLatestClipboard,
    loadLatestClipboard,
    openUrl,
    selectPluginMatch,
    launchQuickTool,
    openSettings,
    handleRecentClick,
  };
}
