// @author ixxxxoooo
// Mermaid 编辑器 — 核心编辑、渲染、剪贴板与 AI 辅助

import type Mermaid from 'mermaid';
import type { ComputedRef, Ref } from 'vue';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import {
  buildAiSystemPrompt,
  extractMermaidCode,
  looksLikeMermaid,
  sanitizeAiMermaidReply,
  sanitizeMermaidSvg,
} from '../mermaidUtils';
import { MERMAID_TEMPLATES } from '../templates';
import { useMermaidExport } from './useMermaidExport';

export interface UseMermaidEditorReturn {
  code: Ref<string>
  svgHtml: Ref<string>
  renderError: Ref<string>
  viewMode: Ref<'split' | 'edit' | 'preview'>
  layout: Ref<'horizontal' | 'vertical'>
  showTemplates: Ref<boolean>
  showAi: Ref<boolean>
  aiPrompt: Ref<string>
  aiMode: Ref<'generate' | 'optimize' | 'fix'>
  aiBusy: Ref<boolean>
  aiDraft: Ref<string>
  copied: Ref<boolean>
  statusMsg: Ref<string>
  clipboardHint: Ref<boolean>
  isDark: Ref<boolean>
  templateOptions: ComputedRef<Array<{ id: string, label: string, code: string }>>
  panelsClass: ComputedRef<string[]>
  applyTemplate: (id: string) => void
  copyCode: () => Promise<void>
  importFromClipboard: (silent?: boolean) => Promise<boolean>
  exportSvg: () => Promise<void>
  exportPng: () => Promise<void>
  runAi: () => Promise<void>
  quickFix: () => Promise<void>
}

export function useMermaidEditor(): UseMermaidEditorReturn {
  const { t } = useI18n();
  const pluginData = inject<Record<string, unknown>>('pluginData', {});
  const initialContent = inject<{ value: string } | string | null>('initialContent', null);

  /** Mermaid 模块懒加载缓存（首次渲染时按需加载） */
  let mermaid: typeof Mermaid | null = null;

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

  /** 短暂状态提示 */
  function flashStatus(msg: string): void {
    statusMsg.value = msg;
    if (statusTimer)
      clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      statusMsg.value = '';
    }, 1800);
  }

  const { exportSvg, exportPng } = useMermaidExport({ svgHtml, t, flashStatus });

  /** 读取初始内容（pluginData / 路由带入文本） */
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

  /** 懒加载并初始化 / 切换 Mermaid 主题 */
  async function ensureMermaid(dark: boolean): Promise<void> {
    if (!mermaid) {
      const mod = await import('mermaid');
      mermaid = mod.default ?? mod;
    }
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: dark ? 'dark' : 'default',
      fontFamily: 'var(--font-sans, -apple-system, BlinkMacSystemFont, sans-serif)',
    });
    mermaidReady = true;
  }

  /** 防抖渲染预览 */
  function scheduleRender(): void {
    if (renderTimer)
      clearTimeout(renderTimer);
    renderTimer = setTimeout(() => {
      void renderPreview();
    }, 280);
  }

  /** 渲染当前代码为 SVG */
  async function renderPreview(): Promise<void> {
    const src = code.value.trim();
    if (!src) {
      svgHtml.value = '';
      renderError.value = '';
      return;
    }
    if (!mermaidReady)
      await ensureMermaid(isDark.value);

    const seq = ++renderSeq;
    try {
      const id = `mermaid-fasty-${Date.now()}-${seq}`;
      const { svg } = await mermaid!.render(id, src);
      if (seq !== renderSeq)
        return;
      svgHtml.value = sanitizeMermaidSvg(svg);
      renderError.value = '';
    }
    catch (e: unknown) {
      if (seq !== renderSeq)
        return;
      logger.warn('mermaid', 'Mermaid 渲染失败', e);
      svgHtml.value = '';
      renderError.value = e instanceof Error ? e.message : String(e);
    }
  }

  /** 应用模板 */
  function applyTemplate(id: string): void {
    const tpl = MERMAID_TEMPLATES.find(item => item.id === id);
    if (!tpl)
      return;
    code.value = tpl.code;
    showTemplates.value = false;
    flashStatus(t('mermaidEditor.templateApplied'));
  }

  /** 复制源码 */
  async function copyCode(): Promise<void> {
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

  /** 读取系统剪贴板文本 */
  async function readClipboardText(): Promise<string> {
    try {
      if (navigator.clipboard?.readText) {
        return await navigator.clipboard.readText();
      }
    }
    catch (e: unknown) {
      logger.debug('mermaid', '读取系统剪贴板失败，回退历史记录', e);
    }
    try {
      const history = await fasty.clipboard.getHistory(5, 'text');
      return history?.[0]?.content ?? '';
    }
    catch (e: unknown) {
      logger.debug('mermaid', '读取剪贴板历史失败', e);
      return '';
    }
  }

  /** 从剪贴板导入 */
  async function importFromClipboard(silent = false): Promise<boolean> {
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

  /** 检测剪贴板是否含 Mermaid（用于提示条） */
  async function checkClipboardHint(): Promise<void> {
    try {
      const text = await readClipboardText();
      clipboardHint.value = looksLikeMermaid(text) && extractMermaidCode(text) !== code.value.trim();
    }
    catch (e: unknown) {
      logger.debug('mermaid', '检测剪贴板 Mermaid 提示失败', e);
      clipboardHint.value = false;
    }
  }

  /** 运行 AI：生成 / 优化 / 纠错 */
  async function runAi(): Promise<void> {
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

  /** 一键纠错：用当前代码 + 错误信息请求 AI */
  async function quickFix(): Promise<void> {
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
    void ensureMermaid(dark).then(() => scheduleRender());
  });

  onMounted(async () => {
    await ensureMermaid(isDark.value);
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

  return {
    code,
    svgHtml,
    renderError,
    viewMode,
    layout,
    showTemplates,
    showAi,
    aiPrompt,
    aiMode,
    aiBusy,
    aiDraft,
    copied,
    statusMsg,
    clipboardHint,
    isDark,
    templateOptions,
    panelsClass,
    applyTemplate,
    copyCode,
    importFromClipboard,
    exportSvg,
    exportPng,
    runAi,
    quickFix,
  };
}
