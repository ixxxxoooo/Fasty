<!-- @author ixxxxoooo -->
<!-- Mermaid 编辑器 — 实时编辑/预览、模板、AI 辅助、导出与悬浮窗 -->
<script setup lang="ts">
import {
  AlertCircle,
  Bot,
  Check,
  ClipboardPaste,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  LayoutTemplate,
  Loader2,
  PanelLeft,
  Sparkles,
  Square,
  Wand2,
} from 'lucide-vue-next';
import mermaid from 'mermaid';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import CodeEditor from '@/components/editor/CodeEditor.vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import {
  blobToBase64,
  buildAiSystemPrompt,
  extractMermaidCode,
  looksLikeMermaid,
  sanitizeAiMermaidReply,
  svgToPngBlob,
} from './mermaidUtils';
import { MERMAID_TEMPLATES } from './templates';

const { t } = useI18n();
const pluginData = inject<Record<string, unknown>>('pluginData', {});
const initialContent = inject<{ value: string } | string | null>('initialContent', null);

/** 编辑器源码 */
const code = ref('');
/** 渲染后的 SVG */
const svgHtml = ref('');
/** 渲染错误 */
const renderError = ref('');
/** 视图模式 */
const viewMode = ref<'split' | 'edit' | 'preview'>('split');
/** 布局方向 */
const layout = ref<'horizontal' | 'vertical'>('horizontal');
/** 是否显示模板面板 */
const showTemplates = ref(false);
/** 是否显示 AI 面板 */
const showAi = ref(false);
/** AI 输入 */
const aiPrompt = ref('');
/** AI 模式 */
const aiMode = ref<'generate' | 'optimize' | 'fix'>('generate');
/** AI 忙碌 */
const aiBusy = ref(false);
/** AI 流式草稿 */
const aiDraft = ref('');
/** 复制反馈 */
const copied = ref(false);
/** 状态提示 */
const statusMsg = ref('');
/** 剪贴板可导入提示 */
const clipboardHint = ref(false);
/** 深色主题 */
const isDark = ref(document.documentElement.classList.contains('dark'));

let renderTimer: ReturnType<typeof setTimeout> | null = null;
let copyTimer: ReturnType<typeof setTimeout> | null = null;
let statusTimer: ReturnType<typeof setTimeout> | null = null;
let themeObserver: MutationObserver | null = null;
let renderSeq = 0;
let mermaidReady = false;

/** 模板选项 */
const templateOptions = computed(() =>
  MERMAID_TEMPLATES.map(tpl => ({
    id: tpl.id,
    label: t(`mermaidEditor.templates.${tpl.labelKey}`),
    code: tpl.code,
  })),
);

/** 面板 class */
const panelsClass = computed(() => [viewMode.value, layout.value === 'vertical' ? 'is-vertical' : 'is-horizontal']);

/**
 * 读取初始内容（pluginData / 路由带入文本）
 */
function resolveInitialCode(): string {
  const fromRoute
    = typeof initialContent === 'object' && initialContent
      ? String(initialContent.value ?? '')
      : String(initialContent ?? '');
  if (fromRoute && looksLikeMermaid(fromRoute))
    return extractMermaidCode(fromRoute);
  if (typeof pluginData.content === 'string' && pluginData.content.trim())
    return pluginData.content;
  return MERMAID_TEMPLATES[0].code;
}

/**
 * 初始化 / 切换 Mermaid 主题
 */
function ensureMermaid(dark: boolean) {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'loose',
    theme: dark ? 'dark' : 'default',
    fontFamily: 'var(--font-sans, -apple-system, BlinkMacSystemFont, sans-serif)',
  });
  mermaidReady = true;
}

/**
 * 防抖渲染预览
 */
function scheduleRender() {
  if (renderTimer)
    clearTimeout(renderTimer);
  renderTimer = setTimeout(() => {
    void renderPreview();
  }, 280);
}

/**
 * 渲染当前代码为 SVG
 */
async function renderPreview() {
  const src = code.value.trim();
  if (!src) {
    svgHtml.value = '';
    renderError.value = '';
    return;
  }
  if (!mermaidReady)
    ensureMermaid(isDark.value);

  const seq = ++renderSeq;
  try {
    const id = `mermaid-fasty-${Date.now()}-${seq}`;
    const { svg } = await mermaid.render(id, src);
    if (seq !== renderSeq)
      return;
    svgHtml.value = svg;
    renderError.value = '';
  }
  catch (e) {
    if (seq !== renderSeq)
      return;
    svgHtml.value = '';
    renderError.value = e instanceof Error ? e.message : String(e);
  }
}

/**
 * 短暂状态提示
 */
function flashStatus(msg: string) {
  statusMsg.value = msg;
  if (statusTimer)
    clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusMsg.value = '';
  }, 1800);
}

/**
 * 应用模板
 */
function applyTemplate(id: string) {
  const tpl = MERMAID_TEMPLATES.find(item => item.id === id);
  if (!tpl)
    return;
  code.value = tpl.code;
  showTemplates.value = false;
  flashStatus(t('mermaidEditor.templateApplied'));
}

/**
 * 复制源码
 */
async function copyCode() {
  try {
    await fasty.clipboard.write(code.value);
    copied.value = true;
    if (copyTimer)
      clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copied.value = false;
    }, 1200);
  }
  catch (e) {
    logger.error('mermaid', '复制失败', e);
  }
}

/**
 * 读取系统剪贴板文本
 */
async function readClipboardText(): Promise<string> {
  try {
    if (navigator.clipboard?.readText) {
      return await navigator.clipboard.readText();
    }
  }
  catch {
    // 权限拒绝时回退历史
  }
  try {
    const history = await fasty.clipboard.getHistory(5, 'text');
    return history?.[0]?.content ?? '';
  }
  catch {
    return '';
  }
}

/**
 * 从剪贴板导入
 */
async function importFromClipboard(silent = false) {
  try {
    const text = await readClipboardText();
    if (!looksLikeMermaid(text)) {
      if (!silent)
        flashStatus(t('mermaidEditor.clipboardNotMermaid'));
      clipboardHint.value = false;
      return false;
    }
    code.value = extractMermaidCode(text);
    clipboardHint.value = false;
    flashStatus(t('mermaidEditor.imported'));
    return true;
  }
  catch (e) {
    logger.warn('mermaid', '读取剪贴板失败', e);
    if (!silent)
      flashStatus(t('mermaidEditor.clipboardFailed'));
    return false;
  }
}

/**
 * 检测剪贴板是否含 Mermaid（用于提示条）
 */
async function checkClipboardHint() {
  try {
    const text = await readClipboardText();
    clipboardHint.value = looksLikeMermaid(text) && extractMermaidCode(text) !== code.value.trim();
  }
  catch {
    clipboardHint.value = false;
  }
}

/**
 * 导出 SVG
 */
async function exportSvg() {
  if (!svgHtml.value) {
    flashStatus(t('mermaidEditor.needPreview'));
    return;
  }
  try {
    const path = await fasty.showSaveDialog({
      title: t('mermaidEditor.exportSvg'),
      defaultPath: `mermaid-${Date.now()}.svg`,
      filters: [{ name: 'SVG', extensions: ['svg'] }],
    });
    if (!path)
      return;
    await fasty.fs.writeFile(path, svgHtml.value);
    flashStatus(t('mermaidEditor.exported'));
  }
  catch (e) {
    logger.error('mermaid', '导出 SVG 失败', e);
    flashStatus(t('mermaidEditor.exportFailed'));
  }
}

/**
 * 导出 PNG
 */
async function exportPng() {
  if (!svgHtml.value) {
    flashStatus(t('mermaidEditor.needPreview'));
    return;
  }
  try {
    const blob = await svgToPngBlob(svgHtml.value, 2);
    const b64 = await blobToBase64(blob);
    const path = await fasty.showSaveDialog({
      title: t('mermaidEditor.exportPng'),
      defaultPath: `mermaid-${Date.now()}.png`,
      filters: [{ name: 'PNG', extensions: ['png'] }],
    });
    if (!path)
      return;
    await fasty.fs.writeBinary(path, b64);
    flashStatus(t('mermaidEditor.exported'));
  }
  catch (e) {
    logger.error('mermaid', '导出 PNG 失败', e);
    flashStatus(t('mermaidEditor.exportFailed'));
  }
}

/**
 * 打开预览悬浮窗
 */
async function openFloatPreview() {
  if (!svgHtml.value) {
    flashStatus(t('mermaidEditor.needPreview'));
    return;
  }
  try {
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgHtml.value)}`;
    const encoded = encodeURIComponent(dataUrl);
    const w = 640;
    const h = 480;
    const label = `mermaid-preview-${Date.now()}`;
    const win = new WebviewWindow(label, {
      url: `/#/pin?type=image&content=${encoded}&w=${w}&h=${h}`,
      title: t('mermaidEditor.floatTitle'),
      width: w,
      height: h,
      decorations: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      shadow: true,
    });
    win.once('tauri://error', (err) => {
      logger.error('mermaid', '悬浮预览创建失败', err);
      flashStatus(t('mermaidEditor.floatFailed'));
    });
    flashStatus(t('mermaidEditor.floatOpened'));
  }
  catch (e) {
    logger.error('mermaid', '悬浮预览失败', e);
    flashStatus(t('mermaidEditor.floatFailed'));
  }
}

/**
 * 运行 AI：生成 / 优化 / 纠错
 */
async function runAi() {
  if (aiBusy.value)
    return;
  const userText
    = aiMode.value === 'generate'
      ? aiPrompt.value.trim()
      : `${aiPrompt.value.trim() ? `${aiPrompt.value.trim()}\n\n` : ''}${code.value}`.trim();
  if (!userText) {
    flashStatus(t('mermaidEditor.aiNeedInput'));
    return;
  }

  aiBusy.value = true;
  aiDraft.value = '';
  try {
    const system = buildAiSystemPrompt(aiMode.value);
    let full = '';
    await fasty.ai.chatStream(
      {
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userText },
        ],
        temperature: 0.3,
      },
      (chunk) => {
        if (chunk.type === 'delta' && chunk.content) {
          full += chunk.content;
          aiDraft.value = full;
        }
      },
    );

    const cleaned = sanitizeAiMermaidReply(full);
    if (!cleaned || !looksLikeMermaid(cleaned)) {
      flashStatus(t('mermaidEditor.aiInvalid'));
      return;
    }
    code.value = cleaned;
    flashStatus(t('mermaidEditor.aiApplied'));
  }
  catch (e) {
    logger.error('mermaid', 'AI 失败', e);
    flashStatus(t('mermaidEditor.aiFailed'));
  }
  finally {
    aiBusy.value = false;
  }
}

/**
 * 一键纠错：用当前代码 + 错误信息请求 AI
 */
async function quickFix() {
  aiMode.value = 'fix';
  aiPrompt.value = renderError.value
    ? t('mermaidEditor.aiFixWithError', { error: renderError.value })
    : t('mermaidEditor.aiFixDefault');
  showAi.value = true;
  await runAi();
}

watch(code, (v) => {
  pluginData.content = v;
  scheduleRender();
});

watch(isDark, (dark) => {
  ensureMermaid(dark);
  scheduleRender();
});

onMounted(async () => {
  ensureMermaid(isDark.value);
  code.value = resolveInitialCode();
  await nextTick();
  await renderPreview();
  void checkClipboardHint();

  themeObserver = new MutationObserver(() => {
    isDark.value = document.documentElement.classList.contains('dark');
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  });
});

onUnmounted(() => {
  if (renderTimer)
    clearTimeout(renderTimer);
  if (copyTimer)
    clearTimeout(copyTimer);
  if (statusTimer)
    clearTimeout(statusTimer);
  themeObserver?.disconnect();
});
</script>

<template>
  <div class="mermaid-editor">
    <!-- 工具栏 -->
    <div class="toolbar">
      <div class="view-modes">
        <button
          class="mode-btn"
          :class="{ active: viewMode === 'split' }"
          :title="$t('mermaidEditor.split')"
          @click="viewMode = 'split'"
        >
          <Columns2 :size="13" />
        </button>
        <button
          class="mode-btn"
          :class="{ active: viewMode === 'edit' }"
          :title="$t('mermaidEditor.editor')"
          @click="viewMode = 'edit'"
        >
          <Square :size="13" />
        </button>
        <button
          class="mode-btn"
          :class="{ active: viewMode === 'preview' }"
          :title="$t('mermaidEditor.preview')"
          @click="viewMode = 'preview'"
        >
          <Eye :size="13" />
        </button>
        <button
          class="mode-btn"
          :title="$t('mermaidEditor.toggleLayout')"
          @click="layout = layout === 'horizontal' ? 'vertical' : 'horizontal'"
        >
          <PanelLeft :size="13" />
        </button>
      </div>

      <div class="toolbar-group">
        <button
          class="tool-btn"
          :class="{ active: showTemplates }"
          @click="
            showTemplates = !showTemplates;
            showAi = false;
          "
        >
          <LayoutTemplate :size="13" />
          <span>{{ $t('mermaidEditor.templatesTitle') }}</span>
        </button>
        <button
          class="tool-btn"
          :class="{ active: showAi }"
          @click="
            showAi = !showAi;
            showTemplates = false;
          "
        >
          <Sparkles :size="13" />
          <span>AI</span>
        </button>
        <button class="tool-btn" :title="$t('mermaidEditor.importClipboard')" @click="importFromClipboard()">
          <ClipboardPaste :size="13" />
        </button>
        <button class="tool-btn" :title="$t('mermaidEditor.copyCode')" @click="copyCode">
          <Check v-if="copied" :size="13" class="ok" />
          <Copy v-else :size="13" />
        </button>
        <button class="tool-btn" :title="$t('mermaidEditor.exportSvg')" @click="exportSvg">
          <Download :size="13" />
          <span>SVG</span>
        </button>
        <button class="tool-btn" :title="$t('mermaidEditor.exportPng')" @click="exportPng">
          <Download :size="13" />
          <span>PNG</span>
        </button>
        <button class="tool-btn" :title="$t('mermaidEditor.floatPreview')" @click="openFloatPreview">
          <ExternalLink :size="13" />
        </button>
      </div>

      <div class="toolbar-spacer" />
      <span v-if="statusMsg" class="status-msg">{{ statusMsg }}</span>
    </div>

    <!-- 剪贴板提示 -->
    <div v-if="clipboardHint" class="clip-hint">
      <span>{{ $t('mermaidEditor.clipboardHint') }}</span>
      <button class="hint-btn" @click="importFromClipboard()">
        {{ $t('mermaidEditor.importNow') }}
      </button>
      <button class="hint-dismiss" @click="clipboardHint = false">
        ×
      </button>
    </div>

    <!-- 模板面板 -->
    <div v-if="showTemplates" class="side-panel">
      <div class="side-title">
        {{ $t('mermaidEditor.templatesTitle') }}
      </div>
      <div class="template-grid">
        <button v-for="tpl in templateOptions" :key="tpl.id" class="template-item" @click="applyTemplate(tpl.id)">
          {{ tpl.label }}
        </button>
      </div>
    </div>

    <!-- AI 面板 -->
    <div v-if="showAi" class="side-panel ai-panel">
      <div class="side-title">
        <Bot :size="14" /> {{ $t('mermaidEditor.aiTitle') }}
      </div>
      <div class="ai-modes">
        <button class="chip" :class="{ active: aiMode === 'generate' }" @click="aiMode = 'generate'">
          {{ $t('mermaidEditor.aiGenerate') }}
        </button>
        <button class="chip" :class="{ active: aiMode === 'optimize' }" @click="aiMode = 'optimize'">
          {{ $t('mermaidEditor.aiOptimize') }}
        </button>
        <button class="chip" :class="{ active: aiMode === 'fix' }" @click="aiMode = 'fix'">
          {{ $t('mermaidEditor.aiFix') }}
        </button>
      </div>
      <textarea
        v-model="aiPrompt"
        class="ai-input"
        :placeholder="aiMode === 'generate' ? $t('mermaidEditor.aiGeneratePh') : $t('mermaidEditor.aiImprovePh')"
        rows="3"
      />
      <div class="ai-actions">
        <button class="primary-btn" :disabled="aiBusy" @click="runAi">
          <Loader2 v-if="aiBusy" :size="13" class="spin" />
          <Wand2 v-else :size="13" />
          {{ aiBusy ? $t('mermaidEditor.aiRunning') : $t('mermaidEditor.aiRun') }}
        </button>
        <button v-if="renderError" class="tool-btn" :disabled="aiBusy" @click="quickFix">
          {{ $t('mermaidEditor.quickFix') }}
        </button>
      </div>
      <pre v-if="aiDraft" class="ai-draft selectable">{{ aiDraft }}</pre>
    </div>

    <!-- 主面板 -->
    <div class="panels" :class="panelsClass">
      <div v-if="viewMode !== 'preview'" class="edit-panel">
        <CodeEditor
          v-model="code"
          language="mermaid"
          :dark="isDark"
          :placeholder="$t('mermaidEditor.editorPlaceholder')"
          min-height="100%"
        />
      </div>
      <div v-if="viewMode !== 'edit'" class="preview-panel">
        <div v-if="renderError" class="error-box">
          <AlertCircle :size="16" />
          <div class="error-body">
            <div class="error-title">
              {{ $t('mermaidEditor.renderError') }}
            </div>
            <pre class="error-detail selectable">{{ renderError }}</pre>
            <button class="hint-btn" :disabled="aiBusy" @click="quickFix">
              <Sparkles :size="12" /> {{ $t('mermaidEditor.quickFix') }}
            </button>
          </div>
        </div>
        <div v-else-if="svgHtml" class="svg-wrap" v-html="svgHtml" />
        <div v-else class="empty-preview">
          {{ $t('mermaidEditor.emptyPreview') }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mermaid-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--color-bg-primary);
  min-height: 0;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}

.view-modes,
.toolbar-group,
.ai-modes,
.ai-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.mode-btn,
.tool-btn,
.chip,
.hint-btn,
.primary-btn,
.template-item {
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-text-secondary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-size: 11px;
}

.mode-btn,
.tool-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 8px;
}

.mode-btn:hover,
.tool-btn:hover,
.chip:hover,
.template-item:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.mode-btn.active,
.tool-btn.active,
.chip.active {
  background: color-mix(in srgb, var(--color-accent) 16%, transparent);
  color: var(--color-accent);
  border-color: color-mix(in srgb, var(--color-accent) 35%, transparent);
}

.toolbar-spacer {
  flex: 1;
}

.status-msg {
  font-size: 11px;
  color: var(--color-accent);
}

.ok {
  color: var(--color-success);
}

.clip-hint,
.side-panel {
  flex-shrink: 0;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
}

.clip-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  font-size: 12px;
  color: var(--color-text-secondary);
}

.hint-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border: 1px solid var(--color-border-light);
  background: var(--color-bg-primary);
}

.hint-dismiss {
  margin-left: auto;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  font-size: 14px;
}

.side-panel {
  padding: 8px 12px 10px;
  max-height: 180px;
  overflow: auto;
}

.side-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin-bottom: 8px;
}

.template-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 6px;
}

.template-item {
  padding: 8px 10px;
  text-align: left;
  border: 1px solid var(--color-border-light);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
}

.ai-input {
  width: 100%;
  margin-top: 8px;
  padding: 8px 10px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
  resize: vertical;
  font-family: var(--font-sans);
}

.ai-actions {
  margin-top: 8px;
}

.primary-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 12px;
  background: var(--color-accent);
  color: #fff;
  border: none;
}

.primary-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.ai-draft {
  margin-top: 8px;
  max-height: 90px;
  overflow: auto;
  padding: 8px;
  font-size: 11px;
  background: var(--color-bg-primary);
  border-radius: var(--radius-sm);
  color: var(--color-text-secondary);
  white-space: pre-wrap;
}

.panels {
  flex: 1;
  display: flex;
  min-height: 0;
  overflow: hidden;
}

.panels.is-vertical {
  flex-direction: column;
}

.panels.split.is-horizontal .edit-panel,
.panels.split.is-horizontal .preview-panel {
  flex: 1;
  width: 50%;
}

.panels.split.is-vertical .edit-panel,
.panels.split.is-vertical .preview-panel {
  flex: 1;
  height: 50%;
}

.panels.edit .edit-panel,
.panels.preview .preview-panel {
  flex: 1;
  width: 100%;
}

.edit-panel {
  min-width: 0;
  min-height: 0;
  border-right: 1px solid var(--color-border-light);
  display: flex;
  flex-direction: column;
}

.edit-panel :deep(.code-editor) {
  flex: 1;
  height: 100%;
  min-height: 0;
}

.edit-panel :deep(.cm-editor) {
  height: 100%;
}

.edit-panel :deep(.cm-scroller) {
  height: 100%;
}

.panels.is-vertical .edit-panel {
  border-right: none;
  border-bottom: 1px solid var(--color-border-light);
}

.preview-panel {
  min-width: 0;
  min-height: 0;
  overflow: auto;
  background: var(--color-bg-primary);
  position: relative;
}

.svg-wrap {
  padding: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100%;
}

.svg-wrap :deep(svg) {
  max-width: 100%;
  height: auto;
}

.empty-preview,
.error-box {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 10px;
  padding: 24px;
  color: var(--color-text-secondary);
  font-size: 13px;
}

.error-box {
  color: var(--color-error);
}

.error-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 520px;
}

.error-title {
  font-weight: 600;
}

.error-detail {
  margin: 0;
  padding: 8px;
  background: color-mix(in srgb, var(--color-error) 8%, var(--color-bg-secondary));
  border-radius: var(--radius-sm);
  color: var(--color-text-primary);
  font-size: 11px;
  white-space: pre-wrap;
  word-break: break-word;
}

.spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
