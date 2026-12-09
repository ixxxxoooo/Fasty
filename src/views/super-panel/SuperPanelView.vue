<!-- @author ixxxxoooo -->
<!-- 超级面板全新重构 — 现代化 macOS 毛玻璃风格 + 双态自适应工作流 + 丰富智能识别与微动作 -->
<!-- 包含：上下文感知模式（选中文本/文件/代码/颜色/算式等）与微型快捷工作台模式（空白唤醒） -->
<script setup lang="ts">
import type { RecentUsageItem } from '@/components/super-panel/SuperPanelDockView.vue';
import type { InlineActionResult } from '@/composables/super-panel/useSuperPanelActions';
import type { SmartPreview } from '@/services/tauri';
import type { ActiveWindowInfo, ContentMatchResult } from '@/types';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Check } from 'lucide-vue-next';
import { computed, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import SuperPanelActionList from '@/components/super-panel/SuperPanelActionList.vue';
import SuperPanelDockView from '@/components/super-panel/SuperPanelDockView.vue';
import SuperPanelHeader from '@/components/super-panel/SuperPanelHeader.vue';
import SuperPanelMicroActions from '@/components/super-panel/SuperPanelMicroActions.vue';
import SuperPanelSpotlightCard from '@/components/super-panel/SuperPanelSpotlightCard.vue';
import { useSuperPanelActions } from '@/composables/super-panel/useSuperPanelActions';
import { useSuperPanelLayout } from '@/composables/super-panel/useSuperPanelLayout';
import { useScopedTimeout } from '@/composables/useScopedTimeout';
import { usePluginsStore } from '@/stores/plugins';
import { useSuperPanelAi } from './composables/useSuperPanelAi';
import { useSuperPanelClipboard } from './composables/useSuperPanelClipboard';
import { useSuperPanelKeyboard } from './composables/useSuperPanelKeyboard';
import { useSuperPanelLifecycle } from './composables/useSuperPanelLifecycle';
import { DEFAULT_CONFIGURED_TOOL_IDS } from './constants';
import { resolvePluginIcon, useRenderedQuickTools } from './superPanelDockUtils';

const { t } = useI18n();
const pluginsStore = usePluginsStore();

// ─── 状态定义 ───

const selectedText = ref('');
const windowInfo = ref<ActiveWindowInfo | null>(null);
const pluginMatches = ref<ContentMatchResult[]>([]);
const previews = ref<SmartPreview[]>([]);
const selectedIndex = ref(0);
const hasData = ref(true);
const toastMessage = ref('');
const activeTab = ref<'context' | 'dock'>('context');
const inlineAction = ref<InlineActionResult | null>(null);
const configuredToolIds = ref<string[]>([...DEFAULT_CONFIGURED_TOOL_IDS]);
const recentPlugins = ref<RecentUsageItem[]>([]);
const latestClipboard = ref('');
const panelOpacity = ref(85);
const panelBlur = ref(28);
const showRecents = ref(true);
const showClipboard = ref(true);

// ─── 计算属性 ───

const hasContext = computed(() => {
  return (
    selectedText.value.trim().length > 0
    || previews.value.some(p => p.type !== 'PlainText')
    || pluginMatches.value.length > 0
  );
});

const primaryPreview = computed<SmartPreview | null>(() => {
  const meaningful = previews.value.filter(p => p.type !== 'PlainText');
  return meaningful.length > 0 ? meaningful[0] : null;
});

const detectedIsEnglish = computed(() => {
  if (primaryPreview.value?.type === 'Translation' && primaryPreview.value.detected_lang) {
    return primaryPreview.value.detected_lang === 'en';
  }
  const text = selectedText.value.slice(0, 120);
  return !/[\u4e00-\u9fff]/.test(text);
});

const targetLangLabel = computed(() =>
  detectedIsEnglish.value ? t('superPanel.preview.langZh') : t('superPanel.preview.langEn'),
);

const displaySnippet = computed(() => {
  const text = selectedText.value.trim();
  if (!text)
    return '';
  return text.length > 50 ? `${text.slice(0, 50)}...` : text;
});

/** 轻提示显示时长 */
const TOAST_DURATION_MS = 1200;

// ─── 基础工具 ───

const toastTimeout = useScopedTimeout();
function showToast(msg: string) {
  toastMessage.value = msg;
  toastTimeout.schedule(() => {
    toastMessage.value = '';
  }, TOAST_DURATION_MS);
}

async function closePanel() {
  toastMessage.value = '';
  inlineAction.value = null;
  await getCurrentWindow().hide();
}

function handleActionSelect(item: { action: () => void | Promise<void> }) {
  void item.action();
}

function resolveIcon(pluginId?: string, fallbackIcon?: string) {
  return resolvePluginIcon(pluginsStore.plugins, pluginId, fallbackIcon);
}

// ─── Composables ───

const {
  getPluginExtraQuery,
  copyToClipboard,
  handleReplaceOriginal,
  handleFillLatestClipboard,
  loadLatestClipboard,
  openUrl,
  selectPluginMatch,
  launchQuickTool,
  openSettings,
  handleRecentClick,
} = useSuperPanelClipboard({ selectedText, latestClipboard, showToast, closePanel, t });

const renderedQuickTools = useRenderedQuickTools({
  configuredToolIds,
  plugins: toRef(pluginsStore, 'plugins'),
  t,
  launchQuickTool,
  getPluginExtraQuery,
});

const { actionList } = useSuperPanelActions({
  hasContext,
  previews,
  pluginMatches,
  selectedText,
  primaryPreview,
  inlineAction,
  t,
  resolvePluginIcon: resolveIcon,
  openUrl,
  copyToClipboard,
  selectPluginMatch,
});

const { adjustWindowHeight, initResizeObserver, setPopupDirection } = useSuperPanelLayout([
  actionList,
  inlineAction,
  activeTab,
  recentPlugins,
  latestClipboard,
  showRecents,
  showClipboard,
  configuredToolIds,
]);

const { runQuickTranslate, runAiTranslate, handleSwitchTranslateEngine, navigateToAiSettings } = useSuperPanelAi({
  selectedText,
  inlineAction,
  detectedIsEnglish,
  adjustWindowHeight,
  t,
});

const { handleKeydown } = useSuperPanelKeyboard({
  hasData,
  hasContext,
  activeTab,
  selectedIndex,
  inlineAction,
  actionList,
  configuredToolIds,
  handleReplaceOriginal,
  closePanel,
  launchQuickTool,
  getPluginExtraQuery,
});

useSuperPanelLifecycle({
  selectedText,
  windowInfo,
  pluginMatches,
  previews,
  selectedIndex,
  hasData,
  toastMessage,
  inlineAction,
  activeTab,
  hasContext,
  panelOpacity,
  panelBlur,
  showRecents,
  showClipboard,
  configuredToolIds,
  recentPlugins,
  loadLatestClipboard,
  adjustWindowHeight,
  initResizeObserver,
  setPopupDirection,
  handleKeydown,
  loadPlugins: () => void pluginsStore.loadPlugins(),
});
</script>

<template>
  <div
    v-if="hasData"
    class="super-panel-root"
    :style="{
      '--sp-opacity': (panelOpacity / 100).toFixed(2),
      '--sp-blur': `${panelBlur}px`,
    }"
  >
    <Transition name="toast">
      <div v-if="toastMessage" class="sp-toast">
        <Check :size="12" />
        <span>{{ toastMessage }}</span>
      </div>
    </Transition>

    <SuperPanelHeader
      :has-context="hasContext"
      :window-info="windowInfo"
      :active-tab="activeTab"
      @update:active-tab="activeTab = $event"
      @close="closePanel"
      @open-settings="openSettings"
    />

    <template v-if="hasContext && activeTab === 'context'">
      <SuperPanelSpotlightCard
        :primary-preview="primaryPreview"
        :selected-text="selectedText"
        :display-snippet="displaySnippet"
        :target-lang-label="targetLangLabel"
        @translate="runQuickTranslate"
        @ai-translate="runAiTranslate"
        @open-translator="launchQuickTool('translator', { text: selectedText })"
        @open-dictionary="(word) => launchQuickTool('dictionary', { word, text: word, initialContent: word })"
        @copy="copyToClipboard"
      />

      <SuperPanelMicroActions
        :inline-action="inlineAction"
        @switch-translate-engine="handleSwitchTranslateEngine"
        @navigate-to-ai-settings="navigateToAiSettings"
        @open-translator="launchQuickTool('translator', { text: selectedText })"
        @copy="copyToClipboard"
        @replace-original="handleReplaceOriginal"
      />

      <SuperPanelActionList
        :action-list="actionList"
        :selected-index="selectedIndex"
        :inline-action="inlineAction"
        @update:selected-index="selectedIndex = $event"
        @select="handleActionSelect"
      />
    </template>

    <SuperPanelDockView
      v-else
      :quick-tools="renderedQuickTools"
      :show-recents="showRecents"
      :recent-plugins="recentPlugins"
      :show-clipboard="showClipboard"
      :latest-clipboard="latestClipboard"
      @recent-click="handleRecentClick"
      @fill-clipboard="handleFillLatestClipboard"
      @copy-clipboard="copyToClipboard"
    />

    <div class="sp-footer">
      <span v-if="hasContext && activeTab === 'context'" class="sp-hint"><kbd>↑↓</kbd> {{ t('common.navigate', '导航') }}</span>
      <span v-if="hasContext" class="sp-hint"><kbd>←→</kbd> {{ t('common.switch', '切换标签') }}</span>
      <span class="sp-hint"><kbd>↵</kbd> {{ t('common.select', '执行') }}</span>
      <span v-if="hasContext && activeTab === 'context'" class="sp-hint"><kbd>⌥↵</kbd> {{ t('superPanel.replaceHint') }}</span>
      <span class="sp-hint"><kbd>esc</kbd> {{ t('common.close', '关闭') }}</span>
    </div>
  </div>
</template>

<style scoped>
.super-panel-root {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  box-sizing: border-box;
  background: rgba(255, 255, 255, var(--sp-opacity, 0.85));
  backdrop-filter: blur(var(--sp-blur, 28px)) saturate(190%);
  -webkit-backdrop-filter: blur(var(--sp-blur, 28px)) saturate(190%);
  border: 0.5px solid rgba(0, 0, 0, 0.09);
  border-radius: 16px;
  clip-path: inset(0 round 16px);
  -webkit-clip-path: inset(0 round 16px);
  -webkit-mask-image: -webkit-radial-gradient(white, black);
  overflow-y: auto;
  overflow-x: hidden;
  max-height: 620px;
  scrollbar-width: thin;
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif;
  animation: sp-fade-in 0.1s ease-out;
  user-select: none;
}

.super-panel-root::-webkit-scrollbar {
  width: 4px;
}
.super-panel-root::-webkit-scrollbar-thumb {
  background: rgba(120, 120, 128, 0.25);
  border-radius: 4px;
}
.super-panel-root::-webkit-scrollbar-thumb:hover {
  background: rgba(120, 120, 128, 0.4);
}
.super-panel-root::-webkit-scrollbar-track {
  background: transparent;
}

@keyframes sp-fade-in {
  from {
    opacity: 0.85;
  }
  to {
    opacity: 1;
  }
}

.sp-toast {
  position: absolute;
  top: 8px;
  right: 12px;
  display: flex;
  align-items: center;
  gap: 5px;
  background: #34c759;
  color: #fff;
  font-size: 11px;
  font-weight: 500;
  padding: 4px 10px;
  border-radius: 20px;
  box-shadow: 0 4px 12px rgba(52, 199, 89, 0.3);
  z-index: 50;
}
.toast-enter-active {
  animation: sp-spring-in 0.15s ease-out;
}
.toast-leave-active {
  transition: opacity 0.15s;
}
.toast-leave-to {
  opacity: 0;
}

.sp-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 5px 12px;
  border-top: 0.5px solid rgba(0, 0, 0, 0.05);
  background: rgba(0, 0, 0, 0.02);
}
.sp-hint {
  font-size: 10px;
  color: #86868b;
  display: flex;
  align-items: center;
  gap: 3px;
}
.sp-hint kbd {
  font-size: 9px;
  font-weight: 600;
  color: #6e6e73;
  background: rgba(0, 0, 0, 0.06);
  padding: 1px 4px;
  border-radius: 3px;
}
</style>

<style>
:root.dark .super-panel-root {
  background: rgba(30, 30, 32, var(--sp-opacity, 0.85));
  backdrop-filter: blur(var(--sp-blur, 28px)) saturate(190%);
  -webkit-backdrop-filter: blur(var(--sp-blur, 28px)) saturate(190%);
  border-color: rgba(255, 255, 255, 0.12);
  color: #f5f5f7;
}
:root.dark .super-panel-root::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.2);
}
:root.dark .super-panel-root::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.35);
}
:root.dark .sp-footer {
  border-color: rgba(255, 255, 255, 0.08);
}
:root.dark .sp-hint,
:root.dark .sp-hint kbd {
  color: #98989d;
}
</style>
