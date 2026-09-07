<!-- @author ixxxxoooo -->
<!-- 超级面板全新重构 — 现代化 macOS 毛玻璃风格 + 双态自适应工作流 + 丰富智能识别与微动作 -->
<!-- 包含：上下文感知模式（选中文本/文件/代码/颜色/算式等）与微型快捷工作台模式（空白唤醒） -->
<script setup lang="ts">
import type { RecentUsageItem } from '@/components/super-panel/SuperPanelDockView.vue';
import type { InlineActionResult } from '@/composables/super-panel/useSuperPanelActions';
import type { SmartPreview } from '@/services/tauri';
import type { ActiveWindowInfo, ContentMatchResult } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Check } from 'lucide-vue-next';
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import SuperPanelActionList from '@/components/super-panel/SuperPanelActionList.vue';
import SuperPanelDockView from '@/components/super-panel/SuperPanelDockView.vue';
import SuperPanelHeader from '@/components/super-panel/SuperPanelHeader.vue';
import SuperPanelMicroActions from '@/components/super-panel/SuperPanelMicroActions.vue';
import SuperPanelSpotlightCard from '@/components/super-panel/SuperPanelSpotlightCard.vue';
import { useSuperPanelActions } from '@/composables/super-panel/useSuperPanelActions';
import { useSuperPanelLayout } from '@/composables/super-panel/useSuperPanelLayout';
import { getClipboardHistory, pasteAndReplaceText } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { logger } from '@/utils/logger';
import { getPluginIconComponent } from '@/utils/pluginIcons';

const { t } = useI18n();

// ─── 状态定义 ───

const selectedText = ref('');
const windowInfo = ref<ActiveWindowInfo | null>(null);
const pluginMatches = ref<ContentMatchResult[]>([]);
const previews = ref<SmartPreview[]>([]);
const selectedIndex = ref(0);
const hasData = ref(true);
const toastMessage = ref('');
const showQrCodeCard = ref(false);
const activeTab = ref<'context' | 'dock'>('context');
const inlineAction = ref<InlineActionResult | null>(null);

const pluginsStore = usePluginsStore();

const configuredToolIds = ref<string[]>([
  'screenshot',
  'clipboard-history',
  'translator',
  'ai-chat',
  'memo',
  'calc-pad',
  'system-info',
  'json-formatter',
]);

const KNOWN_TOOLS_META: Record<string, { nameKey?: string, fallbackName: string, fallbackIcon?: string }> = {
  'screenshot': { nameKey: 'superPanel.tools.screenshot', fallbackName: '屏幕截图', fallbackIcon: 'camera' },
  'clipboard-history': {
    nameKey: 'superPanel.tools.clipboard',
    fallbackName: '剪贴板',
    fallbackIcon: 'clipboard-list',
  },
  'translator': { nameKey: 'superPanel.tools.translator', fallbackName: '翻译助手', fallbackIcon: 'languages' },
  'ai-chat': { nameKey: 'superPanel.tools.aiChat', fallbackName: 'AI 助手', fallbackIcon: 'bot' },
  'memo': { nameKey: 'superPanel.tools.memo', fallbackName: '便签备忘', fallbackIcon: 'sticky-note' },
  'calc-pad': { nameKey: 'superPanel.tools.calculator', fallbackName: '计算器', fallbackIcon: 'calculator' },
  'system-info': { nameKey: 'superPanel.tools.systemInfo', fallbackName: '系统监控', fallbackIcon: 'monitor' },
  'json-formatter': { fallbackName: 'JSON', fallbackIcon: 'braces' },
};

function resolvePluginIcon(pluginId?: string, fallbackIcon?: string) {
  if (pluginId) {
    const plugin = pluginsStore.plugins.find(p => p.id === pluginId);
    if (plugin?.icon)
      return getPluginIconComponent(plugin.icon);
    if (plugin?.features?.[0]?.icon)
      return getPluginIconComponent(plugin.features[0].icon);
  }
  return getPluginIconComponent(fallbackIcon || 'puzzle');
}

const renderedQuickTools = computed(() => {
  return configuredToolIds.value.map((id) => {
    const meta = KNOWN_TOOLS_META[id];
    const plugin = pluginsStore.plugins.find(p => p.id === id);
    const name = meta?.nameKey ? t(meta.nameKey) : meta?.fallbackName || plugin?.name || id;
    return {
      id,
      name,
      iconComponent: resolvePluginIcon(id, meta?.fallbackIcon),
      action: () => launchQuickTool(id, selectedText.value ? { text: selectedText.value } : undefined),
    };
  });
});

const recentPlugins = ref<RecentUsageItem[]>([]);
const latestClipboard = ref('');
const panelOpacity = ref(85);
const panelBlur = ref(28);
const showRecents = ref(true);
const showClipboard = ref(true);

const unlisteners: (() => void)[] = [];

// ─── 计算属性与模式判断 ───

const hasContext = computed(() => {
  return (
    selectedText.value.trim().length > 0
    || previews.value.some(p => p.type !== 'PlainText')
    || pluginMatches.value.length > 0
  );
});

const detectedIsEnglish = computed(() => {
  if (primaryPreview.value?.type === 'Translation' && primaryPreview.value.detected_lang) {
    return primaryPreview.value.detected_lang === 'en';
  }
  const text = selectedText.value.slice(0, 120);
  const hasChinese = /[\u4e00-\u9fff]/.test(text);
  return !hasChinese;
});

const targetLangLabel = computed(() => {
  return detectedIsEnglish.value ? t('superPanel.preview.langZh') : t('superPanel.preview.langEn');
});

const displaySnippet = computed(() => {
  const text = selectedText.value.trim();
  if (!text)
    return '';
  return text.length > 50 ? `${text.slice(0, 50)}...` : text;
});

const primaryPreview = computed<SmartPreview | null>(() => {
  const meaningful = previews.value.filter(p => p.type !== 'PlainText');
  return meaningful.length > 0 ? meaningful[0] : null;
});

// ─── 动作执行方法（需在 composable 之前定义） ───

async function openUrl(url: string) {
  try {
    await invoke('plugin:opener|open_url', { url });
  }
  catch {
    window.open(url, '_blank');
  }
  await getCurrentWindow().hide();
}

async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(t('superPanel.action.copied'));
    setTimeout(() => void closePanel(), 400);
  }
  catch {
    logger.warn('super-panel', '写入剪贴板失败');
  }
}

async function selectPluginMatch(result: ContentMatchResult) {
  const query: Record<string, string> = {
    command: result.feature_code,
    matchType: result.match_type,
    from: 'super-panel',
  };
  if (selectedText.value) {
    query.initialContent = selectedText.value;
    query.text = selectedText.value;
  }

  await getCurrentWindow().hide();
  const { emitTo } = await import('@tauri-apps/api/event');
  await emitTo('launcher', 'super-panel-navigate', {
    pluginId: result.plugin_id,
    query,
  });
  try {
    await invoke('show_main_window');
  }
  catch (e) {
    logger.warn('super-panel', '显示主窗口失败', e);
  }
}

const { actionList } = useSuperPanelActions({
  hasContext,
  previews,
  pluginMatches,
  selectedText,
  primaryPreview,
  inlineAction,
  t,
  resolvePluginIcon,
  openUrl,
  copyToClipboard,
  selectPluginMatch,
});

const { adjustWindowHeight, initResizeObserver } = useSuperPanelLayout([
  actionList,
  inlineAction,
  showQrCodeCard,
  activeTab,
  recentPlugins,
  latestClipboard,
  showRecents,
  showClipboard,
  configuredToolIds,
]);

async function runAiAction(type: 'translate' | 'summarize' | 'polish' | 'explain') {
  const text = selectedText.value.trim();
  if (!text || inlineAction.value?.isLoading)
    return;

  const titleMap = {
    translate: t('superPanel.action.translateResult'),
    summarize: t('superPanel.action.summarizeResult'),
    polish: t('superPanel.action.polishResult'),
    explain: t('superPanel.action.explainResult'),
  };

  const loadingPromptMap = {
    translate: t('superPanel.action.translatingText'),
    summarize: t('superPanel.action.summarizingText'),
    polish: t('superPanel.action.polishingText'),
    explain: t('superPanel.action.explainingText'),
  };

  inlineAction.value = {
    type,
    title: titleMap[type],
    content: loadingPromptMap[type],
    isLoading: true,
  };
  adjustWindowHeight();

  let hasAiConfig = false;
  try {
    const aiConfig = await invoke<{
      enabled?: boolean
      provider?: string
      has_api_key?: boolean
      api_key_masked?: string
    }>('ai_get_config');
    const isOllama = aiConfig?.provider === 'ollama';
    const hasKey = !!aiConfig?.has_api_key;
    hasAiConfig = !!(aiConfig && aiConfig.enabled !== false && (hasKey || isOllama));
  }
  catch {
    hasAiConfig = false;
  }

  if (type === 'translate' && !hasAiConfig) {
    try {
      const fromLang = detectedIsEnglish.value ? 'en' : 'zh-CN';
      const toLang = detectedIsEnglish.value ? 'zh-CN' : 'en';
      const translated = await invoke<string>('translate_text', {
        text,
        from: fromLang,
        to: toLang,
      });
      inlineAction.value.content = translated;
      inlineAction.value.isLoading = false;
      return;
    }
    catch (err) {
      logger.error('super-panel', `快速翻译失败: ${err}`);
      inlineAction.value.content = t('superPanel.action.translateFailed');
      inlineAction.value.isLoading = false;
      inlineAction.value.error = String(err);
      return;
    }
    finally {
      adjustWindowHeight();
    }
  }

  if (!hasAiConfig) {
    inlineAction.value = {
      type,
      title: titleMap[type],
      content: t('superPanel.action.aiNotConfiguredDesc'),
      isLoading: false,
      showAiConfigBtn: true,
    };
    adjustWindowHeight();
    return;
  }

  let systemPrompt = '';
  switch (type) {
    case 'translate': {
      const isEnglish = detectedIsEnglish.value;
      const target = isEnglish ? 'Chinese' : 'English';
      systemPrompt = `You are a professional native translator. Translate the given text into fluent ${target}. Output ONLY the direct translation without any explanation or quotes.`;
      break;
    }
    case 'summarize':
      systemPrompt = `Summarize the key takeaway of the following text in 1-2 concise, clear bullet points or a single punchy sentence. Output only the summary.`;
      break;
    case 'polish':
      systemPrompt = `Polish and improve the following text, correcting grammar, word choice, and phrasing to be professional, native, and clear. Output ONLY the polished version.`;
      break;
    case 'explain':
      systemPrompt = `Explain the meaning, context, or code of the following snippet in a clear, concise paragraph suitable for quick reading.`;
      break;
  }

  try {
    const res = await invoke<{ role: string, content: string | null }>('ai_chat', {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: text },
      ],
    });
    if (res?.content) {
      inlineAction.value.content = res.content.trim();
      inlineAction.value.isLoading = false;
    }
    else {
      throw new Error('AI 返回空内容');
    }
  }
  catch (err) {
    logger.warn('super-panel', `AI ${type} 失败: ${err}`);
    if (type === 'translate') {
      try {
        const fromLang = detectedIsEnglish.value ? 'en' : 'zh-CN';
        const toLang = detectedIsEnglish.value ? 'zh-CN' : 'en';
        const fallback = await invoke<string>('translate_text', {
          text,
          from: fromLang,
          to: toLang,
        });
        inlineAction.value.content = fallback;
        inlineAction.value.isLoading = false;
        return;
      }
      catch (e2) {
        logger.error('super-panel', `翻译回退失败: ${e2}`);
      }
    }
    inlineAction.value.content
      = type === 'translate' ? t('superPanel.action.translateFailed') : `${titleMap[type]}失败: ${err}`;
    inlineAction.value.isLoading = false;
    inlineAction.value.error = String(err);
    if (String(err).includes('未配置') || String(err).includes('API Key') || String(err).includes('not configured')) {
      inlineAction.value.showAiConfigBtn = true;
    }
  }
  finally {
    adjustWindowHeight();
  }
}

async function navigateToAiSettings() {
  await getCurrentWindow().hide();
  const { emitTo } = await import('@tauri-apps/api/event');
  await emitTo('launcher', 'super-panel-navigate', {
    pluginId: 'settings',
    query: { tab: 'ai', from: 'super-panel' },
  });
  try {
    await invoke('show_main_window');
  }
  catch (e) {
    logger.warn('super-panel', '显示主窗口失败', e);
  }
}

function runTextTransform(kind: 'upper' | 'lower' | 'camel' | 'snake' | 'cleanLines') {
  const text = selectedText.value;
  if (!text)
    return;

  let transformed = '';
  let title = '';

  switch (kind) {
    case 'upper':
      transformed = text.toUpperCase();
      title = t('superPanel.action.toUpper');
      break;
    case 'lower':
      transformed = text.toLowerCase();
      title = t('superPanel.action.toLower');
      break;
    case 'camel':
      transformed = text
        .replace(/[-_\s]+(.)?/g, (_, c) => (c ? c.toUpperCase() : ''))
        .replace(/^(.)/, c => c.toLowerCase());
      title = t('superPanel.action.toCamel');
      break;
    case 'snake':
      transformed = text
        .replace(/\s+/g, '_')
        .replace(/([a-z])([A-Z])/g, '$1_$2')
        .toLowerCase();
      title = t('superPanel.action.toSnake');
      break;
    case 'cleanLines':
      transformed = text
        .replace(/[\r\n]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
      title = t('superPanel.action.removeNewlines');
      break;
  }

  inlineAction.value = {
    type: 'transform',
    title,
    content: transformed,
    isLoading: false,
  };
  adjustWindowHeight();
}

async function handleReplaceOriginal(textToPaste: string) {
  try {
    await getCurrentWindow().hide();
    await pasteAndReplaceText(textToPaste);
    showToast(t('superPanel.action.replaced'));
  }
  catch (err) {
    logger.error('super-panel', `替换原文失败: ${err}`);
  }
}

async function handleFillLatestClipboard() {
  if (!latestClipboard.value)
    return;
  await handleReplaceOriginal(latestClipboard.value);
}

function showToast(msg: string) {
  toastMessage.value = msg;
  setTimeout(() => {
    toastMessage.value = '';
  }, 1200);
}

async function launchQuickTool(pluginId: string, extraQuery?: Record<string, string>) {
  await getCurrentWindow().hide();
  const { emitTo } = await import('@tauri-apps/api/event');
  const query: Record<string, string> = { from: 'super-panel', ...extraQuery };
  if (query.text && !query.initialContent) {
    query.initialContent = query.text;
  }
  if (query.initialContent && !query.text) {
    query.text = query.initialContent;
  }
  await emitTo('launcher', 'super-panel-navigate', { pluginId, query });
  try {
    await invoke('show_main_window');
  }
  catch (e) {
    logger.warn('super-panel', '显示主窗口失败', e);
  }
}

async function openSettings() {
  await getCurrentWindow().hide();
  const { emitTo } = await import('@tauri-apps/api/event');
  await emitTo('launcher', 'super-panel-navigate', {
    pluginId: 'settings',
    query: { tab: 'super-panel', from: 'super-panel' },
  });
  try {
    await invoke('show_main_window');
  }
  catch (e) {
    logger.warn('super-panel', '显示主窗口失败', e);
  }
}

async function handleRecentClick(item: RecentUsageItem) {
  if (item.item_type === 'app') {
    try {
      await invoke('open_app', { path: item.subtitle || item.id });
      await closePanel();
    }
    catch (e) {
      console.error('打开应用失败:', e);
    }
    return;
  }
  const pid = item.plugin_id || item.id.replace(/^plugin:/, '');
  await launchQuickTool(pid, selectedText.value ? { text: selectedText.value } : undefined);
}

async function closePanel() {
  toastMessage.value = '';
  inlineAction.value = null;
  showQrCodeCard.value = false;
  await getCurrentWindow().hide();
}

function handleActionSelect(item: { action: () => void | Promise<void> }) {
  void item.action();
}

// ─── 键盘导航与交互 ───

function handleKeydown(e: KeyboardEvent) {
  if (!hasData.value)
    return;

  if (e.altKey && e.key === 'Enter') {
    e.preventDefault();
    if (inlineAction.value?.content && !inlineAction.value.isLoading) {
      void handleReplaceOriginal(inlineAction.value.content);
    }
    return;
  }

  switch (e.key) {
    case 'ArrowLeft':
    case 'ArrowRight':
      if (hasContext.value) {
        e.preventDefault();
        activeTab.value = activeTab.value === 'context' ? 'dock' : 'context';
      }
      break;
    case 'ArrowDown':
      e.preventDefault();
      if (activeTab.value === 'context' && selectedIndex.value < actionList.value.length - 1) {
        selectedIndex.value++;
        scrollToSelected();
      }
      break;
    case 'ArrowUp':
      e.preventDefault();
      if (activeTab.value === 'context' && selectedIndex.value > 0) {
        selectedIndex.value--;
        scrollToSelected();
      }
      break;
    case 'Enter':
      e.preventDefault();
      if (activeTab.value === 'context' && actionList.value[selectedIndex.value]) {
        void actionList.value[selectedIndex.value].action();
      }
      break;
    case 'Escape':
      e.preventDefault();
      void closePanel();
      break;
    default:
      if (e.key >= '1' && e.key <= '9') {
        const idx = parseInt(e.key) - 1;
        if (hasContext.value && activeTab.value === 'context' && actionList.value[idx]) {
          e.preventDefault();
          void actionList.value[idx].action();
        }
        else if (activeTab.value === 'dock') {
          const toolId = configuredToolIds.value[idx];
          if (toolId) {
            e.preventDefault();
            void launchQuickTool(toolId, selectedText.value ? { text: selectedText.value } : undefined);
          }
        }
      }
      break;
  }
}

function scrollToSelected() {
  nextTick(() => {
    const el = document.querySelector('.sp-action.active');
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

async function loadPanelAppearanceSettings() {
  try {
    const opacityStr = await invoke<string | null>('get_setting', { key: 'super_panel_opacity' });
    if (opacityStr) {
      const val = parseInt(opacityStr, 10);
      if (Number.isFinite(val) && val >= 30 && val <= 100)
        panelOpacity.value = val;
    }
  }
  catch (e) {
    logger.warn('super-panel', '加载面板不透明度设置失败', e);
  }
  try {
    const blurStr = await invoke<string | null>('get_setting', { key: 'super_panel_blur' });
    if (blurStr) {
      const val = parseInt(blurStr, 10);
      if (Number.isFinite(val) && val >= 0 && val <= 60)
        panelBlur.value = val;
    }
  }
  catch (e) {
    logger.warn('super-panel', '加载面板模糊度设置失败', e);
  }
  try {
    const recentsStr = await invoke<string | null>('get_setting', { key: 'super_panel_show_recents' });
    if (recentsStr !== null && recentsStr !== undefined)
      showRecents.value = recentsStr !== 'false';
  }
  catch (e) {
    logger.warn('super-panel', '加载最近使用展示设置失败', e);
  }
  try {
    const clipStr = await invoke<string | null>('get_setting', { key: 'super_panel_show_clipboard' });
    if (clipStr !== null && clipStr !== undefined)
      showClipboard.value = clipStr !== 'false';
  }
  catch (e) {
    logger.warn('super-panel', '加载剪贴板预览设置失败', e);
  }
  try {
    const toolsStr = await invoke<string | null>('get_setting', { key: 'super_panel_quick_tools' });
    if (toolsStr) {
      const parsed = JSON.parse(toolsStr);
      if (Array.isArray(parsed) && parsed.length > 0) {
        configuredToolIds.value = parsed;
      }
    }
  }
  catch (e) {
    logger.warn('super-panel', '加载常用工具配置失败', e);
  }
}

async function loadDesktopHubData() {
  await loadPanelAppearanceSettings();
  try {
    const recents = await invoke<any[]>('get_recent_usage');
    if (recents && Array.isArray(recents)) {
      recentPlugins.value = recents.slice(0, 4).map(item => ({
        id: item.id,
        title: item.title || item.name || item.id,
        subtitle: item.subtitle,
        icon: item.icon,
        item_type: item.item_type,
        plugin_id: item.plugin_id,
      }));
    }
    else {
      recentPlugins.value = [];
    }
  }
  catch {
    recentPlugins.value = [];
  }
  try {
    const history = await getClipboardHistory(1);
    if (history && history.length > 0 && history[0].content?.trim()) {
      latestClipboard.value = history[0].content.trim().slice(0, 80);
    }
    else {
      latestClipboard.value = '';
    }
  }
  catch {
    latestClipboard.value = '';
  }
  void adjustWindowHeight();
}

// ─── 生命周期 ───

onMounted(async () => {
  void pluginsStore.loadPlugins();
  const unShowV2 = await listen<{
    selectedText: string
    windowInfo: ActiveWindowInfo | null
    matches: ContentMatchResult[]
    previews: SmartPreview[]
  }>('super-panel-show-v2', async (event) => {
    const data = event.payload;
    selectedText.value = data.selectedText || '';
    windowInfo.value = data.windowInfo || null;
    pluginMatches.value = data.matches || [];
    previews.value = data.previews || [];
    selectedIndex.value = 0;
    hasData.value = true;
    toastMessage.value = '';
    inlineAction.value = null;
    showQrCodeCard.value = false;
    activeTab.value = hasContext.value ? 'context' : 'dock';

    await loadDesktopHubData();
    await adjustWindowHeight();
    initResizeObserver();
  });
  unlisteners.push(unShowV2);

  window.addEventListener('keydown', handleKeydown);
  await loadDesktopHubData();
  await adjustWindowHeight();
  initResizeObserver();
});

onUnmounted(() => {
  unlisteners.forEach(fn => fn());
  window.removeEventListener('keydown', handleKeydown);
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
        @translate="runAiAction('translate')"
        @open-translator="launchQuickTool('translator', { text: selectedText })"
        @copy="copyToClipboard"
      />

      <SuperPanelMicroActions
        :selected-text="selectedText"
        :primary-preview="primaryPreview"
        :target-lang-label="targetLangLabel"
        :show-qr-code-card="showQrCodeCard"
        :inline-action="inlineAction"
        @run-ai-action="runAiAction"
        @run-text-transform="runTextTransform"
        @toggle-qr-code="showQrCodeCard = !showQrCodeCard"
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
