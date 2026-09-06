<!-- @author ixxxxoooo -->
<!-- 超级面板 v2 — 独立窗口 + 智能数据预览 + 增强匹配列表 -->
<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch, nextTick } from 'vue';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import { useI18n } from 'vue-i18n';
import { logger } from '@/utils/logger';
import type { ContentMatchResult, ActiveWindowInfo } from '@/types';
import type { SmartPreview } from '@/services/tauri';

const { t } = useI18n();

// ─── 状态 ───

/** 选中的文本内容 */
const selectedText = ref('');
/** 当前活动窗口信息 */
const windowInfo = ref<ActiveWindowInfo | null>(null);
/** 匹配结果列表 */
const matches = ref<ContentMatchResult[]>([]);
/** 智能预览数据 */
const previews = ref<SmartPreview[]>([]);
/** 当前选中的结果索引 */
const selectedIndex = ref(0);
/** 是否已接收到数据（用于显示内容） */
const hasData = ref(false);
/** 翻译结果（异步加载） */
const translationResult = ref('');
/** 翻译加载中 */
const translating = ref(false);

/** 事件监听清理列表 */
const unlisteners: (() => void)[] = [];

// ─── 计算属性 ───

/** 截取显示文本（过长时省略） */
const displayText = computed(() => {
  const text = selectedText.value;
  if (text.length > 60) return text.slice(0, 60) + '...';
  return text;
});

/** 主预览（第一个非 PlainText 的预览） */
const primaryPreview = computed(() => {
  return previews.value.find(p => p.type !== 'PlainText') || previews.value[0] || null;
});

/** 是否有有意义的预览数据 */
const hasPreview = computed(() => {
  return previews.value.length > 0 && previews.value[0]?.type !== 'PlainText';
});

// ─── 方法 ───

/**
 * 选择匹配项并跳转到对应插件
 * @param result 选中的匹配结果
 */
async function selectMatch(result: ContentMatchResult) {
  const query: Record<string, string> = {
    command: result.feature_code,
    matchType: result.match_type,
    from: 'super-panel',
  };
  if (selectedText.value) {
    query.initialContent = selectedText.value;
  }

  // 隐藏超级面板窗口
  await getCurrentWindow().hide();

  // 通过事件通知 launcher 导航到插件
  const { emit } = await import('@tauri-apps/api/event');
  await emit('super-panel-navigate', {
    pluginId: result.plugin_id,
    query,
  });
}

/** 关闭面板 */
async function closePanel() {
  hasData.value = false;
  await getCurrentWindow().hide();
}

/** 键盘导航 */
function handleKeydown(e: KeyboardEvent) {
  if (!hasData.value) return;

  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault();
      if (selectedIndex.value < matches.value.length - 1) {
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
      if (matches.value[selectedIndex.value]) {
        selectMatch(matches.value[selectedIndex.value]);
      }
      break;
    case 'Escape':
      e.preventDefault();
      void closePanel();
      break;
    default:
      // 数字键快捷选择（1-9）
      if (e.key >= '1' && e.key <= '9') {
        const idx = parseInt(e.key) - 1;
        if (matches.value[idx]) {
          e.preventDefault();
          selectMatch(matches.value[idx]);
        }
      }
      break;
  }
}

/** 滚动到选中项 */
function scrollToSelected() {
  nextTick(() => {
    const el = document.querySelector('.sp-item.active');
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

/** 异步加载翻译 */
async function loadTranslation(text: string, sourceLang: string) {
  translating.value = true;
  translationResult.value = '';
  try {
    const targetLang = sourceLang === 'en' ? '中文' : 'English';
    const result = await invoke<{ content: string }>('ai_chat', {
      messages: [
        {
          role: 'system',
          content: `You are a translator. Translate the following text to ${targetLang}. Only output the translation, nothing else.`,
        },
        { role: 'user', content: text },
      ],
    });
    if (result?.content) {
      translationResult.value = result.content;
    }
  } catch (e) {
    logger.warn('super-panel', `翻译失败: ${e}`);
  } finally {
    translating.value = false;
  }
}

/** 调整窗口高度以适应内容 */
async function adjustWindowHeight() {
  await nextTick();
  const container = document.querySelector('.super-panel-root');
  if (container) {
    const height = Math.min(Math.max(container.scrollHeight + 2, 120), 560);
    try {
      await getCurrentWindow().setSize(new (await import('@tauri-apps/api/dpi')).LogicalSize(420, height));
    } catch (e) {
      // 忽略窗口大小调整失败
    }
  }
}

/** 获取预览类型的图标 */
function getPreviewIcon(type: string): string {
  const icons: Record<string, string> = {
    Timestamp: '🕐',
    Url: '🔗',
    Color: '🎨',
    IpAddress: '🌐',
    Json: '📋',
    MathExpr: '🔢',
    Email: '📧',
    Translation: '🌍',
    PlainText: '📝',
  };
  return icons[type] || '📄';
}

/** 获取预览类型的标签 */
function getPreviewLabel(type: string): string {
  const labels: Record<string, string> = {
    Timestamp: t('superPanel.preview.timestamp', '时间戳'),
    Url: t('superPanel.preview.url', 'URL'),
    Color: t('superPanel.preview.color', '颜色'),
    IpAddress: t('superPanel.preview.ip', 'IP 地址'),
    Json: 'JSON',
    MathExpr: t('superPanel.preview.math', '计算'),
    Email: t('superPanel.preview.email', '邮箱'),
    Translation: t('superPanel.preview.translation', '翻译'),
    PlainText: t('superPanel.preview.text', '文本'),
  };
  return labels[type] || type;
}

// ─── 生命周期 ───

onMounted(async () => {
  // 监听超级面板增强版事件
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
    matches.value = data.matches || [];
    previews.value = data.previews || [];
    selectedIndex.value = 0;
    hasData.value = true;
    translationResult.value = '';
    translating.value = false;

    logger.info('super-panel', `超级面板 v2 触发: ${matches.value.length} 个匹配, ${previews.value.length} 个预览`);

    // 自适应窗口高度
    adjustWindowHeight();

    // 如果检测到翻译候选，异步加载翻译
    const translationPreview = previews.value.find(p => p.type === 'Translation');
    if (translationPreview?.source && translationPreview?.detected_lang) {
      loadTranslation(translationPreview.source, translationPreview.detected_lang);
    }

    // 如果没有匹配结果且没有有意义的预览，3 秒后自动关闭
    if (matches.value.length === 0 && !hasPreview.value) {
      setTimeout(() => {
        if (hasData.value && matches.value.length === 0) {
          void closePanel();
        }
      }, 3000);
    }
  });
  unlisteners.push(unShow);

  // 兼容旧版事件
  const unShowLegacy = await listen<{
    selectedText: string;
    windowInfo: ActiveWindowInfo | null;
    matches: ContentMatchResult[];
  }>('super-panel-show', (event) => {
    const data = event.payload;
    selectedText.value = data.selectedText || '';
    windowInfo.value = data.windowInfo || null;
    matches.value = data.matches || [];
    previews.value = [];
    selectedIndex.value = 0;
    hasData.value = true;
    adjustWindowHeight();
  });
  unlisteners.push(unShowLegacy);

  // 全局键盘监听
  window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  unlisteners.forEach(fn => fn());
  window.removeEventListener('keydown', handleKeydown);
});

// 监听匹配列表变化，自动调整高度
watch([matches, previews], () => {
  adjustWindowHeight();
});
</script>

<template>
  <div class="super-panel-root" v-if="hasData">
    <!-- 智能预览区 -->
    <div class="sp-preview" v-if="hasPreview">
      <div v-for="(preview, idx) in previews.filter(p => p.type !== 'PlainText')" :key="idx" class="sp-preview-item">
        <div class="sp-preview-header">
          <span class="sp-preview-icon">{{ getPreviewIcon(preview.type) }}</span>
          <span class="sp-preview-label">{{ getPreviewLabel(preview.type) }}</span>
        </div>
        <div class="sp-preview-body">
          <!-- 时间戳预览 -->
          <template v-if="preview.type === 'Timestamp'">
            <div class="sp-preview-main">{{ preview.formatted }}</div>
            <div class="sp-preview-sub">{{ preview.relative }}</div>
          </template>

          <!-- URL 预览 -->
          <template v-else-if="preview.type === 'Url'">
            <div class="sp-preview-main">{{ preview.domain }}</div>
            <div class="sp-preview-sub">{{ preview.protocol }}://</div>
          </template>

          <!-- 颜色预览 -->
          <template v-else-if="preview.type === 'Color'">
            <div class="sp-color-row">
              <div class="sp-color-swatch" :style="{ background: preview.hex }" />
              <div>
                <div class="sp-preview-main">{{ preview.hex }}</div>
                <div class="sp-preview-sub">{{ preview.rgb }}</div>
              </div>
            </div>
          </template>

          <!-- IP 预览 -->
          <template v-else-if="preview.type === 'IpAddress'">
            <div class="sp-preview-main">{{ preview.ip }}</div>
            <div class="sp-preview-sub">{{ preview.version }}</div>
          </template>

          <!-- JSON 预览 -->
          <template v-else-if="preview.type === 'Json'">
            <pre class="sp-json-preview">{{ preview.formatted }}</pre>
            <div class="sp-preview-sub">{{ preview.line_count }} {{ t('superPanel.preview.lines', '行') }}</div>
          </template>

          <!-- 数学表达式预览 -->
          <template v-else-if="preview.type === 'MathExpr'">
            <div class="sp-math-row">
              <span class="sp-math-expr">{{ preview.expr }}</span>
              <span class="sp-math-eq">=</span>
              <span class="sp-math-result">{{ preview.result }}</span>
            </div>
          </template>

          <!-- 邮箱预览 -->
          <template v-else-if="preview.type === 'Email'">
            <div class="sp-preview-main">{{ preview.email }}</div>
            <div class="sp-preview-sub">{{ preview.domain }}</div>
          </template>

          <!-- 翻译预览 -->
          <template v-else-if="preview.type === 'Translation'">
            <div class="sp-preview-sub">
              {{ preview.detected_lang === 'en' ? 'English → 中文' : '中文 → English' }}
            </div>
            <div v-if="translating" class="sp-translation-loading">
              {{ t('superPanel.preview.translating', '翻译中...') }}
            </div>
            <div v-else-if="translationResult" class="sp-preview-main sp-translation-text">
              {{ translationResult }}
            </div>
          </template>
        </div>
      </div>
    </div>

    <!-- 选中文本 + 来源预览 -->
    <div class="sp-context" v-if="selectedText || windowInfo">
      <div v-if="selectedText" class="sp-selected-text">
        <span class="sp-text-label">{{ t('superPanel.selectedText', '选中文本') }}:</span>
        <span class="sp-text-content">{{ displayText }}</span>
      </div>
      <div v-if="windowInfo" class="sp-window-info">
        <span class="sp-app-name">{{ windowInfo.app_name }}</span>
        <span v-if="windowInfo.window_title" class="sp-window-title">— {{ windowInfo.window_title }}</span>
      </div>
    </div>

    <!-- 匹配结果列表 -->
    <div class="sp-match-list" v-if="matches.length > 0">
      <button
        v-for="(m, idx) in matches"
        :key="`${m.plugin_id}:${m.feature_code}:${idx}`"
        :class="['sp-item', { active: idx === selectedIndex }]"
        @click="selectMatch(m)"
        @mouseenter="selectedIndex = idx"
      >
        <div class="sp-item-left">
          <span class="sp-item-number">{{ idx + 1 }}</span>
          <div class="sp-item-info">
            <span class="sp-item-label">{{ m.label }}</span>
            <span class="sp-item-type-badge">{{ m.match_type }}</span>
          </div>
        </div>
        <span class="sp-item-plugin">{{ m.plugin_name }}</span>
      </button>
    </div>

    <!-- 空状态 -->
    <div class="sp-empty" v-else-if="!hasPreview">
      <span>{{ t('superPanel.noMatch', '没有匹配的功能') }}</span>
    </div>

    <!-- 底栏 -->
    <div class="sp-footer">
      <span class="sp-hint">↑↓ {{ t('common.navigate', '导航') }}</span>
      <span class="sp-hint">↵ {{ t('common.select', '选择') }}</span>
      <span class="sp-hint">1-9 {{ t('superPanel.quickSelect', '快选') }}</span>
      <span class="sp-hint">Esc {{ t('common.close', '关闭') }}</span>
    </div>
  </div>
</template>

<style scoped>
.super-panel-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-height: 100px;
  max-height: 100vh;
  background: var(--color-bg-secondary, #1e1e2e);
  border-radius: 12px;
  overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  animation: sp-fade-in 0.15s ease-out;
}

@keyframes sp-fade-in {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(-4px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

/* ── 智能预览区 ── */
.sp-preview {
  padding: 10px 14px;
  border-bottom: 1px solid var(--color-border-light, rgba(255,255,255,0.08));
  background: var(--color-bg-tertiary, rgba(255,255,255,0.03));
}

.sp-preview-item {
  margin-bottom: 6px;
}

.sp-preview-item:last-child {
  margin-bottom: 0;
}

.sp-preview-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}

.sp-preview-icon {
  font-size: 14px;
  line-height: 1;
}

.sp-preview-label {
  font-size: 11px;
  color: var(--color-text-tertiary, #888);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  font-weight: 600;
}

.sp-preview-body {
  padding-left: 22px;
}

.sp-preview-main {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text-primary, #e0e0e0);
  line-height: 1.3;
}

.sp-preview-sub {
  font-size: 11px;
  color: var(--color-text-tertiary, #888);
  margin-top: 2px;
}

/* 颜色预览 */
.sp-color-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sp-color-swatch {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  border: 1px solid rgba(255,255,255,0.15);
  flex-shrink: 0;
}

/* JSON 预览 */
.sp-json-preview {
  font-size: 11px;
  font-family: 'SF Mono', 'Fira Code', monospace;
  color: var(--color-text-secondary, #ccc);
  background: var(--color-bg-primary, rgba(0,0,0,0.2));
  padding: 6px 8px;
  border-radius: 4px;
  max-height: 100px;
  overflow: auto;
  margin: 4px 0;
  white-space: pre-wrap;
  word-break: break-all;
}

/* 数学表达式 */
.sp-math-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
}

.sp-math-expr {
  color: var(--color-text-secondary, #ccc);
  font-family: 'SF Mono', monospace;
}

.sp-math-eq {
  color: var(--color-text-tertiary, #888);
}

.sp-math-result {
  font-weight: 700;
  color: var(--color-accent, #7c5cff);
  font-family: 'SF Mono', monospace;
}

/* 翻译 */
.sp-translation-loading {
  font-size: 12px;
  color: var(--color-text-tertiary, #888);
  font-style: italic;
  animation: sp-pulse 1.5s ease-in-out infinite;
}

@keyframes sp-pulse {
  0%, 100% { opacity: 0.5; }
  50% { opacity: 1; }
}

.sp-translation-text {
  font-size: 14px;
  line-height: 1.4;
  margin-top: 4px;
}

/* ── 选中文本上下文 ── */
.sp-context {
  padding: 8px 14px;
  border-bottom: 1px solid var(--color-border-light, rgba(255,255,255,0.08));
}

.sp-selected-text {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.sp-text-label {
  color: var(--color-text-tertiary, #888);
  flex-shrink: 0;
  font-size: 11px;
}

.sp-text-content {
  color: var(--color-text-primary, #e0e0e0);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sp-window-info {
  margin-top: 3px;
  font-size: 11px;
  color: var(--color-text-tertiary, #888);
  display: flex;
  align-items: center;
  gap: 4px;
}

.sp-app-name {
  color: var(--color-accent, #7c5cff);
  font-weight: 500;
}

.sp-window-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── 匹配列表 ── */
.sp-match-list {
  overflow-y: auto;
  padding: 4px;
  flex: 1;
  max-height: 300px;
}

.sp-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 7px 10px;
  border: none;
  background: transparent;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  transition: background 0.1s ease;
  gap: 8px;
}

.sp-item:hover,
.sp-item.active {
  background: var(--color-bg-tertiary, rgba(255,255,255,0.06));
}

.sp-item.active {
  background: color-mix(in srgb, var(--color-accent, #7c5cff) 12%, transparent);
}

.sp-item-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.sp-item-number {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  background: var(--color-bg-tertiary, rgba(255,255,255,0.06));
  color: var(--color-text-tertiary, #888);
  font-size: 10px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.sp-item-info {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.sp-item-label {
  font-size: 13px;
  color: var(--color-text-primary, #e0e0e0);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sp-item-type-badge {
  font-size: 9px;
  color: var(--color-text-tertiary, #888);
  background: var(--color-bg-tertiary, rgba(255,255,255,0.06));
  padding: 1px 5px;
  border-radius: 3px;
  flex-shrink: 0;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.sp-item-plugin {
  font-size: 11px;
  color: var(--color-text-tertiary, #888);
  flex-shrink: 0;
}

/* ── 空状态 ── */
.sp-empty {
  padding: 24px;
  text-align: center;
  color: var(--color-text-tertiary, #888);
  font-size: 13px;
}

/* ── 底栏 ── */
.sp-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 6px 12px;
  border-top: 1px solid var(--color-border-light, rgba(255,255,255,0.08));
  background: var(--color-bg-tertiary, rgba(255,255,255,0.03));
}

.sp-hint {
  font-size: 10px;
  color: var(--color-text-tertiary, #888);
  letter-spacing: 0.2px;
}
</style>
