// @author ixxxxoooo
// Launcher 图片粘贴 — 剪贴板图片解析与专属操作

import type { Ref } from 'vue';
import type { Router } from 'vue-router';
import type { PastedImageData } from '@/components/search/SearchInput.vue';
import type SearchInput from '@/components/search/SearchInput.vue';
import type { ContentMatchResult, SearchItem } from '@/types';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { matchImage } from '@/services/tauri';
import { useSearchStore } from '@/stores/search';
import { logger } from '@/utils/logger';
import { openPluginPage } from '@/utils/openPlugin';

interface UseLauncherImagePasteOptions {
  router: Router
  searchInputRef: Ref<InstanceType<typeof SearchInput> | null>
  handleHideWindow: () => Promise<void>
}

export function useLauncherImagePaste(options: UseLauncherImagePasteOptions) {
  const { router, searchInputRef, handleHideWindow } = options;
  const { t } = useI18n();
  const searchStore = useSearchStore();

  /** 搜索框粘贴的图片对象 */
  const pastedImage = ref<PastedImageData | null>(null);
  /** 声明了 img matcher 的插件匹配列表 */
  const imagePluginMatches = ref<ContentMatchResult[]>([]);

  /**
   * 图片专属操作列表（当搜索框存在粘贴图片时生效）
   */
  const imageActionItems = computed<SearchItem[]>(() => {
    if (!pastedImage.value)
      return [];

    const items: SearchItem[] = [
      {
        id: 'img-action:ocr',
        title: t('launcher.imageActionOcr'),
        subtitle: t('launcher.imageActionOcrDesc'),
        icon: 'scan-text',
        item_type: 'plugin',
        keywords: ['ocr', '文字识别', '提取文字', '识别', 'text', 'word'],
        score: 100,
        plugin_id: 'ocr',
      },
      {
        id: 'img-action:pin',
        title: t('launcher.imageActionPin'),
        subtitle: t('launcher.imageActionPinDesc'),
        icon: 'pin',
        item_type: 'plugin',
        keywords: ['pin', '贴图', '钉在桌面', '置顶', '悬浮'],
        score: 90,
        plugin_id: 'screenshot',
      },
      {
        id: 'img-action:copy-base64',
        title: t('launcher.imageActionCopyBase64'),
        subtitle: t('launcher.imageActionCopyBase64Desc'),
        icon: 'copy',
        item_type: 'plugin',
        keywords: ['base64', 'copy', '复制', '编码'],
        score: 80,
        plugin_id: null,
      },
      {
        id: 'img-action:save',
        title: t('launcher.imageActionSave'),
        subtitle: t('launcher.imageActionSaveDesc'),
        icon: 'download',
        item_type: 'plugin',
        keywords: ['save', '保存', '导出', 'download', '本地'],
        score: 70,
        plugin_id: null,
      },
    ];

    // 动态加入已声明 img matcher 的外部/其他插件
    for (const match of imagePluginMatches.value) {
      if (match.plugin_id === 'ocr' || match.plugin_id === 'screenshot')
        continue;
      items.push({
        id: `img-plugin:${match.plugin_id}:${match.feature_code}`,
        title: match.label || match.plugin_name,
        subtitle: match.plugin_name,
        icon: match.plugin_icon || 'image',
        item_type: 'plugin',
        keywords: [match.label, match.plugin_name],
        score: 60,
        plugin_id: match.plugin_id,
      });
    }

    // 若用户在有图片的状态下继续键入搜索词，按关键词过滤操作项
    const q = searchStore.query.trim().toLowerCase();
    if (!q)
      return items;
    return items.filter((item) => {
      return (
        item.title.toLowerCase().includes(q)
        || item.subtitle.toLowerCase().includes(q)
        || item.keywords.some(k => k.toLowerCase().includes(q))
      );
    });
  });

  /** 清除当前粘贴的图片，恢复普通搜索模式 */
  function clearPastedImage() {
    pastedImage.value = null;
    imagePluginMatches.value = [];
    searchStore.selectedIndex = -1;
    searchStore.query = '';
    sessionStorage.removeItem('fasty_pasted_image');
    searchInputRef.value?.focus();
  }

  /** 重置图片粘贴状态（不清空搜索词，供 clearLauncherState 使用） */
  function resetPastedImage() {
    pastedImage.value = null;
    imagePluginMatches.value = [];
    sessionStorage.removeItem('fasty_pasted_image');
  }

  /**
   * 解析粘贴的图片为 Base64 DataURL，并初始化操作推荐列表
   * @param file 剪贴板中获取的图片文件
   */
  async function processPastedImage(file: File) {
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const rawBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

      let w = 0;
      let h = 0;
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          w = img.naturalWidth;
          h = img.naturalHeight;
          resolve();
        };
        img.onerror = () => resolve();
        img.src = dataUrl;
      });

      pastedImage.value = {
        dataUrl,
        base64: rawBase64,
        width: w,
        height: h,
      };

      // 默认高亮第一项操作
      searchStore.query = '';
      searchStore.selectedIndex = 0;

      // 异步查询支持 img 的所有插件
      try {
        imagePluginMatches.value = await matchImage();
      }
      catch (e) {
        logger.error('launcher', '获取图片匹配插件失败', e);
        imagePluginMatches.value = [];
      }
    }
    catch (e) {
      logger.error('launcher', '解析粘贴图片失败', e);
    }
  }

  /**
   * 执行图片相关操作
   * @param item 选中的图片操作项
   */
  async function handleImageAction(item: SearchItem) {
    if (!pastedImage.value)
      return;

    const currentImg = pastedImage.value;

    if (item.id === 'img-action:ocr') {
      // OCR 文字识别：带图片进入 OCR 插件自动识别
      if (currentImg.base64) {
        sessionStorage.setItem('fasty_pasted_image', currentImg.base64);
      }
      clearPastedImage();
      await openPluginPage(router, 'ocr', { command: 'recognize', matchType: 'img' });
    }
    else if (item.id === 'img-action:pin') {
      // 钉在桌面（贴图）
      try {
        const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
        const encoded = encodeURIComponent(currentImg.dataUrl);
        const w = Math.max(100, Math.min(600, currentImg.width || 360));
        const h = Math.max(80, Math.min(500, currentImg.height || 240));
        const pinId = `pin-${Date.now()}`;
        new WebviewWindow(pinId, {
          url: `/#/pin?type=image&content=${encoded}&w=${w}&h=${h}`,
          title: 'Pin',
          width: w,
          height: h,
          alwaysOnTop: true,
          decorations: false,
          transparent: true,
          skipTaskbar: true,
        });
      }
      catch (e) {
        logger.error('launcher', '启动钉图失败', e);
      }
      clearPastedImage();
      await handleHideWindow();
    }
    else if (item.id === 'img-action:copy-base64') {
      // 复制 Base64 到剪贴板
      try {
        await fasty.clipboard.write(currentImg.dataUrl);
      }
      catch (e) {
        logger.error('launcher', '复制 Base64 失败', e);
      }
      clearPastedImage();
      await handleHideWindow();
    }
    else if (item.id === 'img-action:save') {
      // 保存图片为文件
      try {
        const savePath = await fasty.showSaveDialog({
          title: t('launcher.imageActionSave'),
          defaultPath: `fasty-image-${Date.now()}.png`,
          filters: [{ name: 'PNG Image', extensions: ['png'] }],
        });
        if (savePath) {
          const { invoke } = await import('@tauri-apps/api/core');
          await invoke('save_base64_image', {
            data: currentImg.dataUrl,
            path: savePath,
          });
        }
      }
      catch (e) {
        logger.error('launcher', '保存图片失败', e);
      }
      clearPastedImage();
      await handleHideWindow();
    }
    else if (item.id.startsWith('img-plugin:')) {
      // 第三方插件处理
      const parts = item.id.split(':');
      const pluginId = parts[1];
      const featureCode = parts[2] || '';
      if (currentImg.base64) {
        sessionStorage.setItem('fasty_pasted_image', currentImg.base64);
      }
      clearPastedImage();
      await openPluginPage(router, pluginId, {
        command: featureCode,
        matchType: 'img',
      });
    }
  }

  return {
    pastedImage,
    imagePluginMatches,
    imageActionItems,
    processPastedImage,
    handleImageAction,
    clearPastedImage,
    resetPastedImage,
  };
}
