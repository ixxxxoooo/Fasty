<!-- @author ixxxxoooo -->
<!-- Launcher 主页面 — 搜索入口与结果导航 -->
<script setup lang="ts">
import type { ActionItem } from '@/types';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import ActionPanel from '@/components/action-panel/ActionPanel.vue';
import SearchFooter from '@/components/search/SearchFooter.vue';
import SearchInput from '@/components/search/SearchInput.vue';
import SearchResults from '@/components/search/SearchResults.vue';
import { formatShortcut } from '@/composables/useKeyboard';
import { usePluginsStore } from '@/stores/plugins';
import { useRecentStore } from '@/stores/recent';
import { useSearchStore } from '@/stores/search';
import { useLauncherActivation } from './composables/useLauncherActivation';
import { useLauncherContentMatch } from './composables/useLauncherContentMatch';
import { useLauncherDisplay } from './composables/useLauncherDisplay';
import { useLauncherDragDrop } from './composables/useLauncherDragDrop';
import { useLauncherFileSearch } from './composables/useLauncherFileSearch';
import { useLauncherFocus } from './composables/useLauncherFocus';
import { useLauncherImagePaste } from './composables/useLauncherImagePaste';
import { useLauncherKeyboard } from './composables/useLauncherKeyboard';
import { useLauncherLifecycle } from './composables/useLauncherLifecycle';

defineOptions({ name: 'LauncherView' });

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const searchStore = useSearchStore();
const recentStore = useRecentStore();
const pluginsStore = usePluginsStore();

const showActionPanel = ref(false);

/** 插件 ID → 名称，用于列表右侧展示命令来源 */
const pluginNames = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {};
  for (const plugin of pluginsStore.plugins) map[plugin.id] = plugin.name;
  return map;
});

// ── 焦点管理 ──
const { searchInputRef, focusSearchInput, handleContainerClick, onWindowFocus } = useLauncherFocus(route);

// ── 文件搜索 ──
const { fileResults, resetFileSearch, cleanupFileSearch } = useLauncherFileSearch();

// ── 拖拽 ──
const { isDragOver, setupDragListeners, cleanupDragListeners } = useLauncherDragDrop();

// ── 图片粘贴（handleHideWindow 稍后注入） ──
let handleHideWindowRef: () => Promise<void> = async () => {};

const imagePaste = useLauncherImagePaste({
  router,
  searchInputRef,
  handleHideWindow: () => handleHideWindowRef(),
});

const { pastedImage, imageActionItems, processPastedImage, handleImageAction, clearPastedImage, resetPastedImage }
  = imagePaste;

// ── 搜索结果展示 ──
const {
  displayResults,
  hasQuery,
  selectedItem,
  isListLoading,
  ensureDefaultListReady,
  handleLoadMore,
  resetVisibleCount,
} = useLauncherDisplay({ pastedImage, imageActionItems });

// ── 生命周期（clearLauncherState 稍后可用） ──
let clearLauncherStateRef: () => void = () => {};

// ── 内容匹配 ──
const {
  contentMatchResults,
  showMatchPanel,
  handlePaste,
  handleFileDrop,
  selectMatchResult,
  closeMatchPanel,
  resetMatchPanel,
} = useLauncherContentMatch({
  router,
  pastedImage,
  processPastedImage,
  clearLauncherState: () => clearLauncherStateRef(),
  setDragOver: (value) => {
    isDragOver.value = value;
  },
});

// ── 项目激活 ──
const { activateItem, activateFile, handleHideWindow } = useLauncherActivation({
  router,
  handleImageAction,
  clearLauncherState: () => clearLauncherStateRef(),
});

handleHideWindowRef = handleHideWindow;

// ── 键盘处理 ──
const { registerGlobalListeners, unregisterGlobalListeners } = useLauncherKeyboard({
  route,
  router,
  searchInputRef,
  showActionPanel,
  displayResults,
  selectedItem,
  pastedImage,
  activateItem,
  clearPastedImage,
  handleHideWindow,
  onWindowFocus,
});

// ── 生命周期协调 ──
const { clearLauncherState } = useLauncherLifecycle({
  route,
  showActionPanel,
  focusSearchInput,
  registerGlobalListeners,
  unregisterGlobalListeners,
  ensureDefaultListReady,
  resetFileSearch,
  resetPastedImage,
  resetMatchPanel,
  resetVisibleCount,
  setupDragListeners,
  handleFileDrop,
  cleanupDragListeners,
  cleanupFileSearch,
});

clearLauncherStateRef = clearLauncherState;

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
      :plugin-names="pluginNames"
      :is-loading="isListLoading || searchStore.isLoading"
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

    <SearchFooter />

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
  outline: 2px dashed var(--color-accent-ring);
  outline-offset: -2px;
  border-radius: var(--radius-xl);
}

.drag-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--color-bg-primary) 85%, transparent);
  border-radius: var(--radius-xl);
  z-index: 100;
  pointer-events: none;
  animation: overlay-in var(--duration-normal) var(--ease-standard);
}

.drag-hint {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  color: var(--color-accent);
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
}

.drag-icon {
  font-size: var(--text-2xl);
}

@keyframes overlay-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

/* ── 内容匹配面板 ── */
.match-panel-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--color-bg-primary) 62%, transparent);
  -webkit-backdrop-filter: blur(var(--blur-sm));
  backdrop-filter: blur(var(--blur-sm));
  z-index: 200;
  border-radius: var(--radius-xl);
  animation: overlay-in var(--duration-normal) var(--ease-standard);
}

.match-panel {
  width: 340px;
  max-height: 400px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  animation: surface-in var(--duration-slow) var(--ease-emphasized);
}

.match-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-5) var(--space-6) var(--space-5) var(--space-8);
  border-bottom: 0.5px solid var(--color-separator);
}

.match-panel-title {
  font-size: var(--text-base);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--tracking-tight);
  color: var(--color-text-primary);
}

.match-panel-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: var(--text-lg);
  line-height: 1;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard);
}

.match-panel-close:hover {
  background: var(--color-fill-active);
  color: var(--color-text-primary);
}

.match-panel-list {
  overflow-y: auto;
  padding: var(--space-2);
}

.match-panel-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: var(--space-4) var(--space-6);
  border: none;
  background: transparent;
  border-radius: var(--radius-md);
  cursor: pointer;
  text-align: left;
  transition: background-color var(--duration-fast) var(--ease-standard);
}

.match-panel-item:hover {
  background: var(--color-fill-hover);
}

.match-panel-item:active {
  background: var(--color-fill-active);
}

.match-item-label {
  font-size: var(--text-base);
  color: var(--color-text-primary);
  font-weight: var(--weight-medium);
}

.match-item-plugin {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

/* 超级面板样式已迁移到 SuperPanelView.vue */
</style>
