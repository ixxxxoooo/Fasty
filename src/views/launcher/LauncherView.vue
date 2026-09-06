<!-- @author ixxxxoooo -->
<!-- Launcher 主页面 — 搜索入口与结果导航 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useSearchStore } from '@/stores/search';
import { useSettingsStore } from '@/stores/settings';
import { usePluginsStore } from '@/stores/plugins';
import { useRecentStore } from '@/stores/recent';
import { useKeyboard, formatShortcut } from '@/composables/useKeyboard';
import { hideWindow, matchContent, matchFiles, matchImage, matchContentAll, openApp, searchFiles } from '@/services/tauri';
import { logger } from '@/utils/logger';
import { buildPluginSearchItems } from '@/utils/builtinPluginItems';
import SearchInput from '@/components/search/SearchInput.vue';
import SearchResults from '@/components/search/SearchResults.vue';
import ActionPanel from '@/components/action-panel/ActionPanel.vue';
import type { ContentMatchResult, FileResult, SearchItem, ActionItem } from '@/types';
import { listen } from '@tauri-apps/api/event';

/** 主窗标准高度 */
const STANDARD_HEIGHT = 560;

const { t } = useI18n();
const router = useRouter();
const searchStore = useSearchStore();
const settingsStore = useSettingsStore();
const pluginsStore = usePluginsStore();
const recentStore = useRecentStore();
const searchInputRef = ref<InstanceType<typeof SearchInput> | null>(null);
const showActionPanel = ref(false);
const fileResults = ref<FileResult[]>([]);

/** 文件/图片/内容匹配结果面板 */
const contentMatchResults = ref<ContentMatchResult[]>([]);
const showMatchPanel = ref(false);
const matchPayload = ref<string | string[]>('');
const matchPayloadType = ref<'text' | 'files' | 'img'>('text');

/** 拖拽状态 */
const isDragOver = ref(false);

/** 超级面板状态 */
const showSuperPanel = ref(false);
const superPanelText = ref('');
const superPanelMatches = ref<ContentMatchResult[]>([]);
const superPanelWindowInfo = ref<{ app_name: string; window_title: string } | null>(null);
const superPanelIndex = ref(0);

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

/** 内置插件全量搜索项（对齐 Rust 索引规则，仅 builtin） */
const builtinPluginItems = computed<SearchItem[]>(() =>
  buildPluginSearchItems(pluginsStore.plugins),
);

/**
 * 展示列表：
 * - 有搜索词 → 搜索结果 + 计算器推送
 * - 无搜索词 → 最近使用（倒序）置顶 + 内置插件全量（懒加载分页）
 */
const displayResults = computed(() => {
  if (hasQuery.value) {
    const push = searchStore.pushResults;
    if (push.length === 0) return searchStore.results;
    return [...push, ...searchStore.results];
  }
  const recent = recentStore.topRecent.map((item) => ({
    ...item,
    subtitle: item.subtitle || t('common.recentUsage'),
  }));
  // 内置插件中去重最近使用已有的条目，避免重复显示
  const recentIds = new Set(recent.map((i) => i.id));
  const builtins = builtinPluginItems.value.filter((i) => !recentIds.has(i.id));
  return [...recent, ...builtins.slice(0, visibleCount.value)];
});

/** 滚动接近底部时加载更多内置插件 */
function handleLoadMore() {
  if (hasQuery.value) return;
  if (visibleCount.value >= builtinPluginItems.value.length) return;
  visibleCount.value += LOAD_MORE_STEP;
}

/** 退出搜索回到默认列表时，重置分页与选中索引 */
watch(hasQuery, (has) => {
  if (!has) {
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
  logger.info('launcher', `激活项: ${item.title} (${item.item_type})`);
  void recentStore.record(item);

  // mainPush 推送结果 — 复制到剪贴板
  if (item.item_type === 'push') {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      // 计算结果取 "= xxx" 后面的值
      const text = item.id === '__calc_result__'
        ? item.title.replace(/^=\s*/, '')
        : item.title.replace(/\.\.\.$/,'');
      await invoke('write_to_clipboard', { content: text, contentType: 'text' });
      logger.info('launcher', `已复制推送结果: ${text}`);
      await handleHideWindow();
    } catch (e) {
      logger.error('launcher', '复制推送结果失败', e);
    }
    return;
  }

  if (item.item_type === 'app') {
    try {
      await openApp(item.subtitle);
      await handleHideWindow();
    } catch (e) {
      logger.error('launcher', '打开应用失败', e);
    }
  } else if (item.item_type === 'web-quick' || (item.plugin_id === 'web-launcher' && item.id.includes(':'))) {
    // 网页快开条目：隐藏窗口后直接打开；输入框里「bd hello」会把 hello 作为关键字
    const parts = item.id.split(':');
    const featureId = parts.length > 1 ? parts[1] : '';
    if (!featureId) return;

    const rawQuery = searchStore.query.trim();
    let payload = '';
    const kw = (item.keywords || []).find((k) => k.length <= 8) || '';
    if (kw) {
      const lower = rawQuery.toLowerCase();
      const kwLower = kw.toLowerCase();
      if (lower.startsWith(kwLower + ' ')) {
        payload = rawQuery.slice(kw.length).trim();
      } else if (lower.startsWith(featureId.toLowerCase() + ' ')) {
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
    } catch (e) {
      logger.error('launcher', `网页快开失败: ${featureId}`, e);
    }
  } else if (item.plugin_id) {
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
      } catch (e) {
        logger.error('launcher', `mainHide 命令执行失败: ${commandName}`, e);
      }
    } else {
      // 普通命令：跳转到插件页面，传递命令参数
      const query = commandName ? { command: commandName } : {};
      router.push({ path: `/plugin/${item.plugin_id}`, query });
    }
  } else if (item.item_type === 'setting') {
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
  } catch (e) {
    logger.error('launcher', '打开文件失败', e);
  }
}

/**
 * 处理粘贴事件 — 检测内容是否匹配插件
 * 支持文本粘贴和图片粘贴
 * @param event 剪贴板事件
 */
async function handlePaste(event: ClipboardEvent) {
  // 优先检测图片粘贴（img 类型匹配）
  const items = event.clipboardData?.items;
  if (items) {
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        event.preventDefault();
        try {
          const results = await matchImage();
          if (results.length > 0) {
            if (results.length === 1) {
              // 只有一个匹配，直接进入
              router.push({
                path: `/plugin/${results[0].plugin_id}`,
                query: { command: results[0].feature_code, matchType: 'img' },
              });
            } else {
              // 多个匹配，显示选择面板
              contentMatchResults.value = results;
              matchPayload.value = '';
              matchPayloadType.value = 'img';
              showMatchPanel.value = true;
            }
          }
        } catch (e) {
          logger.error('launcher', '图片匹配失败', e);
        }
        return;
      }
    }
  }

  // 文本粘贴匹配
  const text = event.clipboardData?.getData('text/plain')?.trim();
  if (!text) return;

  try {
    // 使用新的 matchContentAll 获取所有匹配结果
    const results = await matchContentAll(text);
    if (results.length > 0) {
      event.preventDefault();
      if (results.length === 1) {
        router.push({
          path: `/plugin/${results[0].plugin_id}`,
          query: { command: results[0].feature_code, initialContent: text, matchType: results[0].match_type },
        });
      } else {
        contentMatchResults.value = results;
        matchPayload.value = text;
        matchPayloadType.value = 'text';
        showMatchPanel.value = true;
      }
    }
  } catch (e) {
    logger.error('launcher', '内容匹配失败', e);
  }
}

/**
 * 处理文件拖入事件（通过 Tauri drag-drop 协议）
 * @param paths 拖入的文件路径列表
 */
async function handleFileDrop(paths: string[]) {
  if (paths.length === 0) return;
  logger.info('launcher', `文件拖入: ${paths.length} 个文件`);
  isDragOver.value = false;

  try {
    const results = await matchFiles(paths);
    if (results.length > 0) {
      if (results.length === 1) {
        router.push({
          path: `/plugin/${results[0].plugin_id}`,
          query: {
            command: results[0].feature_code,
            matchType: 'files',
            files: JSON.stringify(paths),
          },
        });
      } else {
        contentMatchResults.value = results;
        matchPayload.value = paths;
        matchPayloadType.value = 'files';
        showMatchPanel.value = true;
      }
    } else {
      logger.info('launcher', '没有插件匹配拖入的文件');
    }
  } catch (e) {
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
  } else if (matchPayloadType.value === 'files' && Array.isArray(matchPayload.value)) {
    query.files = JSON.stringify(matchPayload.value);
  }
  router.push({ path: `/plugin/${result.plugin_id}`, query });
}

/** 关闭匹配面板 */
function closeMatchPanel() {
  showMatchPanel.value = false;
  contentMatchResults.value = [];
}

/**
 * 超级面板：选择匹配项并跳转
 * @param result 选中的匹配结果
 */
function selectSuperPanelMatch(result: ContentMatchResult) {
  showSuperPanel.value = false;
  const query: Record<string, string> = {
    command: result.feature_code,
    matchType: result.match_type,
    from: 'super-panel',
  };
  if (superPanelText.value) {
    query.initialContent = superPanelText.value;
  }
  router.push({ path: `/plugin/${result.plugin_id}`, query });
}

/** 关闭超级面板 */
async function closeSuperPanel() {
  showSuperPanel.value = false;
  superPanelMatches.value = [];
}

/** 隐藏窗口 */
async function handleHideWindow() {
  try {
    await hideWindow();
  } catch {
    // 非 Tauri 环境忽略
  }
}

/** 监听搜索词变化，并行查询文件（带序号防竞态） */
watch(
  () => searchStore.query,
  (q) => {
    if (fileSearchTimer) clearTimeout(fileSearchTimer);
    const seq = ++fileSearchSeq;
    fileSearchTimer = setTimeout(async () => {
      const trimmed = q.trim();
      if (!fileSearchEnabled.value || trimmed.length < FILE_SEARCH_MIN_CHARS) {
        if (seq === fileSearchSeq) fileResults.value = [];
        return;
      }
      try {
        const res = await searchFiles(trimmed);
        // 仅最新请求写入；过期结果直接丢弃（后端也会 cancel mdfind）
        if (seq === fileSearchSeq) {
          fileResults.value = res;
          logger.debug('launcher', `文件搜索: ${res.length} 条结果`);
        }
      } catch (e) {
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
  if (!enabled) fileResults.value = [];
});

/** 构建键盘快捷键列表 */
const shortcuts = [
  {
    key: 'ArrowDown',
    skipWhen: () => showActionPanel.value,
    handler: () => {
      const max = displayResults.value.length - 1;
      if (max < 0) return;
      if (searchStore.selectedIndex < max) searchStore.selectedIndex++;
    },
    fireInInput: true,
  },
  {
    key: 'ArrowUp',
    skipWhen: () => showActionPanel.value,
    handler: () => {
      if (searchStore.selectedIndex > 0) searchStore.selectedIndex--;
    },
    fireInInput: true,
  },
  {
    key: 'Enter',
    skipWhen: () => showActionPanel.value,
    handler: () => {
      if (selectedItem.value) {
        void activateItem(selectedItem.value);
      }
    },
    fireInInput: true,
  },
  {
    key: 'Escape',
    skipWhen: () => showActionPanel.value,
    fireInInput: true,
    handler: () => {
      if (searchStore.query) {
        searchStore.clearSearch();
        searchInputRef.value?.focus();
      } else {
        void handleHideWindow();
      }
    },
  },
  {
    key: 'k',
    meta: true,
    handler: () => {
      showActionPanel.value = !showActionPanel.value;
    },
  },
  {
    key: ',',
    meta: true,
    handler: () => {
      router.push('/settings');
    },
  },
];

/** 注册全局键盘快捷键 */
useKeyboard(shortcuts);

/** Launcher 挂载时加载默认列表与设置 */
onMounted(async () => {
  if (!settingsStore.isLoaded) {
    void settingsStore.loadSettings();
  }
  void recentStore.load();
  if (pluginsStore.plugins.length === 0 && !pluginsStore.isLoading) {
    void pluginsStore.loadPlugins();
  }
  searchStore.selectedIndex = -1;
  searchStore.results = [];
  searchStore.pushResults = [];

  // 确保窗口高度为标准高度（从矮窗/脏数据恢复）
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_expend_height', { height: STANDARD_HEIGHT });
  } catch {
    // 非 Tauri 忽略
  }

  // 监听 Tauri 文件拖入事件
  try {
    const unlisten = await listen<{ paths: string[] }>('tauri://drag-drop', (event) => {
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
    // 在 onUnmounted 中会一并清理（因为组件会被完全卸载）
    dragUnlisteners.push(unlisten, unlistenHover, unlistenLeave);
  } catch {
    // 非 Tauri 环境忽略
  }

  // 监听超级面板事件
  try {
    const unSuperPanel = await listen<{
      selectedText: string;
      windowInfo: { app_name: string; window_title: string } | null;
      matches: ContentMatchResult[];
    }>('super-panel-show', (event) => {
      const data = event.payload;
      superPanelText.value = data.selectedText || '';
      superPanelWindowInfo.value = data.windowInfo || null;
      superPanelMatches.value = data.matches || [];
      superPanelIndex.value = 0;
      showSuperPanel.value = true;
      logger.info('launcher', `超级面板触发: ${superPanelMatches.value.length} 个匹配`);
    });
    dragUnlisteners.push(unSuperPanel);
  } catch {
    // 非 Tauri 环境忽略
  }
});

/** 拖拽事件监听清理列表 */
const dragUnlisteners: (() => void)[] = [];

onUnmounted(() => {
  if (fileSearchTimer) clearTimeout(fileSearchTimer);
  dragUnlisteners.forEach(fn => fn());
});
</script>

<template>
  <div class="launcher" :class="{ 'drag-over': isDragOver }">
    <SearchInput
      ref="searchInputRef"
      v-model="searchStore.query"
      @paste="handlePaste"
    />
    <!-- 搜索结果 / 最近使用列表 — 始终渲染 -->
    <SearchResults
      :results="displayResults"
      :file-results="hasQuery ? fileResults : []"
      :selected-index="searchStore.selectedIndex"
      :is-loading="searchStore.isLoading"
      :section-label="!hasQuery && recentStore.topRecent.length > 0 ? t('common.recentUsage') : undefined"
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
          <button class="match-panel-close" @click="closeMatchPanel">&times;</button>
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

    <!-- 超级面板 — 选中文本后弹出匹配命令 -->
    <div v-if="showSuperPanel" class="super-panel-overlay" @click="closeSuperPanel">
      <div class="super-panel" @click.stop>
        <div class="super-panel-header" v-if="superPanelText || superPanelWindowInfo">
          <div v-if="superPanelText" class="sp-selected-text">
            <span class="sp-label">选中文本：</span>
            <span class="sp-content">{{ superPanelText.length > 50 ? superPanelText.slice(0, 50) + '...' : superPanelText }}</span>
          </div>
          <div v-if="superPanelWindowInfo" class="sp-window-info">
            <span class="sp-app">{{ superPanelWindowInfo.app_name }}</span>
            <span v-if="superPanelWindowInfo.window_title" class="sp-title">— {{ superPanelWindowInfo.window_title }}</span>
          </div>
        </div>
        <div class="super-panel-list" v-if="superPanelMatches.length > 0">
          <button
            v-for="(m, idx) in superPanelMatches"
            :key="`sp-${m.plugin_id}:${m.feature_code}:${idx}`"
            :class="['sp-item', { active: idx === superPanelIndex }]"
            @click="selectSuperPanelMatch(m)"
            @mouseenter="superPanelIndex = idx"
          >
            <div class="sp-item-left">
              <span class="sp-item-label">{{ m.label }}</span>
              <span class="sp-item-type">{{ m.match_type }}</span>
            </div>
            <span class="sp-item-plugin">{{ m.plugin_name }}</span>
          </button>
        </div>
        <div class="super-panel-empty" v-else>
          <span>{{ t('launcher.noMatch', '没有匹配的功能') }}</span>
        </div>
        <div class="super-panel-footer">
          <span class="sp-hint">↑↓ {{ t('common.navigate', '导航') }}</span>
          <span class="sp-hint">↵ {{ t('common.select', '选择') }}</span>
          <span class="sp-hint">Esc {{ t('common.close', '关闭') }}</span>
        </div>
      </div>
    </div>

    <ActionPanel
      :actions="actions"
      :visible="showActionPanel"
      @close="showActionPanel = false"
    />
  </div>
</template>

<style scoped>
.launcher {
  display: flex;
  flex-direction: column;
  height: 100%;
  position: relative;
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

/* ── 超级面板 ── */
.super-panel-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 10px;
  z-index: 300;
  border-radius: 16px;
}

.super-panel {
  width: 100%;
  max-height: 480px;
  background: var(--color-bg-secondary);
  border-radius: 12px;
  border: 1px solid var(--color-border-light);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  margin: 0 8px;
}

.super-panel-header {
  padding: 10px 14px;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-tertiary);
}

.sp-selected-text {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.sp-label {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.sp-content {
  color: var(--color-text-primary);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sp-window-info {
  margin-top: 4px;
  font-size: 11px;
  color: var(--color-text-tertiary);
  display: flex;
  gap: 4px;
}

.sp-app {
  color: var(--color-accent);
  font-weight: 500;
}

.sp-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.super-panel-list {
  overflow-y: auto;
  padding: 4px;
  flex: 1;
}

.sp-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 8px 12px;
  border: none;
  background: transparent;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  transition: background 0.1s;
}

.sp-item:hover,
.sp-item.active {
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
}

.sp-item-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sp-item-label {
  font-size: 13px;
  color: var(--color-text-primary);
  font-weight: 500;
}

.sp-item-type {
  font-size: 10px;
  color: var(--color-text-tertiary);
  background: var(--color-bg-tertiary);
  padding: 1px 5px;
  border-radius: 3px;
}

.sp-item-plugin {
  font-size: 11px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.super-panel-empty {
  padding: 24px;
  text-align: center;
  color: var(--color-text-tertiary);
  font-size: 13px;
}

.super-panel-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 6px 12px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-tertiary);
}

.sp-hint {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
</style>
