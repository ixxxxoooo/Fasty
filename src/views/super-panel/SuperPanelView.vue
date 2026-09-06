<!-- @author ixxxxoooo -->
<!-- 超级面板 v2 — 独立窗口 + 智能数据预览 + 可选操作列表 -->
<!-- 参考 uTools 超级面板：弹出面板 → 顶部显示智能预览（只读） → 下方列出可选操作 → 用户自主选择 -->
<!-- UI 对标 Launcher 列表风格：Apple 系统风格、lucide 图标、accent 选中态 -->
<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch, nextTick } from 'vue';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import { useI18n } from 'vue-i18n';
import { logger } from '@/utils/logger';
import type { ContentMatchResult, ActiveWindowInfo } from '@/types';
import type { SmartPreview } from '@/services/tauri';
import {
  Languages,
  Globe,
  Mail,
  Network,
  Braces,
  Calculator,
  Clock,
  Palette,
  Copy,
  Search,
  ExternalLink,
  Puzzle,
  FileText,
  Loader2,
  Check,
  Bot,
  type LucideIcon,
} from 'lucide-vue-next';

const { t } = useI18n();

// ─── 状态 ───

/** 选中的文本内容 */
const selectedText = ref('');
/** 当前活动窗口信息 */
const windowInfo = ref<ActiveWindowInfo | null>(null);
/** 插件匹配结果列表 */
const pluginMatches = ref<ContentMatchResult[]>([]);
/** 智能预览数据 */
const previews = ref<SmartPreview[]>([]);
/** 当前选中的操作索引 */
const selectedIndex = ref(0);
/** 是否已接收到数据 */
const hasData = ref(false);
/** 复制成功提示 */
const copyFeedback = ref('');

// ─── 内联翻译状态 ───

/** 翻译结果 */
const translationResult = ref('');
/** 是否正在翻译 */
const isTranslating = ref(false);
/** 翻译是否完成（用于显示翻译结果区域） */
const showTranslation = ref(false);

/** 事件监听清理列表 */
const unlisteners: (() => void)[] = [];

// ─── 操作项类型 ───

interface ActionItem {
  /** 唯一标识 */
  id: string;
  /** 显示标签 */
  label: string;
  /** lucide 图标组件 */
  icon: LucideIcon;
  /** 来源插件名（仅插件匹配项有） */
  pluginName?: string;
  /** 类型标签 */
  typeBadge?: string;
  /** 执行动作 */
  action: () => void | Promise<void>;
}

// ─── 计算属性 ───

/** 截取显示文本（过长时省略） */
const displayText = computed(() => {
  const text = selectedText.value;
  if (text.length > 60) return text.slice(0, 60) + '...';
  return text;
});

/** 有意义的预览（过滤掉 PlainText） */
const meaningfulPreviews = computed(() => {
  return previews.value.filter(p => p.type !== 'PlainText');
});

/** 是否有有意义的预览数据 */
const hasPreview = computed(() => meaningfulPreviews.value.length > 0);

/** 获取预览的 lucide 图标 */
function getPreviewIconComponent(type: string): LucideIcon {
  const map: Record<string, LucideIcon> = {
    Timestamp: Clock,
    Url: Globe,
    Color: Palette,
    IpAddress: Network,
    Json: Braces,
    MathExpr: Calculator,
    Email: Mail,
    Translation: Languages,
  };
  return map[type] || FileText;
}

/** 获取预览摘要文本（紧凑单行） */
function getPreviewSummary(preview: SmartPreview): string {
  switch (preview.type) {
    case 'Timestamp':
      return preview.formatted || '';
    case 'Url':
      return preview.domain || preview.url || '';
    case 'Color':
      return `${preview.hex || ''} ${preview.rgb || ''}`.trim();
    case 'IpAddress':
      return `${preview.ip || ''} (${preview.version || ''})`;
    case 'Json':
      return `${preview.line_count || 0} ${t('superPanel.preview.lines', '行')}`;
    case 'MathExpr':
      return `${preview.expr || ''} = ${preview.result || ''}`;
    case 'Email':
      return preview.email || '';
    case 'Translation':
      return preview.detected_lang === 'en' ? 'English' : '中文';
    default:
      return '';
  }
}

/** 获取预览副标题 */
function getPreviewSubtitle(preview: SmartPreview): string {
  switch (preview.type) {
    case 'Timestamp':
      return preview.relative || '';
    case 'Url':
      return `${preview.protocol || 'https'}://`;
    case 'Color':
      return '';
    case 'IpAddress':
      return '';
    case 'MathExpr':
      return '';
    case 'Translation':
      return t('superPanel.preview.canTranslate', '可翻译，在下方选择操作');
    default:
      return '';
  }
}

/**
 * 构建完整的操作列表
 */
const actionList = computed<ActionItem[]>(() => {
  const actions: ActionItem[] = [];

  // ── 1. 基于智能预览的内置操作 ──
  for (const preview of previews.value) {
    switch (preview.type) {
      case 'Translation':
        if (preview.detected_lang) {
          const targetLang = preview.detected_lang === 'en' ? '中文' : 'English';
          // AI 翻译（面板内直接翻译，不跳转插件）
          actions.push({
            id: `ai-translate-${preview.detected_lang}`,
            label: t('superPanel.action.aiTranslate', { target: targetLang }, `AI 翻译为${targetLang}`),
            icon: Bot,
            typeBadge: 'AI',
            action: () => doInlineTranslate(selectedText.value, preview.detected_lang!),
          });
        }
        break;

      case 'Url':
        if (preview.url) {
          actions.push({
            id: 'open-url',
            label: t('superPanel.action.openUrl', '在浏览器中打开'),
            icon: ExternalLink,
            typeBadge: preview.domain || 'URL',
            action: () => openUrl(preview.url!),
          });
        }
        break;

      case 'Email':
        if (preview.email) {
          actions.push({
            id: 'send-email',
            label: t('superPanel.action.sendEmail', '发送邮件'),
            icon: Mail,
            typeBadge: preview.domain || 'Email',
            action: () => openUrl(`mailto:${preview.email}`),
          });
        }
        break;

      case 'IpAddress':
        actions.push({
          id: 'ip-query',
          label: t('superPanel.action.queryIp', '查询 IP 信息'),
          icon: Network,
          typeBadge: preview.version || 'IP',
          action: () => openInPlugin('ip-query', '', preview.ip || selectedText.value),
        });
        break;

      case 'Json':
        actions.push({
          id: 'format-json',
          label: t('superPanel.action.formatJson', 'JSON 格式化'),
          icon: Braces,
          typeBadge: `${preview.line_count || ''}${t('superPanel.preview.lines', '行')}`,
          action: () => openInPlugin('json-formatter', '', selectedText.value),
        });
        break;

      case 'MathExpr':
        if (preview.result !== undefined) {
          actions.push({
            id: 'copy-math-result',
            label: t('superPanel.action.copyResult', { result: preview.result }, `复制计算结果: ${preview.result}`),
            icon: Calculator,
            typeBadge: `${preview.expr} =`,
            action: () => copyToClipboard(String(preview.result)),
          });
        }
        break;

      case 'Timestamp':
        if (preview.formatted) {
          actions.push({
            id: 'copy-timestamp',
            label: t('superPanel.action.copyFormatted', '复制格式化时间'),
            icon: Clock,
            typeBadge: preview.relative || '',
            action: () => copyToClipboard(preview.formatted!),
          });
        }
        break;

      case 'Color':
        if (preview.hex) {
          actions.push({
            id: 'copy-color',
            label: t('superPanel.action.copyColor', { color: preview.hex }, `复制颜色值 ${preview.hex}`),
            icon: Palette,
            typeBadge: preview.rgb || '',
            action: () => copyToClipboard(preview.hex!),
          });
        }
        break;
    }
  }

  // ── 2. 插件匹配结果 ──
  for (const m of pluginMatches.value) {
    actions.push({
      id: `plugin-${m.plugin_id}:${m.feature_code}`,
      label: m.label,
      icon: Puzzle,
      pluginName: m.plugin_name,
      typeBadge: m.match_type,
      action: () => selectPluginMatch(m),
    });
  }

  // ── 3. 通用操作 ──
  if (selectedText.value.trim()) {
    actions.push({
      id: 'copy-text',
      label: t('superPanel.action.copyText', '复制选中文本'),
      icon: Copy,
      typeBadge: t('superPanel.action.builtIn', '内置'),
      action: () => copyToClipboard(selectedText.value),
    });

    actions.push({
      id: 'search-text',
      label: t('superPanel.action.searchText', '搜索选中文本'),
      icon: Search,
      typeBadge: t('superPanel.action.builtIn', '内置'),
      action: () => openUrl(`https://www.google.com/search?q=${encodeURIComponent(selectedText.value)}`),
    });
  }

  return actions;
});

// ─── 方法 ───

/**
 * 在面板内使用 AI 直接翻译（不跳转插件）
 * @param text 需要翻译的文本
 * @param sourceLang 源语言
 */
async function doInlineTranslate(text: string, sourceLang: string) {
  if (!text.trim() || isTranslating.value) return;

  isTranslating.value = true;
  showTranslation.value = true;
  translationResult.value = '';
  adjustWindowHeight();

  try {
    const targetLang = sourceLang === 'en' ? '中文' : 'English';
    const result = await invoke<{ role: string; content: string | null }>('ai_chat', {
      messages: [
        {
          role: 'system',
          content: `You are a professional translator. Translate the following text to ${targetLang}. Only output the translation result, nothing else. Do not add any explanations.`,
        },
        { role: 'user', content: text },
      ],
    });
    if (result?.content) {
      translationResult.value = result.content;
    } else {
      translationResult.value = t('superPanel.action.translateFailed', '翻译失败');
    }
  } catch (e) {
    logger.warn('super-panel', `AI 翻译失败: ${e}`);
    // AI 不可用时回退到免费翻译 API
    try {
      const fromCode = sourceLang === 'en' ? 'en' : 'zh-CN';
      const toCode = sourceLang === 'en' ? 'zh-CN' : 'en';
      const fallback = await invoke<string>('translate_text', {
        text, from: fromCode, to: toCode,
      });
      translationResult.value = fallback;
    } catch (e2) {
      translationResult.value = t('superPanel.action.translateFailed', '翻译失败');
      logger.error('super-panel', `翻译回退也失败: ${e2}`);
    }
  } finally {
    isTranslating.value = false;
    adjustWindowHeight();
  }
}

/** 重置翻译状态 */
function resetTranslation() {
  showTranslation.value = false;
  translationResult.value = '';
  isTranslating.value = false;
}

/**
 * 跳转到插件处理
 */
async function openInPlugin(pluginId: string, command: string, content: string) {
  const query: Record<string, string> = { from: 'super-panel' };
  if (command) query.command = command;
  if (content) query.initialContent = content;

  await getCurrentWindow().hide();

  const { emit } = await import('@tauri-apps/api/event');
  await emit('super-panel-navigate', { pluginId, query });
}

/**
 * 选择插件匹配项
 */
async function selectPluginMatch(result: ContentMatchResult) {
  const query: Record<string, string> = {
    command: result.feature_code,
    matchType: result.match_type,
    from: 'super-panel',
  };
  if (selectedText.value) {
    query.initialContent = selectedText.value;
  }

  await getCurrentWindow().hide();

  const { emit } = await import('@tauri-apps/api/event');
  await emit('super-panel-navigate', {
    pluginId: result.plugin_id,
    query,
  });
}

/** 在浏览器中打开 URL */
async function openUrl(url: string) {
  try {
    await invoke('plugin:opener|open_url', { url });
  } catch {
    window.open(url, '_blank');
  }
  await getCurrentWindow().hide();
}

/** 复制文本到剪贴板 */
async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    copyFeedback.value = t('superPanel.action.copied', '已复制');
    setTimeout(() => { copyFeedback.value = ''; }, 1200);
  } catch {
    logger.warn('super-panel', '复制到剪贴板失败');
  }
  setTimeout(() => void closePanel(), 600);
}

/** 关闭面板 */
async function closePanel() {
  hasData.value = false;
  copyFeedback.value = '';
  resetTranslation();
  await getCurrentWindow().hide();
}

/** 执行选中的操作 */
function executeSelected() {
  const item = actionList.value[selectedIndex.value];
  if (item) void item.action();
}

/** 键盘导航 */
function handleKeydown(e: KeyboardEvent) {
  if (!hasData.value) return;

  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault();
      if (selectedIndex.value < actionList.value.length - 1) {
        selectedIndex.value++;
        scrollToSelected();
      }
      break;
    case 'ArrowUp':
      e.preventDefault();
      if (selectedIndex.value > 0) {
        selectedIndex.value--;
        scrollToSelected();
      }
      break;
    case 'Enter':
      e.preventDefault();
      executeSelected();
      break;
    case 'Escape':
      e.preventDefault();
      void closePanel();
      break;
    default:
      if (e.key >= '1' && e.key <= '9') {
        const idx = parseInt(e.key) - 1;
        if (actionList.value[idx]) {
          e.preventDefault();
          void actionList.value[idx].action();
        }
      }
      break;
  }
}

/** 滚动到选中项 */
function scrollToSelected() {
  nextTick(() => {
    const el = document.querySelector('.sp-action.active');
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

/** 调整窗口高度以适应内容 */
async function adjustWindowHeight() {
  await nextTick();
  // 等两帧确保 DOM 更新完毕
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const container = document.querySelector('.super-panel-root');
  if (container) {
    const height = Math.min(Math.max(container.scrollHeight + 2, 80), 480);
    try {
      await getCurrentWindow().setSize(
        new (await import('@tauri-apps/api/dpi')).LogicalSize(380, height)
      );
    } catch {
      // 忽略
    }
  }
}

// ─── 生命周期 ───

onMounted(async () => {
  const unShow = await listen<{
    selectedText: string;
    windowInfo: ActiveWindowInfo | null;
    matches: ContentMatchResult[];
    previews: SmartPreview[];
    cursorPosition: { x: number; y: number };
  }>('super-panel-show-v2', (event) => {
    const data = event.payload;
    selectedText.value = data.selectedText || '';
    windowInfo.value = data.windowInfo || null;
    pluginMatches.value = data.matches || [];
    previews.value = data.previews || [];
    selectedIndex.value = 0;
    hasData.value = true;
    copyFeedback.value = '';
    resetTranslation();

    logger.info('super-panel', `超级面板触发: ${pluginMatches.value.length} 个匹配, ${previews.value.length} 个预览`);
    adjustWindowHeight();

    if (pluginMatches.value.length === 0 && !hasPreview.value && !selectedText.value.trim()) {
      setTimeout(() => {
        if (hasData.value && actionList.value.length === 0) void closePanel();
      }, 3000);
    }
  });
  unlisteners.push(unShow);

  const unShowLegacy = await listen<{
    selectedText: string;
    windowInfo: ActiveWindowInfo | null;
    matches: ContentMatchResult[];
  }>('super-panel-show', (event) => {
    const data = event.payload;
    selectedText.value = data.selectedText || '';
    windowInfo.value = data.windowInfo || null;
    pluginMatches.value = data.matches || [];
    previews.value = [];
    selectedIndex.value = 0;
    hasData.value = true;
    copyFeedback.value = '';
    resetTranslation();
    adjustWindowHeight();
  });
  unlisteners.push(unShowLegacy);

  window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  unlisteners.forEach(fn => fn());
  window.removeEventListener('keydown', handleKeydown);
});

watch([actionList, previews], () => {
  adjustWindowHeight();
});
</script>

<template>
  <div class="super-panel-root" v-if="hasData">
    <!-- 复制成功提示 -->
    <Transition name="toast">
      <div v-if="copyFeedback" class="sp-toast">
        <Copy :size="12" />
        <span>{{ copyFeedback }}</span>
      </div>
    </Transition>

    <!-- 智能预览条（紧凑的单行预览信息） -->
    <div class="sp-preview-bar" v-if="hasPreview">
      <div
        v-for="(preview, idx) in meaningfulPreviews"
        :key="idx"
        class="sp-preview-chip"
      >
        <div class="sp-preview-icon-wrap">
          <component :is="getPreviewIconComponent(preview.type)" :size="14" />
        </div>
        <div class="sp-preview-text">
          <span class="sp-preview-main">{{ getPreviewSummary(preview) }}</span>
          <span v-if="getPreviewSubtitle(preview)" class="sp-preview-sub">{{ getPreviewSubtitle(preview) }}</span>
        </div>
        <!-- 颜色预览色块 -->
        <div
          v-if="preview.type === 'Color' && preview.hex"
          class="sp-color-dot"
          :style="{ background: preview.hex }"
        />
      </div>
    </div>

    <!-- 选中文本上下文 -->
    <div class="sp-context" v-if="selectedText">
      <span class="sp-context-label">{{ displayText }}</span>
      <span v-if="windowInfo" class="sp-context-app">{{ windowInfo.app_name }}</span>
    </div>

    <!-- 内联翻译结果区域 -->
    <div class="sp-translate-result" v-if="showTranslation">
      <div class="sp-translate-header">
        <Bot :size="14" class="sp-translate-icon" />
        <span class="sp-translate-title">{{ t('superPanel.action.translateResult', 'AI 翻译') }}</span>
        <div style="flex:1" />
        <button
          v-if="translationResult && !isTranslating"
          class="sp-translate-copy"
          @click="copyToClipboard(translationResult)"
        >
          <Copy :size="12" />
        </button>
      </div>
      <div v-if="isTranslating" class="sp-translate-loading">
        <Loader2 :size="14" class="sp-spin" />
        <span>{{ t('superPanel.action.translatingText', '翻译中...') }}</span>
      </div>
      <div v-else class="sp-translate-text">{{ translationResult }}</div>
    </div>

    <!-- 操作列表 -->
    <div class="sp-action-list" v-if="actionList.length > 0">
      <button
        v-for="(item, idx) in actionList"
        :key="item.id"
        :class="['sp-action', { active: idx === selectedIndex }]"
        @click="item.action()"
        @mouseenter="selectedIndex = idx"
      >
        <div class="sp-action-icon-wrap">
          <component :is="item.icon" :size="18" />
        </div>
        <div class="sp-action-body">
          <span class="sp-action-label">{{ item.label }}</span>
          <span v-if="item.typeBadge" class="sp-action-badge">{{ item.typeBadge }}</span>
        </div>
        <span v-if="item.pluginName" class="sp-action-source">{{ item.pluginName }}</span>
        <span v-else class="sp-action-key">{{ idx < 9 ? idx + 1 : '' }}</span>
      </button>
    </div>

    <!-- 空状态 -->
    <div class="sp-empty" v-else-if="!hasPreview">
      <Search :size="24" class="sp-empty-icon" />
      <span>{{ t('superPanel.noMatch', '没有匹配的功能') }}</span>
    </div>

    <!-- 底栏 -->
    <div class="sp-footer">
      <span class="sp-hint"><kbd>↑↓</kbd> {{ t('common.navigate', '导航') }}</span>
      <span class="sp-hint"><kbd>↵</kbd> {{ t('common.select', '选择') }}</span>
      <span class="sp-hint"><kbd>1-9</kbd> {{ t('superPanel.quickSelect', '快选') }}</span>
      <span class="sp-hint"><kbd>esc</kbd> {{ t('common.close', '关闭') }}</span>
    </div>
  </div>
</template>

<style scoped>
/* ── 根容器 ── */
.super-panel-root {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-height: 60px;
  max-height: 100vh;
  background: var(--color-bg-primary, #ffffff);
  border-radius: var(--radius-xl, 16px);
  overflow: hidden;
  font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif);
  animation: sp-in 0.12s ease-out;
  box-shadow: var(--shadow-window, 0 24px 80px rgba(0,0,0,0.16), 0 2px 8px rgba(0,0,0,0.08));
}
@keyframes sp-in {
  from { opacity: 0; transform: scale(0.97) translateY(-3px); }
  to { opacity: 1; transform: none; }
}

/* ── 复制提示 ── */
.sp-toast {
  position: absolute;
  top: 6px;
  right: 8px;
  display: flex;
  align-items: center;
  gap: 4px;
  background: var(--color-success, #34c759);
  color: #fff;
  font-size: 11px;
  font-weight: 500;
  padding: 3px 8px;
  border-radius: 6px;
  z-index: 10;
}
.toast-enter-active { animation: sp-in 0.15s ease-out; }
.toast-leave-active { transition: opacity 0.15s; }
.toast-leave-to { opacity: 0; }

/* ── 智能预览条 ── */
.sp-preview-bar {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 6px 8px;
  background: var(--color-bg-secondary, #f5f5f7);
  border-bottom: 0.5px solid var(--color-border-light, #e5e5ea);
}

.sp-preview-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 6px;
  border-radius: var(--radius-sm, 4px);
}

.sp-preview-icon-wrap {
  width: 24px;
  height: 24px;
  border-radius: var(--radius-sm, 4px);
  background: var(--color-bg-tertiary, #e8e8ed);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--color-text-secondary, #6e6e73);
}

.sp-preview-text {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  flex: 1;
}

.sp-preview-main {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-primary, #1d1d1f);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sp-preview-sub {
  font-size: 11px;
  color: var(--color-text-tertiary, #86868b);
  white-space: nowrap;
  flex-shrink: 0;
}

.sp-color-dot {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  border: 0.5px solid var(--color-border, #d2d2d7);
  flex-shrink: 0;
}

/* ── 内联翻译结果 ── */
.sp-translate-result {
  padding: 8px 12px;
  border-bottom: 0.5px solid var(--color-border-light, #e5e5ea);
  background: var(--color-bg-secondary, #f5f5f7);
}
.sp-translate-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}
.sp-translate-icon {
  color: var(--color-accent, #007aff);
}
.sp-translate-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-tertiary, #86868b);
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.sp-translate-copy {
  display: flex;
  align-items: center;
  padding: 2px 4px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary, #86868b);
  border-radius: 3px;
  cursor: pointer;
}
.sp-translate-copy:hover {
  background: var(--color-bg-tertiary, #e8e8ed);
  color: var(--color-accent, #007aff);
}
.sp-translate-loading {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--color-text-tertiary, #86868b);
  padding: 2px 0;
}
.sp-spin {
  animation: sp-spin 1s linear infinite;
}
@keyframes sp-spin {
  to { transform: rotate(360deg); }
}
.sp-translate-text {
  font-size: 13px;
  line-height: 1.5;
  color: var(--color-text-primary, #1d1d1f);
  word-break: break-word;
  user-select: text;
}

/* ── 选中文本上下文 ── */
.sp-context {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 14px;
  border-bottom: 0.5px solid var(--color-border-light, #e5e5ea);
}

.sp-context-label {
  font-size: 12px;
  color: var(--color-text-secondary, #6e6e73);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.sp-context-app {
  font-size: 11px;
  color: var(--color-accent, #007aff);
  font-weight: 500;
  flex-shrink: 0;
}

/* ── 操作列表 ── */
.sp-action-list {
  overflow-y: auto;
  padding: 4px;
  flex: 1;
  max-height: 300px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sp-action {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 7px 12px;
  border: none;
  background: transparent;
  border-radius: var(--radius-md, 8px);
  cursor: pointer;
  text-align: left;
  transition: background 0.1s ease;
  gap: 10px;
}

.sp-action:hover {
  background: var(--color-bg-secondary, #f5f5f7);
}

.sp-action.active {
  background: var(--color-accent, #007aff);
}

.sp-action.active .sp-action-label,
.sp-action.active .sp-action-key {
  color: #ffffff;
}
.sp-action.active .sp-action-badge {
  background: rgba(255,255,255,0.2);
  color: rgba(255,255,255,0.85);
}
.sp-action.active .sp-action-source {
  color: rgba(255,255,255,0.65);
}
.sp-action.active .sp-action-icon-wrap {
  background: rgba(255,255,255,0.2);
  color: #ffffff;
}

.sp-action-icon-wrap {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm, 4px);
  background: var(--color-bg-secondary, #f5f5f7);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--color-text-secondary, #6e6e73);
  transition: background 0.1s, color 0.1s;
}

.sp-action-body {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
}

.sp-action-label {
  font-size: 14px;
  font-weight: 500;
  color: var(--color-text-primary, #1d1d1f);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.1s;
}

.sp-action-badge {
  font-size: 10px;
  color: var(--color-text-tertiary, #86868b);
  background: var(--color-bg-secondary, #f5f5f7);
  padding: 1px 6px;
  border-radius: 4px;
  flex-shrink: 0;
  font-weight: 500;
  transition: background 0.1s, color 0.1s;
}

.sp-action-source {
  font-size: 11px;
  color: var(--color-text-tertiary, #86868b);
  flex-shrink: 0;
  transition: color 0.1s;
}

.sp-action-key {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  background: var(--color-bg-tertiary, #e8e8ed);
  color: var(--color-text-tertiary, #86868b);
  font-size: 10px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: background 0.1s, color 0.1s;
}

.sp-action.active .sp-action-key {
  background: rgba(255,255,255,0.2);
}

/* ── 空状态 ── */
.sp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 28px 20px;
  color: var(--color-text-tertiary, #86868b);
  font-size: 13px;
}
.sp-empty-icon {
  opacity: 0.35;
}

/* ── 底栏 ── */
.sp-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 5px 12px;
  border-top: 0.5px solid var(--color-border-light, #e5e5ea);
  background: var(--color-bg-secondary, #f5f5f7);
}

.sp-hint {
  font-size: 10px;
  color: var(--color-text-tertiary, #86868b);
  display: flex;
  align-items: center;
  gap: 3px;
}

.sp-hint kbd {
  font-family: inherit;
  font-size: 9px;
  font-weight: 600;
  color: var(--color-text-secondary, #6e6e73);
  background: var(--color-bg-tertiary, #e8e8ed);
  padding: 1px 4px;
  border-radius: 3px;
  line-height: 1;
}

/* ── 深色模式适配 ── */
:root.dark .super-panel-root {
  background: var(--color-bg-primary, #1c1c1e);
}
:root.dark .sp-preview-bar {
  background: var(--color-bg-secondary, #2c2c2e);
}
:root.dark .sp-footer {
  background: var(--color-bg-secondary, #2c2c2e);
}
</style>
