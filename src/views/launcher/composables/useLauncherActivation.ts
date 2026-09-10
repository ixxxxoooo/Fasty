// @author ixxxxoooo
// Launcher 项目激活 — 搜索项与文件结果的打开逻辑

import type { Router } from 'vue-router';
import type { FileResult, SearchItem } from '@/types';
import { hideWindow, openApp } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { useRecentStore } from '@/stores/recent';
import { useSearchStore } from '@/stores/search';
import { logger } from '@/utils/logger';
import { openPluginPage } from '@/utils/openPlugin';

interface UseLauncherActivationOptions {
  router: Router
  handleImageAction: (item: SearchItem) => Promise<void>
  clearLauncherState: () => void
}

export function useLauncherActivation(options: UseLauncherActivationOptions) {
  const { router, handleImageAction, clearLauncherState } = options;
  const searchStore = useSearchStore();
  const pluginsStore = usePluginsStore();
  const recentStore = useRecentStore();

  /** 隐藏窗口 */
  async function handleHideWindow() {
    try {
      await hideWindow();
    }
    catch (e: unknown) {
      logger.debug('launcher', '隐藏窗口失败（非 Tauri 环境可忽略）', e);
    }
  }

  /**
   * 激活搜索项
   * @param item 搜索项
   */
  async function activateItem(item: SearchItem) {
    // 图片专属操作处理
    if (item.id.startsWith('img-action:') || item.id.startsWith('img-plugin:')) {
      await handleImageAction(item);
      return;
    }

    logger.info('launcher', `激活项: ${item.title} (${item.item_type})`);
    if (item.plugin_id && item.content_match) {
      const { text, feature_code, match_type } = item.content_match;
      const plugin = pluginsStore.plugins.find(p => p.id === item.plugin_id);
      // 最近使用保持原有单功能插件 ID；record 只保存元数据，不保存原文快照。
      void recentStore.record({ ...item, id: plugin?.features.length === 1 ? item.plugin_id : item.id });
      try {
        await openPluginPage(router, item.plugin_id, {
          command: feature_code,
          matchType: match_type,
          text,
          initialContent: text,
        });
        clearLauncherState();
      }
      catch (error: unknown) {
        logger.error('launcher', '打开内容识别结果失败', error);
      }
      return;
    }

    void recentStore.record(item);

    // mainPush 推送结果 — 复制到剪贴板
    if (item.item_type === 'push') {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        let text = item.title;
        if (item.id === '__calc_result__') {
          text = item.title.replace(/^=\s*/, '');
        }
        else if (item.id.startsWith('__dict_result__:')) {
          text = item.subtitle || item.title;
        }
        else {
          text = item.title.replace(/\.\.\.$/, '');
        }
        await invoke('write_to_clipboard', { content: text, contentType: 'text' });
        logger.info('launcher', `已复制推送结果: ${text}`);
        await handleHideWindow();
      }
      catch (e) {
        logger.error('launcher', '复制推送结果失败', e);
      }
      return;
    }

    if (item.item_type === 'app') {
      try {
        await openApp(item.subtitle);
        await handleHideWindow();
      }
      catch (e) {
        logger.error('launcher', '打开应用失败', e);
      }
    }
    else if (item.item_type === 'web-quick' || (item.plugin_id === 'web-launcher' && item.id.includes(':'))) {
      const parts = item.id.split(':');
      const featureId = parts.length > 1 ? parts[1] : '';
      if (!featureId)
        return;

      const rawQuery = searchStore.query.trim();
      let payload = '';
      const kw = (item.keywords || []).find(k => k.length <= 8) || '';
      if (kw) {
        const lower = rawQuery.toLowerCase();
        const kwLower = kw.toLowerCase();
        if (lower.startsWith(`${kwLower} `)) {
          payload = rawQuery.slice(kw.length).trim();
        }
        else if (lower.startsWith(`${featureId.toLowerCase()} `)) {
          payload = rawQuery.slice(featureId.length).trim();
        }
      }

      await handleHideWindow();
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('web_quick_run', {
          featureId,
          query: payload || null,
        });
      }
      catch (e) {
        logger.error('launcher', `网页快开失败: ${featureId}`, e);
      }
    }
    else if (item.plugin_id) {
      const parts = item.id.split(':');
      const commandName = parts.length > 1 ? parts[1] : '';

      const plugin = pluginsStore.plugins.find(p => p.id === item.plugin_id);
      const feature = plugin?.features.find(f => f.code === commandName);

      if (feature?.mainHide) {
        await handleHideWindow();
        try {
          const { invoke } = await import('@tauri-apps/api/core');
          await invoke('execute_main_hide_command', {
            pluginId: item.plugin_id,
            commandName,
          });
        }
        catch (e) {
          logger.error('launcher', `mainHide 命令执行失败: ${commandName}`, e);
        }
      }
      else {
        const query: Record<string, string> = {};
        if (commandName)
          query.command = commandName;
        await openPluginPage(router, item.plugin_id, query);
        clearLauncherState();
      }
    }
    else if (item.item_type === 'setting') {
      router.push('/settings');
    }
  }

  /**
   * 激活文件结果项 — 在系统默认程序中打开文件
   * @param file 文件搜索结果
   */
  async function activateFile(file: FileResult) {
    logger.info('launcher', `打开文件: ${file.path}`);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('shell_open_path', { path: file.path });
      await handleHideWindow();
    }
    catch (e) {
      logger.error('launcher', '打开文件失败', e);
    }
  }

  return {
    activateItem,
    activateFile,
    handleHideWindow,
  };
}
