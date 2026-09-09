// @author ixxxxoooo
// Launcher 内容匹配 — 文本/文件粘贴与拖入的插件匹配

import type { Ref } from 'vue';
import type { Router } from 'vue-router';
import type { PastedImageData } from '@/components/search/SearchInput.vue';
import type { ContentMatchResult } from '@/types';
import { ref } from 'vue';
import { matchContentAll, matchFiles } from '@/services/tauri';
import { logger } from '@/utils/logger';
import { openPluginPage } from '@/utils/openPlugin';

interface UseLauncherContentMatchOptions {
  router: Router
  pastedImage: Ref<PastedImageData | null>
  processPastedImage: (file: File) => Promise<void>
  clearLauncherState: () => void
  setDragOver: (value: boolean) => void
}

export function useLauncherContentMatch(options: UseLauncherContentMatchOptions) {
  const { router, pastedImage, processPastedImage, clearLauncherState, setDragOver } = options;

  /** 文件/图片/内容匹配结果面板 */
  const contentMatchResults = ref<ContentMatchResult[]>([]);
  const showMatchPanel = ref(false);
  const matchPayload = ref<string | string[]>('');
  const matchPayloadType = ref<'text' | 'files' | 'img'>('text');

  /** 关闭匹配面板 */
  function closeMatchPanel() {
    showMatchPanel.value = false;
    contentMatchResults.value = [];
  }

  /** 重置匹配面板状态 */
  function resetMatchPanel() {
    showMatchPanel.value = false;
    contentMatchResults.value = [];
    matchPayload.value = '';
  }

  /**
   * 选择匹配面板中的某个匹配项
   * @param result 选中的匹配结果
   */
  function selectMatchResult(result: ContentMatchResult) {
    showMatchPanel.value = false;
    const query: Record<string, string> = {
      command: result.feature_code,
      matchType: result.match_type,
    };
    if (matchPayloadType.value === 'text' && typeof matchPayload.value === 'string') {
      query.initialContent = matchPayload.value;
      query.text = matchPayload.value;
    }
    else if (matchPayloadType.value === 'files' && Array.isArray(matchPayload.value)) {
      query.files = JSON.stringify(matchPayload.value);
    }
    else if (matchPayloadType.value === 'img' && pastedImage.value?.base64) {
      sessionStorage.setItem('fasty_pasted_image', pastedImage.value.base64);
    }
    void openPluginPage(router, result.plugin_id, query).then(({ detached }) => {
      if (!detached)
        clearLauncherState();
    });
  }

  /**
   * 处理粘贴事件 — 检测内容是否匹配插件
   * 支持文本粘贴和图片粘贴（优先提取图片并展示去向操作）
   * @param event 剪贴板事件
   */
  async function handlePaste(event: ClipboardEvent) {
    // 优先检测图片粘贴（img 类型匹配）
    const items = event.clipboardData?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          event.preventDefault();
          const file = items[i].getAsFile();
          if (file) {
            await processPastedImage(file);
            return;
          }
        }
      }
    }

    // 文本粘贴匹配
    const text = event.clipboardData?.getData('text/plain')?.trim();
    if (!text)
      return;

    try {
      const results = await matchContentAll(text);
      if (results.length > 0) {
        event.preventDefault();
        if (results.length === 1) {
          const { detached } = await openPluginPage(router, results[0].plugin_id, {
            command: results[0].feature_code,
            initialContent: text,
            text,
            matchType: results[0].match_type,
          });
          if (!detached)
            clearLauncherState();
        }
        else {
          contentMatchResults.value = results;
          matchPayload.value = text;
          matchPayloadType.value = 'text';
          showMatchPanel.value = true;
        }
      }
    }
    catch (e) {
      logger.error('launcher', '内容匹配失败', e);
    }
  }

  /**
   * 处理文件拖入事件（通过 Tauri drag-drop 协议）
   * @param paths 拖入的文件路径列表
   */
  async function handleFileDrop(paths: string[]) {
    if (paths.length === 0)
      return;
    logger.info('launcher', `文件拖入: ${paths.length} 个文件`);
    setDragOver(false);

    try {
      const results = await matchFiles(paths);
      if (results.length > 0) {
        if (results.length === 1) {
          await openPluginPage(router, results[0].plugin_id, {
            command: results[0].feature_code,
            matchType: 'files',
            files: JSON.stringify(paths),
          });
        }
        else {
          contentMatchResults.value = results;
          matchPayload.value = paths;
          matchPayloadType.value = 'files';
          showMatchPanel.value = true;
        }
      }
      else {
        logger.info('launcher', '没有插件匹配拖入的文件');
      }
    }
    catch (e) {
      logger.error('launcher', '文件匹配失败', e);
    }
  }

  return {
    contentMatchResults,
    showMatchPanel,
    matchPayload,
    matchPayloadType,
    handlePaste,
    handleFileDrop,
    selectMatchResult,
    closeMatchPanel,
    resetMatchPanel,
  };
}
