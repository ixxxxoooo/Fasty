<!-- @author ixxxxoooo -->
<!-- 剪贴板历史 — 搜索在标题栏、分类 + 清空同行、左列表 | 右预览（对应原型）、钉到桌面 -->
<script setup lang="ts">
import { Settings } from 'lucide-vue-next';
import { computed, inject } from 'vue';
import ClipboardCategoryBar from './components/ClipboardCategoryBar.vue';
import ClipboardEntryList from './components/ClipboardEntryList.vue';
import ClipboardPreviewPane from './components/ClipboardPreviewPane.vue';
import ClipboardSettingsPanel from './components/ClipboardSettingsPanel.vue';
import ClipboardStatusBar from './components/ClipboardStatusBar.vue';
import { useClipboardHistoryActions } from './composables/useClipboardHistoryActions';
import { useClipboardHistoryData } from './composables/useClipboardHistoryData';
import { useClipboardHistoryKeyboard } from './composables/useClipboardHistoryKeyboard';
import { useClipboardHistoryLifecycle } from './composables/useClipboardHistoryLifecycle';
import { useClipboardHistorySettings } from './composables/useClipboardHistorySettings';

/** 插件数据共享 */
const pluginData = inject<Record<string, string>>('pluginData', {});

/** 标题栏扩展区域引用（由 PluginView 提供） */
const headerExtraRef = inject<import('vue').Ref<HTMLElement | null>>('headerExtraRef');
const headerExtraEl = computed(() => headerExtraRef?.value ?? null);

/** 初始命令（launcher / 快捷键 / 超级面板直达时传入） */
const initialCommand = inject<import('vue').ComputedRef<string>>('initialCommand');

const data = useClipboardHistoryData();
const {
  entries,
  searchQuery,
  selectedIndex,
  isLoading,
  activeCategory,
  itemRefs,
  categories,
  displayEntries,
  selectedEntry,
  loadEntries,
  switchCategory,
  handleSearchInput,
  cleanupSearchTimer,
} = data;

const actions = useClipboardHistoryActions(data);
const {
  copiedId,
  copyEntry,
  handleEntryClick,
  handleEntryDblClick,
  pasteAndFill,
  deleteEntry,
  clearAll,
  toggleFavorite,
  pinToDesktop,
  cleanupActionTimers,
} = actions;

const { showSettingsPanel, historyLimitOptions, clipboardEnabled, clipboardRetention, clipboardLimit, updateSetting }
  = useClipboardHistorySettings();

useClipboardHistoryKeyboard({
  selectedIndex,
  displayEntries,
  selectedEntry,
  showSettingsPanel,
  pasteAndFill,
  deleteEntry,
  toggleFavorite,
});

useClipboardHistoryLifecycle({
  pluginData,
  initialCommand,
  searchQuery,
  activeCategory,
  loadEntries,
  handleSearchInput,
  cleanupSearchTimer,
  cleanupActionTimers,
});

/** 设置条目 DOM 引用（供选中滚动使用） */
function setItemRef(index: number, el: HTMLElement | null) {
  itemRefs.value[index] = el;
}
</script>

<template>
  <div class="clipboard-history">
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

    <ClipboardSettingsPanel
      :visible="showSettingsPanel"
      :history-limit-options="historyLimitOptions"
      :clipboard-enabled="clipboardEnabled"
      :clipboard-retention="clipboardRetention"
      :clipboard-limit="clipboardLimit"
      @close="showSettingsPanel = false"
      @update-setting="(key, value) => void updateSetting(key, value)"
    />

    <ClipboardCategoryBar
      :categories="categories"
      :active-category="activeCategory"
      :entry-count="entries.length"
      @switch-category="switchCategory"
      @clear-all="clearAll"
    />

    <div class="clip-body">
      <div class="clip-side">
        <ClipboardEntryList
          :is-loading="isLoading"
          :display-entries="displayEntries"
          :active-category="activeCategory"
          :search-query="searchQuery"
          :selected-index="selectedIndex"
          :set-item-ref="setItemRef"
          @entry-click="handleEntryClick"
          @entry-dblclick="handleEntryDblClick"
        />
      </div>
      <ClipboardPreviewPane
        :entry="selectedEntry"
        :copied="selectedEntry !== null && copiedId === selectedEntry.id"
        @copy="copyEntry"
        @toggle-favorite="toggleFavorite"
        @pin-to-desktop="pinToDesktop"
        @delete="deleteEntry"
      />
    </div>

    <ClipboardStatusBar :entry-count="displayEntries.length" />
  </div>
</template>

<style scoped>
@import './ClipboardHistory.css';
</style>
