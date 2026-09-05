<!-- @author ygw -->
<!-- Launcher 主页面 — 搜索入口与结果导航 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { useSearchStore } from '@/stores/search';
import { useSettingsStore } from '@/stores/settings';
import { usePluginsStore } from '@/stores/plugins';
import { useKeyboard, formatShortcut } from '@/composables/useKeyboard';
import { hideWindow, matchContent, openApp, searchFiles } from '@/services/tauri';
import { logger } from '@/utils/logger';
import SearchInput from '@/components/search/SearchInput.vue';
import SearchResults from '@/components/search/SearchResults.vue';
import ActionPanel from '@/components/action-panel/ActionPanel.vue';
import type { FileResult, SearchItem, ActionItem } from '@/types';

const router = useRouter();
const searchStore = useSearchStore();
const settingsStore = useSettingsStore();
const pluginsStore = usePluginsStore();
const searchInputRef = ref<InstanceType<typeof SearchInput> | null>(null);
const showActionPanel = ref(false);
const fileResults = ref<FileResult[]>([]);

/** 文件搜索防抖定时器 */
let fileSearchTimer: ReturnType<typeof setTimeout> | null = null;
/** 文件搜索请求序号，防止旧结果覆盖新结果 */
let fileSearchSeq = 0;
const FILE_SEARCH_DEBOUNCE_MS = 400;

/** 合并 mainPush 推送结果到搜索结果列表前面 */
const mergedResults = computed(() => {
  const push = searchStore.pushResults;
  if (push.length === 0) return searchStore.results;
  return [...push, ...searchStore.results];
});

/** 当前选中项 */
const selectedItem = computed(() => {
  return mergedResults.value[searchStore.selectedIndex] ?? null;
});

/** 是否启用文件搜索 */
const fileSearchEnabled = computed(() => settingsStore.fileSearchEnabled);

/** Action Panel 可用操作 */
const actions = computed<ActionItem[]>(() => [
  {
    id: 'open-settings',
    label: '打开设置',
    icon: 'settings',
    shortcut: formatShortcut('meta+,'),
    action: () => {
      void router.push('/settings');
    },
  },
  {
    id: 'clear-search',
    label: '清空搜索',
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
    label: '隐藏窗口',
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
    const command = plugin?.commands.find(c => c.name === commandName);

    if (command?.mainHide) {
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
      if (!fileSearchEnabled.value || q.trim().length < 2) {
        if (seq === fileSearchSeq) fileResults.value = [];
        return;
      }
      try {
        const res = await searchFiles(q);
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
    handler: () => searchStore.selectNext(),
    fireInInput: true,
  },
  {
    key: 'ArrowUp',
    skipWhen: () => showActionPanel.value,
    handler: () => searchStore.selectPrev(),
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
  // 确保主窗口恢复为默认高度 560
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_expend_height', { height: 560 });
  } catch {
    // 忽略
  }

  if (!settingsStore.isLoaded) {
    void settingsStore.loadSettings();
  }
  // 确保插件列表已加载（用于 mainHide 检查）
  if (pluginsStore.plugins.length === 0 && !pluginsStore.isLoading) {
    void pluginsStore.loadPlugins();
  }
  // 先清除选中高亮，等搜索结果稳定后再显示，避免蓝色闪烁
  searchStore.selectedIndex = -1;
  await searchStore.initSearch();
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
    <SearchResults
      :results="mergedResults"
      :file-results="fileResults"
      :selected-index="searchStore.selectedIndex"
      :is-loading="searchStore.isLoading"
      :empty-text="searchStore.query ? '未找到匹配项' : '暂无可用插件'"
      @select="(index) => (searchStore.selectedIndex = index)"
      @activate="activateItem"
      @activate-file="activateFile"
    />
    <div class="launcher-footer">
      <span class="hint">
        <kbd>↑↓</kbd> 导航
        <kbd>↵</kbd> 打开
        <kbd>{{ formatShortcut('meta+k') }}</kbd> 操作
        <kbd>Esc</kbd> 关闭
      </span>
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
}

.launcher-footer {
  padding: 6px 16px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
}

.hint {
  display: flex;
  gap: 12px;
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.hint kbd {
  display: inline-block;
  padding: 1px 5px;
  margin-right: 4px;
  font-size: 10px;
  font-family: var(--font-mono);
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
}
</style>
