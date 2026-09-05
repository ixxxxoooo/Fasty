<!-- @author ygw -->
<!-- Launcher 主页面 — 搜索入口与结果导航 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { useSearchStore } from '@/stores/search';
import { useSettingsStore } from '@/stores/settings';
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
const searchInputRef = ref<InstanceType<typeof SearchInput> | null>(null);
const showActionPanel = ref(false);
const fileResults = ref<FileResult[]>([]);

/** 文件搜索防抖定时器 */
let fileSearchTimer: ReturnType<typeof setTimeout> | null = null;
const FILE_SEARCH_DEBOUNCE_MS = 300;

/** 当前选中项 */
const selectedItem = computed(() => {
  return searchStore.results[searchStore.selectedIndex] ?? null;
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
 */
async function activateItem(item: SearchItem) {
  logger.info('launcher', `激活项: ${item.title} (${item.item_type})`);
  if (item.item_type === 'app') {
    try {
      await openApp(item.subtitle);
      await handleHideWindow();
    } catch (e) {
      logger.error('launcher', '打开应用失败', e);
    }
  } else if (item.plugin_id) {
    router.push(`/plugin/${item.plugin_id}`);
  } else if (item.item_type === 'setting') {
    router.push('/settings');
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

/** 监听搜索词变化，并行查询文件 */
watch(
  () => searchStore.query,
  (q) => {
    if (fileSearchTimer) clearTimeout(fileSearchTimer);
    fileSearchTimer = setTimeout(async () => {
      if (fileSearchEnabled.value && q.trim().length >= 2) {
        try {
          fileResults.value = await searchFiles(q);
          logger.debug('launcher', `文件搜索: ${fileResults.value.length} 条结果`);
        } catch (e) {
          logger.error('launcher', '文件搜索失败', e);
          fileResults.value = [];
        }
      } else {
        fileResults.value = [];
      }
    }, FILE_SEARCH_DEBOUNCE_MS);
  },
);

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

// 数字键 1-9 快速选中并激活
for (let i = 1; i <= 9; i++) {
  shortcuts.push({
    key: String(i),
    meta: true,
    handler: () => {
      const item = searchStore.results[i - 1];
      if (item) void activateItem(item);
    },
  });
}

/** 注册全局键盘快捷键 */
useKeyboard(shortcuts);

/** Launcher 挂载时加载默认列表与设置 */
onMounted(() => {
  if (!settingsStore.isLoaded) {
    void settingsStore.loadSettings();
  }
  searchStore.initSearch();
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
      :results="searchStore.results"
      :file-results="fileResults"
      :selected-index="searchStore.selectedIndex"
      :is-loading="searchStore.isLoading"
      :empty-text="searchStore.query ? '未找到匹配项' : '暂无可用插件'"
      @select="(index) => (searchStore.selectedIndex = index)"
      @activate="activateItem"
    />
    <div class="launcher-footer">
      <span class="hint">
        <kbd>↑↓</kbd> 导航
        <kbd>↵</kbd> 打开
        <kbd>{{ formatShortcut('meta') }}1-9</kbd> 快速打开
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
