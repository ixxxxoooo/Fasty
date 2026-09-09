<!-- @author ixxxxoooo -->
<!-- Launcher 主页面 — 搜索入口与结果导航 -->
<script setup lang="ts">
import type { PastedImageData } from '@/components/search/SearchInput.vue';
import type { ActionItem, ContentMatchResult, FileResult, SearchItem } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import ActionPanel from '@/components/action-panel/ActionPanel.vue';
import SearchInput from '@/components/search/SearchInput.vue';
import SearchResults from '@/components/search/SearchResults.vue';
import { formatShortcut, useKeyboard } from '@/composables/useKeyboard';
import { fasty } from '@/services/fasty-api';
import {
  getDefaultPluginItems,
  hideWindow,
  matchContentAll,
  matchFiles,
  matchImage,
  openApp,
  searchFiles,
} from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { useRecentStore } from '@/stores/recent';
import { useSearchStore } from '@/stores/search';
import { useSettingsStore } from '@/stores/settings';
import { readCachedDefaultItems, writeCachedDefaultItems } from '@/utils/bootCache';
import { logger } from '@/utils/logger';
import { openPluginPage } from '@/utils/openPlugin';
import { preloadPluginComponent } from '@/utils/pluginRegistry';
import { hideRouteCover } from '@/utils/routeCover';

defineOptions({ name: 'LauncherView' });

/** 主窗标准高度 */
const STANDARD_HEIGHT = 560;

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const searchStore = useSearchStore();
const settingsStore = useSettingsStore();
const pluginsStore = usePluginsStore();
const recentStore = useRecentStore();
const searchInputRef = ref<InstanceType<typeof SearchInput> | null>(null);
const showActionPanel = ref(false);
const fileResults = ref<FileResult[]>([]);

/** 搜索框粘贴的图片对象 */
const pastedImage = ref<PastedImageData | null>(null);
/** 声明了 img matcher 的插件匹配列表 */
const imagePluginMatches = ref<ContentMatchResult[]>([]);

/** 文件/图片/内容匹配结果面板 */
const contentMatchResults = ref<ContentMatchResult[]>([]);
const showMatchPanel = ref(false);
const matchPayload = ref<string | string[]>('');
const matchPayloadType = ref<'text' | 'files' | 'img'>('text');

/** 拖拽状态 */
const isDragOver = ref(false);

/** 超级面板状态 */
// 超级面板已迁移到独立窗口（SuperPanelView.vue），此处仅监听导航事件

/** 文件搜索防抖定时器 */
let fileSearchTimer: ReturnType<typeof setTimeout> | null = null;
/** 文件搜索请求序号，防止旧结果覆盖新结果 */
let fileSearchSeq = 0;
const FILE_SEARCH_DEBOUNCE_MS = 450;
/** 文件搜索最少字符（减少宽泛查询导致的 Spotlight 卡顿） */
const FILE_SEARCH_MIN_CHARS = 3;

/** 是否有搜索词 */
const hasQuery = computed(() => searchStore.query.trim().length > 0);

/** 默认列表懒加载：初始条数 + 每次滚动加载条数 */
const DEFAULT_VISIBLE_COUNT = 20;
const LOAD_MORE_STEP = 20;
const visibleCount = ref(DEFAULT_VISIBLE_COUNT);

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

/**
 * 展示列表：
 * - 粘贴图片中 → 图片专属操作推荐列表（支持搜索词过滤）
 * - 有搜索词 → 搜索结果 + 计算器推送
 * - 无搜索词 → 最近使用（倒序）置顶 + 内置插件全量（懒加载分页）
 * 数据均由后端过滤（默认插件仅内置+已启用；最近使用已剔除禁用插件），前端只负责渲染与分页
 */
const displayResults = computed(() => {
  if (pastedImage.value) {
    return imageActionItems.value;
  }
  if (hasQuery.value) {
    const push = searchStore.pushResults;
    if (push.length === 0)
      return searchStore.results;
    // 高优先级推送（计算器、显式查词 ?word 等 score >= 500）置顶显示
    const highPush = push.filter(p => (p.score ?? 0) >= 500);
    // 隐式轻量推送（如普通英文单词隐式匹配 score < 500）排在常规搜索结果之后，不抢占本地高频应用焦点
    const lowPush = push.filter(p => (p.score ?? 0) < 500);
    return [...highPush, ...searchStore.results, ...lowPush];
  }
  const recent = recentStore.topRecent.map(item => ({
    ...item,
    subtitle: item.subtitle || t('common.recentUsage'),
  }));
  // 内置插件中去重最近使用已有的条目，避免重复显示
  const recentIds = new Set(recent.map(i => i.id));
  const builtins = defaultPluginItems.value.filter(i => !recentIds.has(i.id));
  return [...recent, ...builtins.slice(0, visibleCount.value)];
});

/** 后端已过滤的默认插件列表（内置 + 已启用） */
const defaultPluginItems = ref<SearchItem[]>(readCachedDefaultItems() ?? []);

/** 加载默认插件列表（先展示缓存，再后台刷新） */
async function loadDefaultPluginItems() {
  try {
    const items = await getDefaultPluginItems();
    // 空结果不覆盖已有缓存/列表，避免异步初始化竞态导致白屏空列表
    if (items.length === 0) {
      if (defaultPluginItems.value.length === 0) {
        logger.warn('launcher', '默认插件列表为空（可能仍在初始化）');
      }
      return;
    }
    defaultPluginItems.value = items;
    writeCachedDefaultItems(items);
  }
  catch (e) {
    logger.error('launcher', '加载默认插件列表失败', e);
    // 保留缓存，避免清空成白屏空列表
  }
}

/** 插件启用/禁用状态变化后，重新拉取后端过滤结果 */
watch(
  () => pluginsStore.plugins.map(p => `${p.id}:${p.enabled}`).join(','),
  () => {
    void loadDefaultPluginItems();
  },
);

/** 滚动接近底部时加载更多内置插件 */
function handleLoadMore() {
  if (hasQuery.value || pastedImage.value)
    return;
  if (visibleCount.value >= defaultPluginItems.value.length)
    return;
  visibleCount.value += LOAD_MORE_STEP;
}

/** 退出搜索回到默认列表时，重置分页与选中索引 */
watch(hasQuery, (has) => {
  if (!has && !pastedImage.value) {
    visibleCount.value = DEFAULT_VISIBLE_COUNT;
    searchStore.selectedIndex = -1;
  }
});

/** 当前选中项 */
const selectedItem = computed(() => {
  return displayResults.value[searchStore.selectedIndex] ?? null;
});

/** 是否启用文件搜索 */
const fileSearchEnabled = computed(() => settingsStore.fileSearchEnabled);

/** Action Panel 可用操作 */
const actions = computed<ActionItem[]>(() => [
  {
    id: 'open-settings',
    label: t('launcher.openSettings'),
    icon: 'settings',
    shortcut: formatShortcut('meta+,'),
    action: () => {
      void router.push('/settings');
    },
  },
  {
    id: 'clear-search',
    label: t('launcher.clearSearch'),
    icon: 'search',
    shortcut: 'Esc',
    action: () => {
      searchStore.clearSearch();
      searchInputRef.value?.focus();
    },
    disabled: !searchStore.query,
  },
  {
    id: 'hide-window',
    label: t('launcher.hideWindow'),
    icon: 'command',
    shortcut: 'Esc',
    action: () => handleHideWindow(),
  },
]);

/**
 * 激活搜索项
 * @param item 搜索项
 *
 * 对于 mainHide 命令（如截图的 area/fullscreen/window），
 * 直接通过 Rust 后端执行，不打开插件 UI。
 */
async function activateItem(item: SearchItem) {
  // 图片专属操作处理
  if (item.id.startsWith('img-action:') || item.id.startsWith('img-plugin:')) {
    await handleImageAction(item);
    return;
  }

  logger.info('launcher', `激活项: ${item.title} (${item.item_type})`);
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
    // 网页快开条目：隐藏窗口后直接打开；输入框里「bd hello」会把 hello 作为关键字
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
    // 提取命令名称：多命令插件的 id 格式为 "pluginId:commandName"
    const parts = item.id.split(':');
    const commandName = parts.length > 1 ? parts[1] : '';

    // 检查是否为 mainHide 命令（直接执行，不打开 UI）
    const plugin = pluginsStore.plugins.find(p => p.id === item.plugin_id);
    const feature = plugin?.features.find(f => f.code === commandName);

    if (feature?.mainHide) {
      // mainHide 命令：隐藏窗口后通过 Rust 后端直接执行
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
      // 普通命令：先预热 chunk 再跳转，避免进入插件空帧闪白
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
    // 使用新的 matchContentAll 获取所有匹配结果
    const results = await matchContentAll(text);
    if (results.length > 0) {
      event.preventDefault();
      if (results.length === 1) {
        await openPluginPage(router, results[0].plugin_id, {
          command: results[0].feature_code,
          initialContent: text,
          text,
          matchType: results[0].match_type,
        });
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
  isDragOver.value = false;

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
  void openPluginPage(router, result.plugin_id, query);
  clearLauncherState();
}

/** 关闭匹配面板 */
function closeMatchPanel() {
  showMatchPanel.value = false;
  contentMatchResults.value = [];
}

// selectSuperPanelMatch / closeSuperPanel 已迁移到 SuperPanelView.vue

/** 隐藏窗口 */
async function handleHideWindow() {
  try {
    await hideWindow();
  }
  catch {
    // 非 Tauri 环境忽略
  }
}

/** 监听搜索词变化，并行查询文件（带序号防竞态） */
watch(
  () => searchStore.query,
  (q) => {
    if (fileSearchTimer)
      clearTimeout(fileSearchTimer);
    const seq = ++fileSearchSeq;
    fileSearchTimer = setTimeout(async () => {
      const trimmed = q.trim();
      if (!fileSearchEnabled.value || trimmed.length < FILE_SEARCH_MIN_CHARS) {
        if (seq === fileSearchSeq)
          fileResults.value = [];
        return;
      }
      try {
        const res = await searchFiles(trimmed);
        // 仅最新请求写入；过期结果直接丢弃（后端也会 cancel mdfind）
        if (seq === fileSearchSeq) {
          fileResults.value = res;
          logger.debug('launcher', `文件搜索: ${res.length} 条结果`);
        }
      }
      catch (e) {
        if (seq === fileSearchSeq) {
          logger.error('launcher', '文件搜索失败', e);
          fileResults.value = [];
        }
      }
    }, FILE_SEARCH_DEBOUNCE_MS);
  },
);

/** 关闭文件搜索时立即清空旧结果 */
watch(fileSearchEnabled, (enabled) => {
  if (!enabled)
    fileResults.value = [];
});

/** 构建键盘快捷键列表 */
const shortcuts = [
  {
    key: 'ArrowDown',
    skipWhen: () => showActionPanel.value || route.path !== '/',
    handler: () => {
      const max = displayResults.value.length - 1;
      if (max < 0)
        return;
      if (searchStore.selectedIndex < max)
        searchStore.selectedIndex++;
    },
    fireInInput: true,
  },
  {
    key: 'ArrowUp',
    skipWhen: () => showActionPanel.value || route.path !== '/',
    handler: () => {
      if (searchStore.selectedIndex > 0)
        searchStore.selectedIndex--;
    },
    fireInInput: true,
  },
  {
    key: 'Enter',
    skipWhen: () => showActionPanel.value || route.path !== '/',
    handler: () => {
      if (selectedItem.value) {
        void activateItem(selectedItem.value);
      }
    },
    fireInInput: true,
  },
  {
    key: 'Escape',
    skipWhen: () => showActionPanel.value || route.path !== '/',
    fireInInput: true,
    handler: () => {
      if (pastedImage.value) {
        clearPastedImage();
      }
      else if (searchStore.query) {
        searchStore.clearSearch();
        searchInputRef.value?.focus();
      }
      else {
        void handleHideWindow();
      }
    },
  },
  {
    key: 'k',
    meta: true,
    skipWhen: () => route.path !== '/',
    handler: () => {
      showActionPanel.value = !showActionPanel.value;
    },
  },
  {
    key: ',',
    meta: true,
    skipWhen: () => route.path !== '/',
    handler: () => {
      router.push('/settings');
    },
  },
];

/** 注册全局键盘快捷键 */
useKeyboard(shortcuts);

/** 拖拽与系统事件监听清理列表（须在 onMounted 前声明，供回调使用） */
const dragUnlisteners: (() => void)[] = [];

/**
 * 高可用搜索框聚焦保障（多层兜底，确保唤醒与点击时 100% 获得输入焦点）
 * @param selectAll 是否全选已有文本
 */
function focusSearchInput(selectAll = false) {
  if (route.path !== '/')
    return;

  nextTick(() => {
    if (route.path !== '/')
      return;
    searchInputRef.value?.focus();
    if (selectAll) {
      searchInputRef.value?.select();
    }
  });
  setTimeout(() => {
    if (route.path !== '/')
      return;
    searchInputRef.value?.focus();
    if (selectAll) {
      searchInputRef.value?.select();
    }
  }, 30);
}

/**
 * 全局按键捕获转发（Type-to-Search）
 * 无论当前焦点在列表还是背景，只要敲击任何可输入字符或退格键，自动聚焦并录入搜索框
 */
function handleGlobalKeyDown(event: KeyboardEvent) {
  if (route.path !== '/' || showActionPanel.value)
    return;

  const target = event.target as HTMLElement | null;
  const inputEl = searchInputRef.value?.getInputElement();

  // 若焦点已在搜索输入框，不干预原生输入
  if (target === inputEl)
    return;

  // 若焦点在其他输入表单元素，不干预
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    return;
  }

  // 排除系统修饰键与组合键（如 Cmd+C, Cmd+V, Cmd+K, Ctrl+C 等）
  if (event.metaKey || event.ctrlKey || event.altKey)
    return;

  // 排除导航键与功能键（保留上下选列表、回车确认、Esc 退出等）
  if (
    event.key === 'ArrowUp'
    || event.key === 'ArrowDown'
    || event.key === 'ArrowLeft'
    || event.key === 'ArrowRight'
    || event.key === 'Enter'
    || event.key === 'Escape'
    || event.key === 'Tab'
    || event.key === 'Home'
    || event.key === 'End'
    || event.key === 'PageUp'
    || event.key === 'PageDown'
  ) {
    return;
  }

  // 判断是否为打字意图（单字符、中文拼音输入法过程键、退格键）
  const isPrintableChar = event.key.length === 1;
  const isImeComposing = event.key === 'Process' || event.isComposing;
  const isBackspace = event.key === 'Backspace';

  if (isPrintableChar || isImeComposing || isBackspace) {
    inputEl?.focus();

    if (isBackspace) {
      if (searchStore.query.length > 0) {
        event.preventDefault();
        searchStore.query = searchStore.query.slice(0, -1);
      }
    }
    else if (isPrintableChar && !isImeComposing) {
      event.preventDefault();
      searchStore.query += event.key;
    }
  }
}

/** 挂载全局按键与焦点监听（仅在激活且处于 Launcher 时生效） */
function registerGlobalListeners() {
  window.removeEventListener('keydown', handleGlobalKeyDown, true);
  window.removeEventListener('focus', onWindowFocus);
  window.addEventListener('keydown', handleGlobalKeyDown, true);
  window.addEventListener('focus', onWindowFocus);
}

/** 注销全局按键与焦点监听 */
function unregisterGlobalListeners() {
  window.removeEventListener('keydown', handleGlobalKeyDown, true);
  window.removeEventListener('focus', onWindowFocus);
}

/** 点击主界面背景空白区时自动让搜索输入框获焦 */
function handleContainerClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null;
  if (target?.closest('button, a, input, textarea, [data-interactive]')) {
    return;
  }
  focusSearchInput();
}

/** 窗口获得系统焦点时的处理函数 */
function onWindowFocus() {
  if (route.path === '/') {
    focusSearchInput();
  }
}

/**
 * 清空主窗口所有搜索输入与状态（从插件返回或需要彻底重置时调用）
 */
function clearLauncherState() {
  searchStore.clearSearch();
  pastedImage.value = null;
  imagePluginMatches.value = [];
  sessionStorage.removeItem('fasty_pasted_image');
  fileResults.value = [];
  if (fileSearchTimer) {
    clearTimeout(fileSearchTimer);
    fileSearchTimer = null;
  }
  fileSearchSeq++;
  showActionPanel.value = false;
  showMatchPanel.value = false;
  contentMatchResults.value = [];
  matchPayload.value = '';
  visibleCount.value = DEFAULT_VISIBLE_COUNT;
}

/** Launcher 挂载时加载默认列表与设置 */
onMounted(async () => {
  // 挂载时立即保障聚焦搜索框与注册监听
  focusSearchInput();
  registerGlobalListeners();

  // 从插件返回（KeepAlive 首次也可能走这里）时揭开遮罩
  hideRouteCover();

  // 尽早注册插件索引就绪监听，避免 await 期间错过事件导致白屏空列表
  try {
    const unlistenIndex = await listen('plugin-index-ready', () => {
      void loadDefaultPluginItems();
      if (pluginsStore.plugins.length === 0) {
        void pluginsStore.loadPlugins(true);
      }
    });
    // 监听 Rust 后端广播的窗口唤醒事件（无论通过快捷键还是系统唤醒）
    const unlistenShown = await listen('fasty:window-shown', () => {
      if (route.path === '/') {
        focusSearchInput(true);
      }
    });
    const unlistenTauriFocus = await listen('tauri://focus', () => {
      if (route.path === '/') {
        focusSearchInput();
      }
    });
    dragUnlisteners.push(unlistenIndex, unlistenShown, unlistenTauriFocus);
  }
  catch {
    // 非 Tauri 环境忽略
  }

  if (!settingsStore.isLoaded) {
    void settingsStore.loadSettings();
  }
  void recentStore.load();
  if (pluginsStore.plugins.length === 0 && !pluginsStore.isLoading) {
    void pluginsStore.loadPlugins();
  }
  void loadDefaultPluginItems();
  clearLauncherState();

  // 通知后端：Launcher 首页已就绪（快捷键直达插件路径会另由 PluginView 再通知）
  try {
    await invoke('notify_launcher_ui_ready');
  }
  catch {
    // 非 Tauri 忽略
  }

  // 空闲时预热常用插件 chunk，降低首次进入白闪
  const preloadIds = ['clipboard-history', 'translator', 'ai-chat', 'memo', 'json-formatter', 'screenshot', 'calc-pad'];
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
  const runPreload = () => {
    for (const id of preloadIds) {
      void preloadPluginComponent(id);
    }
  };
  if (typeof idle === 'function') {
    idle(runPreload);
  }
  else {
    setTimeout(runPreload, 800);
  }

  // 确保窗口高度为标准高度（从矮窗/脏数据恢复）
  try {
    await invoke('set_expend_height', { height: STANDARD_HEIGHT });
  }
  catch {
    // 非 Tauri 忽略
  }

  // 监听 Tauri 文件拖入事件
  try {
    const unlisten = await listen<{ paths: string[] }>('tauri://drag-drop', (event) => {
      isDragOver.value = false;
      const paths = event.payload?.paths;
      if (paths && paths.length > 0) {
        void handleFileDrop(paths);
      }
    });
    const unlistenHover = await listen('tauri://drag-enter', () => {
      isDragOver.value = true;
    });
    const unlistenLeave = await listen('tauri://drag-leave', () => {
      isDragOver.value = false;
    });
    const unlistenOver = await listen('tauri://drag-over', () => {
      isDragOver.value = true;
    });
    // 防止拖放中断后遮罩卡住：窗口失焦时强制清除
    const clearDragOverlay = () => {
      isDragOver.value = false;
    };
    window.addEventListener('blur', clearDragOverlay);
    // 使用具名函数，确保 onUnmounted 时能正确 removeEventListener（AGENTS.md 第 12 节）
    const onVisibilityChange = () => {
      if (document.hidden)
        clearDragOverlay();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    // 在 onUnmounted 中会一并清理（因为组件会被完全卸载）
    dragUnlisteners.push(unlisten, unlistenHover, unlistenLeave, unlistenOver);
    dragUnlisteners.push(() => {
      window.removeEventListener('blur', clearDragOverlay);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    });
  }
  catch {
    // 非 Tauri 环境忽略
  }
});

onUnmounted(() => {
  if (fileSearchTimer)
    clearTimeout(fileSearchTimer);
  unregisterGlobalListeners();
  dragUnlisteners.forEach(fn => fn());
});

/** KeepAlive 从插件返回时揭开遮罩、清空状态并重新聚焦与绑定监听 */
onActivated(() => {
  hideRouteCover();
  clearLauncherState();
  registerGlobalListeners();
  focusSearchInput(false);
});

/** KeepAlive 进入后台（打开插件/设置等）时卸载监听，彻底释放全局按键与焦点控制权 */
onDeactivated(() => {
  unregisterGlobalListeners();
});
</script>

<template>
  <div class="launcher" :class="{ 'drag-over': isDragOver }" @click="handleContainerClick">
    <SearchInput
      ref="searchInputRef"
      v-model="searchStore.query"
      :pasted-image="pastedImage"
      @clear-image="clearPastedImage"
      @paste="handlePaste"
    />
    <!-- 搜索结果 / 最近使用列表 — 始终渲染 -->
    <SearchResults
      :results="displayResults"
      :file-results="hasQuery && !pastedImage ? fileResults : []"
      :selected-index="searchStore.selectedIndex"
      :is-loading="searchStore.isLoading"
      :section-label="
        pastedImage
          ? t('launcher.imageActionSection')
          : !hasQuery && recentStore.topRecent.length > 0
            ? t('common.recentUsage')
            : undefined
      "
      :empty-text="hasQuery ? t('launcher.noMatch') : t('launcher.typeToSearch')"
      @select="(index) => (searchStore.selectedIndex = index)"
      @activate="activateItem"
      @activate-file="activateFile"
      @reach-bottom="handleLoadMore"
    />

    <!-- 内容/文件/图片匹配结果面板 -->
    <div v-if="showMatchPanel" class="match-panel-overlay" @click="closeMatchPanel">
      <div class="match-panel" @click.stop>
        <div class="match-panel-header">
          <span class="match-panel-title">{{ t('launcher.selectPlugin', '选择要使用的功能') }}</span>
          <button class="match-panel-close" @click="closeMatchPanel">
            &times;
          </button>
        </div>
        <div class="match-panel-list">
          <button
            v-for="(result, idx) in contentMatchResults"
            :key="`${result.plugin_id}:${result.feature_code}:${idx}`"
            class="match-panel-item"
            @click="selectMatchResult(result)"
          >
            <span class="match-item-label">{{ result.label }}</span>
            <span class="match-item-plugin">{{ result.plugin_name }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 拖拽悬浮提示 -->
    <div v-if="isDragOver" class="drag-overlay">
      <div class="drag-hint">
        <span class="drag-icon">📂</span>
        <span>{{ t('launcher.dropFiles', '松开以匹配文件') }}</span>
      </div>
    </div>

    <!-- 超级面板已迁移到独立窗口 SuperPanelView.vue -->

    <ActionPanel :actions="actions" :visible="showActionPanel" @close="showActionPanel = false" />
  </div>
</template>

<style scoped>
.launcher {
  display: flex;
  flex-direction: column;
  height: 100%;
  position: relative;
  background: var(--color-bg-primary);
}

/* ── 拖拽悬浮提示 ── */
.launcher.drag-over {
  outline: 2px dashed var(--color-accent);
  outline-offset: -2px;
  border-radius: 16px;
}

.drag-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--color-bg-primary) 85%, transparent);
  border-radius: 16px;
  z-index: 100;
  pointer-events: none;
}

.drag-hint {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  color: var(--color-accent);
  font-size: 14px;
  font-weight: 500;
}

.drag-icon {
  font-size: 32px;
}

/* ── 内容匹配面板 ── */
.match-panel-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--color-bg-primary) 70%, transparent);
  z-index: 200;
  border-radius: 16px;
}

.match-panel {
  width: 340px;
  max-height: 400px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-lg, 12px);
  border: 1px solid var(--color-border-light);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.match-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid var(--color-border-light);
}

.match-panel-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.match-panel-close {
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 18px;
  cursor: pointer;
  padding: 0 4px;
  line-height: 1;
}

.match-panel-close:hover {
  color: var(--color-text-primary);
}

.match-panel-list {
  overflow-y: auto;
  padding: 4px;
}

.match-panel-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 8px 12px;
  border: none;
  background: transparent;
  border-radius: var(--radius-md, 6px);
  cursor: pointer;
  text-align: left;
  transition: background 0.1s;
}

.match-panel-item:hover {
  background: var(--color-bg-tertiary);
}

.match-item-label {
  font-size: 13px;
  color: var(--color-text-primary);
  font-weight: 500;
}

.match-item-plugin {
  font-size: 11px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

/* 超级面板样式已迁移到 SuperPanelView.vue */
</style>
