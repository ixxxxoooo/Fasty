<!-- @author ixxxxoooo -->
<!-- 剪贴板历史 — 搜索在标题栏、分类 + 清除同行、图片预览、钉到桌面 -->
<script setup lang="ts">
import type { AppSelectOption } from '@/components/common/AppSelect.vue';
import type { ClipboardCategory, ClipboardEntry } from '@/types';
import { convertFileSrc } from '@tauri-apps/api/core';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Effect, EffectState } from '@tauri-apps/api/window';
import {
  AppWindow,
  Check,
  ClipboardList,
  Copy,
  Eraser,
  File,
  FileText,
  Image,
  ListFilter,
  Pin,
  Settings,
  Star,
  StarOff,
  Trash2,
  X,
} from 'lucide-vue-next';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { useKeyboard } from '@/composables/useKeyboard';
import { fasty } from '@/services/fasty-api';
import {
  clearClipboardHistory,
  deleteClipboardEntry,
  getClipboardFavorites,
  getClipboardHistory,
  hideWindow,
  searchClipboard,
  simulatePaste,
  toggleClipboardFavorite,
  writeImageFileToClipboard,
  writeToClipboard,
} from '@/services/tauri';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';

const { t, locale } = useI18n();

/** 设置 store */
const settingsStore = useSettingsStore();

/** 历史条数下拉选项 */
const historyLimitOptions: AppSelectOption[] = [
  { value: 25, label: t('clipboard.settingsPanel.limitItems', { n: 25 }) },
  { value: 50, label: t('clipboard.settingsPanel.limitItems', { n: 50 }) },
  { value: 100, label: t('clipboard.settingsPanel.limitItems', { n: 100 }) },
  { value: 200, label: t('clipboard.settingsPanel.limitItems', { n: 200 }) },
  { value: 500, label: t('clipboard.settingsPanel.limitItems', { n: 500 }) },
];

/** 插件数据共享 */
const pluginData = inject<Record<string, string>>('pluginData', {});

/** 标题栏扩展区域引用（由 PluginView 提供）— 原始 Ref 对象 */
const headerExtraRef = inject<import('vue').Ref<HTMLElement | null>>('headerExtraRef');
/** 标题栏 DOM 元素（计算属性，方便模板使用） */
const headerExtraEl = computed(() => headerExtraRef?.value ?? null);

const entries = ref<ClipboardEntry[]>([]);
const searchQuery = ref('');
const selectedIndex = ref(0);
const isLoading = ref(false);
const copiedId = ref<number | null>(null);
const activeCategory = ref<ClipboardCategory>('all');

let copyTimer: ReturnType<typeof setTimeout> | null = null;
let searchTimer: ReturnType<typeof setTimeout> | null = null;
const itemRefs = ref<(HTMLElement | null)[]>([]);
/** 是否显示设置面板 */
const showSettingsPanel = ref(false);
/** 子输入框监听取消函数 */
let subInputUnlisten: (() => void) | null = null;

/** 分类标签列表 */
const categories = computed(() => [
  { key: 'all' as ClipboardCategory, label: t('clipboard.all'), icon: ListFilter },
  { key: 'text' as ClipboardCategory, label: t('clipboard.text'), icon: FileText },
  { key: 'image' as ClipboardCategory, label: t('clipboard.image'), icon: Image },
  { key: 'favorites' as ClipboardCategory, label: t('clipboard.favorites'), icon: Star },
]);

// 剪贴板历史为全局历史列表工具，搜索词作为即时过滤不持久化到 pluginData.content

/** 当前展示的条目列表 */
const displayEntries = computed(() => entries.value);

/** 选中的条目 */
const selectedEntry = computed(() => displayEntries.value[selectedIndex.value] ?? null);

/** 加载剪贴板数据 */
async function loadEntries() {
  isLoading.value = true;
  // 记录当前选中条目 id，刷新后尽量恢复到该条目（避免定时刷新把选中跳回第一行）
  const prevSelected = entries.value[selectedIndex.value] ?? null;
  try {
    if (searchQuery.value.trim()) {
      entries.value = await searchClipboard(searchQuery.value.trim());
    }
    else if (activeCategory.value === 'favorites') {
      entries.value = await getClipboardFavorites();
    }
    else {
      const typeFilter = activeCategory.value === 'all' ? undefined : activeCategory.value;
      entries.value = await getClipboardHistory(100, typeFilter);
    }
    restoreSelection(prevSelected?.id);
    logger.debug('clipboard', `加载 ${entries.value.length} 条记录`);
  }
  catch (e) {
    logger.error('clipboard', '加载剪贴板历史失败', e);
  }
  finally {
    isLoading.value = false;
  }
}

/**
 * 恢复选中项：
 * - 有原选中 id：优先定位到该条目；找不到且索引未越界则保持索引；越界则回退到末尾
 * - 无原选中（首次加载）：回到第一行
 * @param prevId 刷新前选中的条目 id
 */
function restoreSelection(prevId?: number) {
  if (prevId === undefined) {
    selectedIndex.value = 0;
    return;
  }
  const idx = entries.value.findIndex(e => e.id === prevId);
  if (idx >= 0) {
    selectedIndex.value = idx;
  }
  else if (selectedIndex.value >= entries.value.length) {
    selectedIndex.value = Math.max(0, entries.value.length - 1);
  }
}

/** 单击延迟定时器 — 用于区分单击复制与双击填充，避免首击重渲染打断 dblclick */
let clickDelayTimer: ReturnType<typeof setTimeout> | null = null;
/** 单击等待双击的间隔（ms），略高于系统默认双击阈值 */
const CLICK_DELAY_MS = 280;

/** 复制条目内容（写入系统剪贴板，可选跳过 UI 勾选反馈） */
async function copyEntry(entry: ClipboardEntry, opts?: { silent?: boolean }): Promise<boolean> {
  try {
    if (isImageFileEntry(entry)) {
      await writeImageFileToClipboard(entry.content.trim());
    }
    else if (entry.content.startsWith('data:image/')) {
      // 兼容旧版 base64 条目：走截图模块的 copy 命令
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('copy_image_to_clipboard', { data: entry.content });
    }
    else {
      await writeToClipboard(entry.content);
    }
    if (!opts?.silent) {
      copiedId.value = entry.id;
      if (copyTimer)
        clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (copiedId.value = null), 1500);
    }
    logger.debug('clipboard', `已复制: ${entry.content.slice(0, 30)}...`);
    return true;
  }
  catch (e) {
    logger.error('clipboard', '复制失败', e);
    return false;
  }
}

/**
 * 单击：先选中，延迟后再复制（若期间发生双击则取消复制）
 * @param entry 条目
 * @param index 列表下标
 */
function handleEntryClick(entry: ClipboardEntry, index: number) {
  selectedIndex.value = index;
  if (clickDelayTimer)
    clearTimeout(clickDelayTimer);
  clickDelayTimer = setTimeout(() => {
    clickDelayTimer = null;
    void copyEntry(entry);
  }, CLICK_DELAY_MS);
}

/**
 * 双击填充：取消挂起的单击复制，写入剪贴板后失焦并模拟 Cmd+V 到光标位置
 *
 * 完整流程：
 * 1. 取消单击延迟复制，避免首击重渲染打断双击
 * 2. 静默写入系统剪贴板（文本/图片/文件）
 * 3. hideWindow + simulatePaste：失焦 → 激活原应用 → 延时模拟 Cmd+V
 *
 * @param entry 选中的剪贴板条目
 * @param index 列表下标
 */
async function handleEntryDblClick(entry: ClipboardEntry, index: number) {
  selectedIndex.value = index;
  if (clickDelayTimer) {
    clearTimeout(clickDelayTimer);
    clickDelayTimer = null;
  }
  await pasteAndFill(entry);
}

/**
 * 将条目粘贴填充到宿主应用光标处
 * @param entry 剪贴板条目
 */
async function pasteAndFill(entry: ClipboardEntry) {
  try {
    // 0. 无辅助功能权限时主动弹系统授权框（模拟按键必需）
    try {
      const { getAccessibilityStatus, requestAccessibilityPermission } = await import('@/services/tauri');
      const status = await getAccessibilityStatus();
      if (!status.trusted) {
        logger.warn('clipboard', status.hint);
        await requestAccessibilityPermission();
      }
    }
    catch {
      // 非 Tauri / 旧构建忽略
    }

    // 1. 静默写入剪贴板（避免 copiedId 重渲染干扰）
    const ok = await copyEntry(entry, { silent: true });
    if (!ok)
      return;
    // 2. 隐藏 Launcher 窗口（视觉上立刻交还）
    await hideWindow();
    // 3. 同步失焦 + 等待焦点切回后模拟 Cmd+V（250ms）
    await simulatePaste(250);
    logger.info('clipboard', `已自动填充: ${entry.content.slice(0, 30)}...`);
  }
  catch (e) {
    logger.error('clipboard', '填充失败', e);
  }
}

/** 删除条目 */
async function deleteEntry(id: number) {
  try {
    await deleteClipboardEntry(id);
    entries.value = entries.value.filter(e => e.id !== id);
    if (selectedIndex.value >= entries.value.length) {
      selectedIndex.value = Math.max(0, entries.value.length - 1);
    }
  }
  catch (e) {
    logger.error('clipboard', '删除失败', e);
  }
}

/** 清空全部历史 */
async function clearAll() {
  try {
    await clearClipboardHistory();
    await loadEntries();
  }
  catch (e) {
    logger.error('clipboard', '清空失败', e);
  }
}

/** 切换收藏 */
async function toggleFavorite(id: number) {
  try {
    await toggleClipboardFavorite(id);
    if (activeCategory.value === 'favorites') {
      // 收藏分类下：取消收藏立即从列表移除
      entries.value = entries.value.filter(e => e.id !== id);
    }
    else {
      const entry = entries.value.find(e => e.id === id);
      if (entry)
        entry.is_favorited = !entry.is_favorited;
    }
  }
  catch (e) {
    logger.error('clipboard', '切换收藏失败', e);
  }
}

/**
 * 钉到桌面 — 创建独立透明浮窗展示内容
 * 文本：以文本卡片形式展示
 * 图片：按原始大小展示
 * @param entry 剪贴板条目
 */
async function pinToDesktop(entry: ClipboardEntry) {
  try {
    const label = `pin-${entry.id}-${Date.now()}`;
    const isImage = isImageContent(entry);

    // 根据内容类型计算窗口大小
    let winWidth = 360;
    let winHeight = 240;

    if (isImage) {
      winWidth = 400;
      winHeight = 300;
    }
    else {
      const lineCount = entry.content.split('\n').length;
      const maxLineLen = Math.max(...entry.content.split('\n').map(l => l.length));
      winWidth = Math.min(600, Math.max(280, maxLineLen * 8 + 40));
      winHeight = Math.min(500, Math.max(120, lineCount * 22 + 60));
    }

    // 序列化数据到 URL query
    const dataParam = encodeURIComponent(
      JSON.stringify({
        content: entry.content,
        type: entry.content_type,
      }),
    );
    const pinUrl = `/#/pin?data=${dataParam}`;

    const win = new WebviewWindow(label, {
      url: pinUrl,
      title: t('clipboard.pinWindowTitle'),
      width: winWidth,
      height: winHeight,
      decorations: false,
      transparent: true,
      alwaysOnTop: true,
      shadow: true,
      resizable: true,
      visible: true,
      windowEffects: {
        effects: [Effect.HudWindow],
        radius: 12,
        state: EffectState.Active,
      },
    });

    win.once('tauri://error', (err) => {
      logger.error('clipboard', `钉住窗口创建失败`, err);
    });

    logger.info('clipboard', `已钉到桌面: ${label}`);
  }
  catch (e) {
    logger.error('clipboard', '钉到桌面失败', e);
  }
}

/** 切换分类 */
function switchCategory(category: ClipboardCategory) {
  activeCategory.value = category;
  searchQuery.value = '';
  void fasty.setSubInputValue('');
  void loadEntries();
}

/** 搜索防抖 */
function handleSearchInput() {
  if (searchTimer)
    clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void loadEntries(), 200);
}

/** 判断是否为落盘图片路径条目 */
function isImageFileEntry(entry: ClipboardEntry): boolean {
  if (entry.content_type !== 'image')
    return false;
  const c = entry.content.trim();
  return c.startsWith('/') && !c.startsWith('data:');
}

/** 判断内容是否为图片（落盘路径 / base64 / URL） */
function isImageContent(entry: ClipboardEntry): boolean {
  if (entry.content_type === 'image')
    return true;
  const content = entry.content.trim();
  return (
    content.startsWith('data:image/') || /^https?:\/\/.+\.(png|jpg|jpeg|gif|webp|svg|bmp|ico)(\?.*)?$/i.test(content)
  );
}

/** 图片预览 src：路径走 asset 协议，旧 base64 原样使用 */
function imagePreviewSrc(entry: ClipboardEntry): string {
  const c = entry.content.trim();
  if (c.startsWith('data:image/') || c.startsWith('http'))
    return c;
  if (c.startsWith('/'))
    return convertFileSrc(c);
  return c;
}

/** 判断内容是否为文件路径（非剪贴板图片） */
function isFilePath(entry: ClipboardEntry): boolean {
  if (entry.content_type === 'image')
    return false;
  if (entry.content_type === 'file')
    return true;
  const content = entry.content.trim();
  return content.startsWith('/') && !content.includes('\n') && content.length < 500;
}

/** 获取文件名（从路径中提取） */
function getFileName(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1] || path;
}

/** 解析可能为 SQLite UTC 格式的时间串 */
function parseDate(dateStr: string): Date {
  if (!dateStr)
    return new Date();
  let s = dateStr.trim();
  // 兼容 SQLite 'YYYY-MM-DD HH:mm:ss' 格式，转为 UTC ISO 字符串以准确计算本地时间
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    s = `${s.replace(' ', 'T')}Z`;
  }
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) {
    s = `${s}Z`;
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? new Date(dateStr) : d;
}

/** 格式化时间显示 */
function formatTime(dateStr: string): string {
  const date = parseDate(dateStr);
  if (isNaN(date.getTime()))
    return dateStr;
  const now = new Date();
  const diff = Math.max(0, now.getTime() - date.getTime());
  if (diff < 60000)
    return t('clipboard.justNow');
  if (diff < 3600000)
    return t('clipboard.minutesAgo', { n: Math.floor(diff / 60000) });
  if (diff < 86400000)
    return t('clipboard.hoursAgo', { n: Math.floor(diff / 3600000) });
  const dateLocale = locale.value.startsWith('zh') ? 'zh-CN' : 'en-US';
  return date.toLocaleDateString(dateLocale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 内容类型显示标签 */
function contentTypeLabel(type: string): string {
  const keyMap: Record<string, string> = {
    text: 'clipboard.text',
    image: 'clipboard.image',
    link: 'clipboard.link',
    code: 'clipboard.code',
    file: 'common.file',
  };
  const key = keyMap[type];
  return key ? t(key) : type;
}

/** 截断长文本 */
function truncate(text: string, maxLen = 120): string {
  return text.length <= maxLen ? text : `${text.slice(0, maxLen)}...`;
}

/** 选中项变化时滚动到可见区域 */
watch(selectedIndex, async () => {
  await nextTick();
  const el = itemRefs.value[selectedIndex.value];
  el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});

/** 键盘快捷键 */
useKeyboard([
  {
    key: 'ArrowDown',
    fireInInput: true,
    handler: () => {
      if (selectedIndex.value < displayEntries.value.length - 1)
        selectedIndex.value++;
    },
  },
  {
    key: 'ArrowUp',
    fireInInput: true,
    handler: () => {
      if (selectedIndex.value > 0)
        selectedIndex.value--;
    },
  },
  {
    key: 'Enter',
    meta: true,
    fireInInput: true,
    handler: () => {
      if (selectedEntry.value)
        void pasteAndFill(selectedEntry.value);
    },
  },
  {
    // 回车 = 复制并直接插入到光标位置（与双击一致）
    key: 'Enter',
    fireInInput: true,
    handler: () => {
      if (selectedEntry.value)
        void pasteAndFill(selectedEntry.value);
    },
  },
  {
    key: 'Delete',
    handler: () => {
      if (selectedEntry.value)
        void deleteEntry(selectedEntry.value.id);
    },
  },
  {
    key: 'f',
    meta: true,
    fireInInput: true,
    handler: () => {
      if (selectedEntry.value)
        void toggleFavorite(selectedEntry.value.id);
    },
  },
  {
    key: 'Escape',
    fireInInput: true,
    handler: () => {
      if (showSettingsPanel.value)
        showSettingsPanel.value = false;
    },
  },
]);

/** 定时刷新列表与剪贴板实时监听 */
let refreshTimer: ReturnType<typeof setInterval> | null = null;
let clipboardChangeUnlisten: (() => void) | null = null;

/** 初始命令（launcher / 快捷键 / 超级面板直达时传入，如 features.code） */
const initialCommand = inject<import('vue').ComputedRef<string>>('initialCommand');

/** 窗口再次唤醒事件监听注销函数 */
let windowShownUnlisten: (() => void) | null = null;

onMounted(async () => {
  // 剪贴板历史作为系统历史管理工具，不需要保留搜索词持久化；清理可能残留的历史 content 脏数据
  if (pluginData && 'content' in pluginData) {
    delete pluginData.content;
  }
  searchQuery.value = '';

  // 使用子输入框
  subInputUnlisten = await fasty.setSubInput(
    ({ text }) => {
      searchQuery.value = text;
      handleSearchInput();
    },
    t('clipboard.searchPlaceholder'),
    true,
  );

  // 保证初始唤起时子输入框为空，展示全量历史记录
  void fasty.setSubInputValue('');

  // 指令直达：搜「剪贴板收藏 / 收藏」进入时自动切到收藏分类
  if (initialCommand?.value === 'favorites') {
    activeCategory.value = 'favorites';
    searchQuery.value = '';
    void fasty.setSubInputValue('');
  }

  await loadEntries();

  // 监听系统剪贴板变化事件，实时刷新列表（置顶重复制条目或插入新条目）
  clipboardChangeUnlisten = await fasty.clipboard.onClipboardChange(() => {
    if (!searchQuery.value.trim())
      void loadEntries();
  });

  refreshTimer = setInterval(() => {
    if (!searchQuery.value.trim())
      void loadEntries();
  }, 3000);

  // 监听主窗口重新唤起显示事件：每次唤醒均重置搜索框为空并重新拉取最新条目
  try {
    const { listen } = await import('@tauri-apps/api/event');
    windowShownUnlisten = await listen('fasty:window-shown', () => {
      if (searchQuery.value) {
        searchQuery.value = '';
        void fasty.setSubInputValue('');
      }
      void loadEntries();
    });
  }
  catch {
    // 非 Tauri 环境忽略
  }
});

onUnmounted(() => {
  if (subInputUnlisten)
    subInputUnlisten();
  if (clipboardChangeUnlisten)
    clipboardChangeUnlisten();
  if (windowShownUnlisten)
    windowShownUnlisten();
  void fasty.removeSubInput();
  if (copyTimer)
    clearTimeout(copyTimer);
  if (clickDelayTimer)
    clearTimeout(clickDelayTimer);
  if (searchTimer)
    clearTimeout(searchTimer);
  if (refreshTimer)
    clearInterval(refreshTimer);
});
</script>

<template>
  <div class="clipboard-history">
    <!-- 设置按钮 Teleport 到标题栏 -->
    <Teleport v-if="headerExtraEl" :to="headerExtraEl!">
      <div class="header-extra-inner">
        <button
          class="header-settings-btn"
          :class="{ active: showSettingsPanel }"
          :title="$t('clipboard.settings')"
          @click="showSettingsPanel = !showSettingsPanel"
        >
          <Settings :size="14" />
        </button>
      </div>
    </Teleport>

    <!-- 设置面板 — 覆盖在插件内容上方 -->
    <Transition name="settings-slide">
      <div v-if="showSettingsPanel" class="settings-overlay" @click.self="showSettingsPanel = false">
        <div class="settings-panel">
          <div class="settings-panel-header">
            <h3 class="settings-panel-title">
              {{ $t('clipboard.settingsPanel.title') }}
            </h3>
            <button class="settings-panel-close" :title="$t('common.close')" @click="showSettingsPanel = false">
              <X :size="14" />
            </button>
          </div>

          <div class="setting-group">
            <div class="setting-row">
              <div class="setting-info">
                <ClipboardList :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('clipboard.settingsPanel.recordHistory') }}</span>
                  <span class="setting-desc">{{ $t('clipboard.settingsPanel.recordHistoryDesc') }}</span>
                </div>
              </div>
              <label class="toggle">
                <input
                  type="checkbox"
                  :checked="settingsStore.clipboardEnabled"
                  @change="
                    settingsStore.updateSetting(
                      'clipboard_enabled',
                      ($event.target as HTMLInputElement).checked ? 'true' : 'false',
                    )
                  "
                >
                <span class="toggle-slider" />
              </label>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <Settings :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('clipboard.settingsPanel.retention') }}</span>
                  <span class="setting-desc">{{ $t('clipboard.settingsPanel.retentionStrategyDesc') }}</span>
                </div>
              </div>
              <div class="retention-radios">
                <label class="radio-opt">
                  <input
                    type="radio"
                    name="clip-retention"
                    :checked="settingsStore.clipboardRetention === 'count'"
                    @change="settingsStore.updateSetting('clipboard_retention', 'count')"
                  >
                  {{ $t('clipboard.settingsPanel.countLimit') }}
                </label>
                <label class="radio-opt">
                  <input
                    type="radio"
                    name="clip-retention"
                    :checked="settingsStore.clipboardRetention === 'days'"
                    @change="settingsStore.updateSetting('clipboard_retention', 'days')"
                  >
                  {{ $t('clipboard.settingsPanel.last30DaysShort') }}
                </label>
              </div>
            </div>

            <div v-if="settingsStore.clipboardRetention === 'count'" class="setting-row">
              <div class="setting-info">
                <Settings :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('clipboard.settingsPanel.historyCount') }}</span>
                  <span class="setting-desc">{{ $t('clipboard.settingsPanel.historyCountDesc') }}</span>
                </div>
              </div>
              <AppSelect
                :model-value="settingsStore.clipboardLimit"
                :options="historyLimitOptions"
                @change="settingsStore.updateSetting('clipboard_limit', String($event))"
              />
            </div>

            <div v-else class="setting-row">
              <div class="setting-info">
                <ClipboardList :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('clipboard.settingsPanel.keepLast30Days') }}</span>
                  <span class="setting-desc">{{ $t('clipboard.settingsPanel.keepLast30DaysDesc') }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 分类标签栏 + 清除按钮同行 -->
    <div class="category-bar">
      <div class="category-tabs">
        <button
          v-for="cat in categories"
          :key="cat.key"
          class="category-tab"
          :class="[{ active: activeCategory === cat.key }]"
          @click="switchCategory(cat.key)"
        >
          <component :is="cat.icon" :size="13" />
          <span>{{ cat.label }}</span>
        </button>
      </div>
      <button
        class="clear-btn"
        :disabled="entries.length === 0"
        :title="$t('clipboard.clearHistoryKeepPinned')"
        @click="clearAll"
      >
        <Eraser :size="13" />
      </button>
    </div>

    <!-- 加载中 -->
    <div v-if="isLoading && entries.length === 0" class="empty-state">
      {{ $t('common.loading') }}
    </div>

    <!-- 空状态 -->
    <div v-else-if="displayEntries.length === 0" class="empty-state">
      <div class="empty-content">
        <p v-if="activeCategory === 'favorites' && !searchQuery">
          {{ $t('clipboard.noFavorites') }}
        </p>
        <p v-else>
          {{ searchQuery ? $t('clipboard.noMatch') : $t('clipboard.noHistory') }}
        </p>
        <p v-if="!searchQuery" class="empty-hint">
          {{ $t('clipboard.emptyHint') }}
        </p>
      </div>
    </div>

    <!-- 条目列表 -->
    <ul v-else class="entry-list">
      <li
        v-for="(entry, index) in displayEntries"
        :key="entry.id"
        :ref="(el) => (itemRefs[index] = el as HTMLElement | null)"
        class="entry-item"
        :class="[
          {
            pinned: entry.is_pinned,
            favorited: entry.is_favorited,
            selected: index === selectedIndex,
          },
        ]"
        @click="handleEntryClick(entry, index)"
        @dblclick="handleEntryDblClick(entry, index)"
        @mousedown.prevent
      >
        <!-- 内容区 -->
        <div class="entry-content">
          <!-- 图片预览 -->
          <div v-if="isImageContent(entry)" class="entry-image-preview">
            <img :src="imagePreviewSrc(entry)" :alt="$t('clipboard.imagePreview')" class="preview-img">
          </div>

          <!-- 文件路径展示 -->
          <div v-else-if="isFilePath(entry)" class="entry-file">
            <File :size="14" class="file-icon" />
            <div class="file-info">
              <span class="file-name">{{ getFileName(entry.content.trim()) }}</span>
              <span class="file-path">{{ entry.content.trim() }}</span>
            </div>
          </div>

          <!-- 普通文本 -->
          <p v-else class="entry-text">
            {{ truncate(entry.content) }}
          </p>

          <!-- 元信息 -->
          <div class="entry-meta">
            <span v-if="entry.is_favorited" class="entry-badge fav">
              <Star :size="10" /> {{ $t('clipboard.favorited') }}
            </span>
            <span
              v-if="entry.source_app"
              class="entry-source"
              :title="$t('clipboard.sourceApp', { app: entry.source_app })"
            >
              <AppWindow :size="10" class="source-icon" />
              <span class="source-name">{{ entry.source_app }}</span>
            </span>
            <span class="entry-time">{{ formatTime(entry.created_at) }}</span>
            <span v-if="entry.content_type !== 'text'" class="entry-type-badge">
              {{ contentTypeLabel(entry.content_type) }}
            </span>
          </div>
        </div>

        <!-- 操作按钮 -->
        <div class="entry-actions">
          <button
            class="action-btn"
            :title="entry.is_favorited ? $t('common.unfavorite') : $t('common.favorite')"
            @click.stop="toggleFavorite(entry.id)"
          >
            <StarOff v-if="entry.is_favorited" :size="14" class="fav-icon" />
            <Star v-else :size="14" />
          </button>
          <button class="action-btn" :title="$t('clipboard.pinToDesktop')" @click.stop="pinToDesktop(entry)">
            <Pin :size="14" />
          </button>
          <button class="action-btn" :title="$t('common.copy')" @click.stop="copyEntry(entry)">
            <Check v-if="copiedId === entry.id" :size="14" class="copied-icon" />
            <Copy v-else :size="14" />
          </button>
          <button class="action-btn" :title="$t('common.delete')" @click.stop="deleteEntry(entry.id)">
            <Trash2 :size="14" />
          </button>
        </div>
      </li>
    </ul>

    <!-- 底部状态栏 -->
    <div class="status-bar">
      <span class="status-item">{{ $t('clipboard.recordCount', { n: displayEntries.length }) }}</span>
      <span class="status-hint">
        <kbd>↑↓</kbd> {{ $t('clipboard.statusNavigate') }} <kbd>↵</kbd> {{ $t('clipboard.statusCopy') }}
        <kbd>{{ $t('clipboard.statusEnter') }} / {{ $t('clipboard.statusDblClick') }}</kbd>
        {{ $t('clipboard.statusPaste') }} <kbd>⌘F</kbd> {{ $t('clipboard.statusFavorite') }} <kbd>⌫</kbd>
        {{ $t('clipboard.statusDelete') }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.clipboard-history {
  display: flex;
  flex-direction: column;
  height: 100%;
  position: relative;
}

/* ─── 标题栏扩展区域 ─── */
.header-extra-inner {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-width: 0;
}
.header-settings-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-md);
  cursor: pointer;
  flex-shrink: 0;
  transition: all 0.1s;
}
.header-settings-btn:hover,
.header-settings-btn.active {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.header-settings-btn.active {
  color: var(--color-accent);
}

/* ─── 分类标签栏 ─── */
.category-bar {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 10px;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
}
.category-tabs {
  display: flex;
  gap: 2px;
  flex: 1;
  overflow-x: auto;
}
.category-tab {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 12px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.1s;
}
.category-tab:hover {
  color: var(--color-text-primary);
  background: var(--color-bg-tertiary);
}
.category-tab.active {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  font-weight: 600;
}
.clear-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  flex-shrink: 0;
  transition: all 0.1s;
}
.clear-btn:hover:not(:disabled) {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.clear-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

/* ─── 空状态 ─── */
.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-tertiary);
  font-size: 14px;
}
.empty-content {
  text-align: center;
}
.empty-hint {
  margin-top: 8px;
  font-size: 12px;
}

/* ─── 条目列表 ─── */
.entry-list {
  list-style: none;
  flex: 1;
  overflow-y: auto;
}

.entry-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border-light);
  cursor: pointer;
  transition: background 0.1s;
}
.entry-item:hover {
  background: var(--color-bg-secondary);
}
.entry-item.selected {
  background: color-mix(in srgb, var(--color-accent) 8%, transparent);
}
.entry-item.pinned {
  border-left: 2px solid var(--color-accent);
}
.entry-item.favorited {
  border-left: 2px solid var(--color-warning);
}

.entry-content {
  flex: 1;
  min-width: 0;
}

/* 文本 */
.entry-text {
  font-size: 13px;
  color: var(--color-text-primary);
  line-height: 1.4;
  word-break: break-all;
  user-select: text;
  margin-bottom: 3px;
}

/* 图片预览 */
.entry-image-preview {
  margin-bottom: 4px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  max-height: 120px;
}
.preview-img {
  max-width: 100%;
  max-height: 120px;
  object-fit: contain;
  border-radius: var(--radius-sm);
  background: var(--color-bg-tertiary);
}

/* 文件展示 */
.entry-file {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
}
.file-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}
.file-info {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.file-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.file-path {
  font-size: 11px;
  color: var(--color-text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 元信息 */
.entry-meta {
  display: flex;
  gap: 6px;
  font-size: 11px;
  color: var(--color-text-tertiary);
  align-items: center;
}
.entry-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0 5px;
  border-radius: var(--radius-sm);
  font-size: 10px;
  font-weight: 500;
}
.entry-badge.fav {
  background: color-mix(in srgb, var(--color-warning) 12%, transparent);
  color: var(--color-warning);
}
.entry-source {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 5px;
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
  font-size: 10px;
  color: var(--color-text-secondary);
  max-width: 140px;
  user-select: none;
}
.entry-source .source-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.entry-source .source-icon {
  opacity: 0.7;
  flex-shrink: 0;
}
.entry-type-badge {
  padding: 0 4px;
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
  font-size: 10px;
}

/* 操作按钮 */
.entry-actions {
  display: flex;
  gap: 2px;
  opacity: 0;
  transition: opacity 0.1s;
  flex-shrink: 0;
}
.entry-item:hover .entry-actions,
.entry-item.selected .entry-actions {
  opacity: 1;
}
.action-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.action-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.fav-icon {
  color: var(--color-warning);
}
.copied-icon {
  color: var(--color-success);
}

/* ─── 底部状态栏 ─── */
.status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 12px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  font-size: 11px;
  flex-shrink: 0;
}
.status-item {
  color: var(--color-text-tertiary);
}
.status-hint {
  display: flex;
  gap: 8px;
  color: var(--color-text-tertiary);
}
.status-hint kbd {
  display: inline-block;
  padding: 0 4px;
  font-size: 10px;
  font-family: var(--font-mono);
  background: var(--color-bg-tertiary);
  border-radius: 2px;
  border: 1px solid var(--color-border);
}

/* ─── 设置面板 ─── */
.settings-overlay {
  position: absolute;
  inset: 0;
  z-index: 10;
  background: color-mix(in srgb, var(--color-bg-primary) 60%, transparent);
  backdrop-filter: blur(2px);
  display: flex;
  flex-direction: column;
}
.settings-panel {
  background: var(--color-bg-secondary);
  border-bottom: 1px solid var(--color-border-light);
  box-shadow: var(--shadow-md);
  padding: 12px 16px 4px;
}
.settings-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.settings-panel-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-primary);
}
.settings-panel-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.settings-panel-close:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.setting-group {
  display: flex;
  flex-direction: column;
}
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 0;
  gap: 16px;
  border-bottom: 1px solid color-mix(in srgb, var(--color-border-light) 50%, transparent);
}
.setting-row:last-child {
  border-bottom: none;
}
.setting-info {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
}
.setting-row-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}
.setting-label {
  display: block;
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-primary);
}
.setting-desc {
  display: block;
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.setting-select {
  padding: 5px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
  min-width: 100px;
  cursor: pointer;
  flex-shrink: 0;
}
.retention-radios {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-end;
  flex-shrink: 0;
}
.radio-opt {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--color-text-secondary);
  cursor: pointer;
  white-space: nowrap;
}
.radio-opt input {
  accent-color: var(--color-accent);
}
.toggle {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
  cursor: pointer;
  flex-shrink: 0;
}
.toggle input {
  opacity: 0;
  width: 0;
  height: 0;
}
.toggle-slider {
  position: absolute;
  inset: 0;
  background: var(--color-bg-tertiary);
  border-radius: 12px;
  transition: background 0.2s;
}
.toggle-slider::before {
  content: '';
  position: absolute;
  width: 20px;
  height: 20px;
  left: 2px;
  bottom: 2px;
  background: #ffffff;
  border-radius: 50%;
  transition: transform 0.2s;
  box-shadow: var(--shadow-sm);
}
.toggle input:checked + .toggle-slider {
  background: var(--color-accent);
}
.toggle input:checked + .toggle-slider::before {
  transform: translateX(20px);
}

/* 设置面板滑入动画 */
.settings-slide-enter-active,
.settings-slide-leave-active {
  transition: opacity 0.15s ease;
}
.settings-slide-enter-active .settings-panel,
.settings-slide-leave-active .settings-panel {
  transition: transform 0.15s ease;
}
.settings-slide-enter-from,
.settings-slide-leave-to {
  opacity: 0;
}
.settings-slide-enter-from .settings-panel,
.settings-slide-leave-to .settings-panel {
  transform: translateY(-8px);
}
</style>
