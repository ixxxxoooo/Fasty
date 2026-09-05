<!-- @author ygw -->
<!-- Launcher 主页面 — 搜索入口与结果导航 -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { useSearchStore } from '@/stores/search';
import { useKeyboard, formatShortcut } from '@/composables/useKeyboard';
import { hideWindow, matchContent } from '@/services/tauri';
import SearchInput from '@/components/search/SearchInput.vue';
import SearchResults from '@/components/search/SearchResults.vue';
import ActionPanel from '@/components/action-panel/ActionPanel.vue';
import type { SearchItem, ActionItem } from '@/types';

const router = useRouter();
const searchStore = useSearchStore();
const searchInputRef = ref<InstanceType<typeof SearchInput> | null>(null);
const showActionPanel = ref(false);

let unlistenNavigate: UnlistenFn | null = null;

/** 当前选中项 */
const selectedItem = computed(() => {
  return searchStore.results[searchStore.selectedIndex] ?? null;
});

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
      searchStore.initSearch();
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
function activateItem(item: SearchItem) {
  if (item.plugin_id) {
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
    console.error('内容匹配失败:', e);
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

/** 注册全局键盘快捷键 */
useKeyboard([
  {
    key: 'ArrowDown',
    handler: () => searchStore.selectNext(),
    fireInInput: true,
  },
  {
    key: 'ArrowUp',
    handler: () => searchStore.selectPrev(),
    fireInInput: true,
  },
  {
    key: 'Enter',
    handler: () => {
      if (selectedItem.value) {
        activateItem(selectedItem.value);
      }
    },
    fireInInput: true,
  },
  {
    key: 'Escape',
    fireInInput: true,
    handler: () => {
      if (showActionPanel.value) {
        showActionPanel.value = false;
      } else if (searchStore.query) {
        searchStore.clearSearch();
        searchStore.initSearch();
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
]);

onMounted(async () => {
  searchStore.initSearch();

  try {
    unlistenNavigate = await listen<string>('navigate', (event) => {
      if (event.payload === 'settings') {
        router.push('/settings');
      }
    });
  } catch {
    // 非 Tauri 环境忽略
  }
});

onUnmounted(() => {
  unlistenNavigate?.();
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
  padding: 8px 20px;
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
