<!-- @author ygw -->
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
import { hideWindow, matchContent, openApp, searchFiles } from '@/services/tauri';
import { logger } from '@/utils/logger';
import SearchInput from '@/components/search/SearchInput.vue';
import SearchResults from '@/components/search/SearchResults.vue';
import ActionPanel from '@/components/action-panel/ActionPanel.vue';
import type { FileResult, SearchItem, ActionItem } from '@/types';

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

/** 文件搜索防抖定时器 */
let fileSearchTimer: ReturnType<typeof setTimeout> | null = null;
/** 文件搜索请求序号，防止旧结果覆盖新结果 */
let fileSearchSeq = 0;
const FILE_SEARCH_DEBOUNCE_MS = 450;
/** 文件搜索最少字符（减少宽泛查询导致的 Spotlight 卡顿） */
const FILE_SEARCH_MIN_CHARS = 3;

/** 是否有搜索词 */
const hasQuery = computed(() => searchStore.query.trim().length > 0);

/**
 * 展示列表：
 * - 有搜索词 → 搜索结果 + 计算器推送
 * - 无搜索词 → 最近使用 10 条（倒序）
 */
const displayResults = computed(() => {
  if (hasQuery.value) {
    const push = searchStore.pushResults;
    if (push.length === 0) return searchStore.results;
    return [...push, ...searchStore.results];
  }
  if (recentStore.topRecent.length > 0) {
    return recentStore.topRecent.map((item) => ({
      ...item,
      subtitle: item.subtitle || t('common.recentUsage'),
    }));
  }
  return [];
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
 * @param event 剪贴板事件
 */
async function handlePaste(event: ClipboardEvent) {
  const text = event.clipboardData?.getData('text/plain')?.trim();
  if (!text) return;

  try {
    const pluginId = await matchContent(text);
    if (pluginId) {
      event.preventDefault();
      router.push({
        path: `/plugin/${pluginId}`,
        query: { initialContent: text },
      });
    }
  } catch (e) {
    logger.error('launcher', '内容匹配失败', e);
  }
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
});

onUnmounted(() => {
  if (fileSearchTimer) clearTimeout(fileSearchTimer);
});
</script>

<template>
  <div class="launcher">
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
    />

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
}
</style>
