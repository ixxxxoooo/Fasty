<!-- @author ixxxxoooo -->
<!-- 超级面板全新重构 — 现代化 macOS 毛玻璃风格 + 双态自适应工作流 + 丰富智能识别与微动作 -->
<!-- 包含：上下文感知模式（选中文本/文件/代码/颜色/算式等）与微型快捷工作台模式（空白唤醒） -->
<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch, nextTick } from 'vue';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import { useI18n } from 'vue-i18n';
import { logger } from '@/utils/logger';
import type { ContentMatchResult, ActiveWindowInfo } from '@/types';
import { pasteAndReplaceText, getClipboardHistory, type SmartPreview } from '@/services/tauri';
import { getPluginIconComponent } from '@/utils/pluginIcons';
import { usePluginsStore } from '@/stores/plugins';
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
  Sparkles,
  FolderOpen,
  Terminal,
  QrCode,
  ArrowRightLeft,
  FileCode,
  Phone,
  Scale,
  Key,
  Camera,
  ClipboardList,
  StickyNote,
  Cpu,
  Settings,
  X,
  CornerDownLeft,
  LayoutGrid,
  ChevronRight,
  type LucideIcon,
} from 'lucide-vue-next';

const { t } = useI18n();

// ─── 状态定义 ───

/** 选中的文本或路径内容 */
const selectedText = ref('');
/** 当前活动窗口信息 */
const windowInfo = ref<ActiveWindowInfo | null>(null);
/** 插件匹配结果列表 */
const pluginMatches = ref<ContentMatchResult[]>([]);
/** 智能预览数据 */
const previews = ref<SmartPreview[]>([]);
/** 当前选中的操作项索引 */
const selectedIndex = ref(0);
/** 是否已完成初始化数据加载 */
const hasData = ref(true);
/** 浮层提示信息 */
const toastMessage = ref('');
/** 是否展开二维码浮层 */
const showQrCodeCard = ref(false);

/** 当前激活标签：'context' 选区感知 | 'dock' 快捷工具 */
const activeTab = ref<'context' | 'dock'>('context');

/** 内联微动作执行状态与结果 */
interface InlineActionResult {
  type: 'translate' | 'summarize' | 'polish' | 'explain' | 'ocr' | 'transform';
  title: string;
  content: string;
  isLoading: boolean;
  error?: string;
  showAiConfigBtn?: boolean;
}

const inlineAction = ref<InlineActionResult | null>(null);

const pluginsStore = usePluginsStore();

/** 常用工具配置 ID 列表 */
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

/** 内置核心工具元数据字典（用于优雅呈现专属多语言名称） */
const KNOWN_TOOLS_META: Record<string, { nameKey?: string; fallbackName: string; fallbackIcon?: string }> = {
  screenshot: { nameKey: 'superPanel.tools.screenshot', fallbackName: '屏幕截图', fallbackIcon: 'camera' },
  'clipboard-history': { nameKey: 'superPanel.tools.clipboard', fallbackName: '剪贴板', fallbackIcon: 'clipboard-list' },
  translator: { nameKey: 'superPanel.tools.translator', fallbackName: '翻译助手', fallbackIcon: 'languages' },
  'ai-chat': { nameKey: 'superPanel.tools.aiChat', fallbackName: 'AI 助手', fallbackIcon: 'bot' },
  memo: { nameKey: 'superPanel.tools.memo', fallbackName: '便签备忘', fallbackIcon: 'sticky-note' },
  'calc-pad': { nameKey: 'superPanel.tools.calculator', fallbackName: '计算器', fallbackIcon: 'calculator' },
  'system-info': { nameKey: 'superPanel.tools.systemInfo', fallbackName: '系统监控', fallbackIcon: 'monitor' },
  'json-formatter': { fallbackName: 'JSON', fallbackIcon: 'braces' },
};

/** 解析与插件列表页 100% 保持一致的插件图标组件 */
function resolvePluginIcon(pluginId?: string, fallbackIcon?: string) {
  if (pluginId) {
    const plugin = pluginsStore.plugins.find((p) => p.id === pluginId);
    if (plugin?.icon) return getPluginIconComponent(plugin.icon);
    if (plugin?.features?.[0]?.icon) return getPluginIconComponent(plugin.features[0].icon);
  }
  return getPluginIconComponent(fallbackIcon || 'puzzle');
}

/** 动态计算当前应渲染的常用工具 */
const renderedQuickTools = computed(() => {
  return configuredToolIds.value.map((id) => {
    const meta = KNOWN_TOOLS_META[id];
    const plugin = pluginsStore.plugins.find((p) => p.id === id);
    const name = meta?.nameKey ? t(meta.nameKey) : (meta?.fallbackName || plugin?.name || id);
    return {
      id,
      name,
      iconComponent: resolvePluginIcon(id, meta?.fallbackIcon),
      action: () => launchQuickTool(id, selectedText.value ? { text: selectedText.value } : undefined),
    };
  });
});

/** 空白桌面态：最近使用条目 */
interface RecentUsageItem {
  id: string;
  title: string;
  subtitle?: string;
  icon?: string;
  item_type?: string;
  plugin_id?: string;
}
const recentPlugins = ref<RecentUsageItem[]>([]);
/** 空白桌面态：最新剪贴板摘要 */
const latestClipboard = ref('');
/** 外观与模块展示配置 */
const panelOpacity = ref(85);
const panelBlur = ref(28);
const showRecents = ref(true);
const showClipboard = ref(true);

/** 事件清理句柄列表 */
const unlisteners: (() => void)[] = [];

// ─── 计算属性与模式判断 ───

/** 是否处于上下文感知模式（有选中内容或检测结果） */
const hasContext = computed(() => {
  return (
    selectedText.value.trim().length > 0 ||
    previews.value.some((p) => p.type !== 'PlainText') ||
    pluginMatches.value.length > 0
  );
});

/** 智能推断源语言是否为英文 */
const detectedIsEnglish = computed(() => {
  if (primaryPreview.value?.type === 'Translation' && primaryPreview.value.detected_lang) {
    return primaryPreview.value.detected_lang === 'en';
  }
  const text = selectedText.value.slice(0, 120);
  const hasChinese = /[\u4e00-\u9fff]/.test(text);
  return !hasChinese;
});

/** 目标翻译语言标签（中英互译） */
const targetLangLabel = computed(() => {
  return detectedIsEnglish.value ? t('superPanel.preview.langZh') : t('superPanel.preview.langEn');
});

/** 截取显示上下文文本（保持精致单行） */
const displaySnippet = computed(() => {
  const text = selectedText.value.trim();
  if (!text) return '';
  return text.length > 50 ? text.slice(0, 50) + '...' : text;
});

/** 首要智能预览项目（优先展示最有信息价值的卡片） */
const primaryPreview = computed<SmartPreview | null>(() => {
  const meaningful = previews.value.filter((p) => p.type !== 'PlainText');
  return meaningful.length > 0 ? meaningful[0] : null;
});

// ─── 操作项模型 ───

interface ActionItem {
  id: string;
  label: string;
  icon: LucideIcon;
  pluginName?: string;
  typeBadge?: string;
  shortcutKey?: string;
  action: () => void | Promise<void>;
}

/** 构建上下文模式下的完整可选动作列表 */
const actionList = computed<ActionItem[]>(() => {
  if (!hasContext.value) return [];
  const actions: ActionItem[] = [];

  // 1. 基于智能检测生成的专属动作
  for (const p of previews.value) {
    switch (p.type) {
      case 'Url':
        if (p.url) {
          actions.push({
            id: 'open-url',
            label: t('superPanel.action.openUrl'),
            icon: ExternalLink,
            typeBadge: p.domain || 'URL',
            action: () => openUrl(p.url!),
          });
        }
        break;

      case 'FilePath':
        if (p.path) {
          const filePath = p.path;
          const isDir = !!p.is_dir;
          actions.push({
            id: 'reveal-file',
            label: t('superPanel.action.revealInFinder'),
            icon: FolderOpen,
            typeBadge: p.ext ? `.${p.ext}` : 'Path',
            action: () => invoke('shell_show_in_folder', { path: filePath }),
          });
          actions.push({
            id: 'terminal-file',
            label: t('superPanel.action.openInTerminal'),
            icon: Terminal,
            typeBadge: 'Terminal',
            action: () => invoke('shell_open_in_terminal', { path: isDir ? filePath : filePath.substring(0, filePath.lastIndexOf('/')) }),
          });
          actions.push({
            id: 'copy-file-path',
            label: t('superPanel.action.copyPath'),
            icon: Copy,
            typeBadge: 'Path',
            action: () => copyToClipboard(filePath),
          });
        }
        break;

      case 'FinderSelection':
        if (p.paths && p.paths.length > 0) {
          actions.push({
            id: 'terminal-finder',
            label: t('superPanel.action.openInTerminal'),
            icon: Terminal,
            typeBadge: 'Terminal',
            action: () => {
              const first = p.paths![0];
              invoke('shell_open_in_terminal', { path: first.endsWith('/') ? first : first.substring(0, first.lastIndexOf('/')) });
            },
          });
          actions.push({
            id: 'copy-finder-paths',
            label: t('superPanel.action.copyPath'),
            icon: Copy,
            typeBadge: `${p.count} ${t('superPanel.preview.lines')}`,
            action: () => copyToClipboard(p.paths!.join('\n')),
          });
        }
        break;

      case 'Base64':
        if (p.decoded) {
          actions.push({
            id: 'decode-base64',
            label: t('superPanel.action.decodeBase64'),
            icon: FileCode,
            typeBadge: 'Base64',
            action: () => {
              inlineAction.value = {
                type: 'transform',
                title: t('superPanel.preview.base64'),
                content: p.decoded!,
                isLoading: false,
              };
            },
          });
        }
        break;

      case 'UrlEncoded':
        if (p.decoded) {
          actions.push({
            id: 'decode-url',
            label: t('superPanel.action.decodeUrl'),
            icon: Globe,
            typeBadge: 'URL Decode',
            action: () => {
              inlineAction.value = {
                type: 'transform',
                title: t('superPanel.preview.urlEncoded'),
                content: p.decoded!,
                isLoading: false,
              };
            },
          });
        }
        break;

      case 'MathExpr':
        if (p.result !== undefined) {
          actions.push({
            id: 'copy-math',
            label: t('superPanel.action.copyResult', { result: p.result }),
            icon: Calculator,
            typeBadge: `${p.expr} =`,
            action: () => copyToClipboard(String(p.result)),
          });
        }
        break;

      case 'Color':
        if (p.hex) {
          actions.push({
            id: 'copy-hex',
            label: t('superPanel.action.copyColor', { color: p.hex }),
            icon: Palette,
            typeBadge: p.rgb || 'HEX',
            action: () => copyToClipboard(p.hex!),
          });
        }
        break;

      case 'Timestamp':
        if (p.formatted) {
          actions.push({
            id: 'copy-timestamp',
            label: t('superPanel.action.copyFormatted'),
            icon: Clock,
            typeBadge: p.relative || 'Time',
            action: () => copyToClipboard(p.formatted!),
          });
        }
        break;

      case 'Email':
        if (p.email) {
          actions.push({
            id: 'send-email',
            label: t('superPanel.action.sendEmail'),
            icon: Mail,
            typeBadge: p.domain || 'Email',
            action: () => openUrl(`mailto:${p.email}`),
          });
        }
        break;

      case 'PhoneNumber':
        if (p.formatted) {
          actions.push({
            id: 'copy-phone',
            label: `${t('common.copy', '复制')} ${p.formatted}`,
            icon: Phone,
            typeBadge: 'Phone',
            action: () => copyToClipboard(p.original || p.formatted!),
          });
        }
        break;

      case 'UnitConversion':
        if (p.conversions && p.conversions.length > 0) {
          actions.push({
            id: 'copy-unit-conv',
            label: `${t('common.copy', '复制')} ${p.conversions[0]}`,
            icon: Scale,
            typeBadge: p.from_unit || 'Unit',
            action: () => copyToClipboard(p.conversions![0]),
          });
        }
        break;

      case 'Translation':
        // spotlight 卡片（Translation）内已有「翻译为中文」按钮，操作列表无需重复添加
        break;
    }
  }

  // 2. 匹配到的插件功能（当已命中翻译感知时，自动过滤翻译助手的通用兜底匹配，杜绝重复项）
  for (const m of pluginMatches.value) {
    if (primaryPreview.value?.type === 'Translation' && m.plugin_id === 'translator') {
      continue;
    }
    actions.push({
      id: `plugin-${m.plugin_id}:${m.feature_code}`,
      label: m.label,
      icon: resolvePluginIcon(m.plugin_id, m.feature_code) as any,
      pluginName: m.plugin_name,
      typeBadge: m.match_type,
      action: () => selectPluginMatch(m),
    });
  }

  // 3. 通用基础操作
  if (selectedText.value.trim()) {
    actions.push({
      id: 'copy-text',
      label: t('superPanel.action.copyText'),
      icon: Copy,
      typeBadge: t('superPanel.action.builtIn'),
      action: () => copyToClipboard(selectedText.value),
    });

    actions.push({
      id: 'search-text',
      label: t('superPanel.action.searchText'),
      icon: Search,
      typeBadge: 'Google',
      action: () => openUrl(`https://www.google.com/search?q=${encodeURIComponent(selectedText.value)}`),
    });
  }

  return actions;
});

// ─── 动作执行方法 ───

/** 执行内联 AI 任务（翻译、总结、润色、解释） */
async function runAiAction(type: 'translate' | 'summarize' | 'polish' | 'explain') {
  const text = selectedText.value.trim();
  if (!text || inlineAction.value?.isLoading) return;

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

  // 检查是否配置了 AI
  let hasAiConfig = false;
  try {
    const aiConfig = await invoke<{
      enabled?: boolean;
      provider?: string;
      has_api_key?: boolean;
      api_key_masked?: string;
    }>('ai_get_config');
    const isOllama = aiConfig?.provider === 'ollama';
    const hasKey = !!aiConfig?.has_api_key;
    hasAiConfig = !!(aiConfig && aiConfig.enabled !== false && (hasKey || isOllama));
  } catch {
    hasAiConfig = false;
  }

  // 翻译场景：若未配置 AI，直接调用快速翻译服务，避免用户无谓等待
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
    } catch (err) {
      logger.error('super-panel', `快速翻译失败: ${err}`);
      inlineAction.value.content = t('superPanel.action.translateFailed');
      inlineAction.value.isLoading = false;
      inlineAction.value.error = String(err);
      return;
    } finally {
      adjustWindowHeight();
    }
  }

  // 非翻译场景：未配置 AI 则友好提示配置并引导前往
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

  // 根据类型定制 Prompt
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
    const res = await invoke<{ role: string; content: string | null }>('ai_chat', {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: text },
      ],
    });
    if (res?.content) {
      inlineAction.value.content = res.content.trim();
      inlineAction.value.isLoading = false;
    } else {
      throw new Error('AI 返回空内容');
    }
  } catch (err) {
    logger.warn('super-panel', `AI ${type} 失败: ${err}`);
    if (type === 'translate') {
      // 翻译回退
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
      } catch (e2) {
        logger.error('super-panel', `翻译回退失败: ${e2}`);
      }
    }
    inlineAction.value.content = type === 'translate' ? t('superPanel.action.translateFailed') : `${titleMap[type]}失败: ${err}`;
    inlineAction.value.isLoading = false;
    inlineAction.value.error = String(err);
    if (String(err).includes('未配置') || String(err).includes('API Key') || String(err).includes('not configured')) {
      inlineAction.value.showAiConfigBtn = true;
    }
  } finally {
    adjustWindowHeight();
  }
}

/** 打开设置中心直达 AI 配置页 */
async function navigateToAiSettings() {
  await getCurrentWindow().hide();
  const { emitTo } = await import('@tauri-apps/api/event');
  await emitTo('launcher', 'super-panel-navigate', {
    pluginId: 'settings',
    query: { tab: 'ai', from: 'super-panel' },
  });
  try {
    await invoke('show_main_window');
  } catch {}
}

/** 执行文本变形（大小写转换、清除多余换行排版） */
function runTextTransform(kind: 'upper' | 'lower' | 'camel' | 'snake' | 'cleanLines') {
  const text = selectedText.value;
  if (!text) return;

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
        .replace(/^(.)/, (c) => c.toLowerCase());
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

/** 替换原选中文本 (Option+Enter) */
async function handleReplaceOriginal(textToPaste: string) {
  try {
    await getCurrentWindow().hide();
    await pasteAndReplaceText(textToPaste);
    showToast(t('superPanel.action.replaced'));
  } catch (err) {
    logger.error('super-panel', `替换原文失败: ${err}`);
  }
}

/** 点击/双击剪贴板卡片，直接填充到鼠标所在位置 */
async function handleFillLatestClipboard() {
  if (!latestClipboard.value) return;
  await handleReplaceOriginal(latestClipboard.value);
}

/** 复制并关闭面板 */
async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(t('superPanel.action.copied'));
    setTimeout(() => void closePanel(), 400);
  } catch {
    logger.warn('super-panel', '写入剪贴板失败');
  }
}

/** 展示轻量 Toast 提示 */
function showToast(msg: string) {
  toastMessage.value = msg;
  setTimeout(() => {
    toastMessage.value = '';
  }, 1200);
}

/** 打开外部 URL */
async function openUrl(url: string) {
  try {
    await invoke('plugin:opener|open_url', { url });
  } catch {
    window.open(url, '_blank');
  }
  await getCurrentWindow().hide();
}

/** 导航到对应插件 */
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
  } catch {}
}

/** 快捷打开任意内置工具插件 */
async function launchQuickTool(pluginId: string, extraQuery?: Record<string, string>) {
  await getCurrentWindow().hide();
  const { emitTo } = await import('@tauri-apps/api/event');
  const query: Record<string, string> = { from: 'super-panel', ...extraQuery };
  // 统一带上 initialContent，兼容只读 initialContent 的 Vue 插件
  if (query.text && !query.initialContent) {
    query.initialContent = query.text;
  }
  if (query.initialContent && !query.text) {
    query.text = query.initialContent;
  }
  await emitTo('launcher', 'super-panel-navigate', { pluginId, query });
  try {
    await invoke('show_main_window');
  } catch {}
}

/** 打开系统设置（直达超级面板设置页） */
async function openSettings() {
  await getCurrentWindow().hide();
  const { emitTo } = await import('@tauri-apps/api/event');
  await emitTo('launcher', 'super-panel-navigate', {
    pluginId: 'settings',
    query: { tab: 'super-panel', from: 'super-panel' },
  });
  try {
    await invoke('show_main_window');
  } catch {}
}

/** 响应最近使用条目点击 */
async function handleRecentClick(item: RecentUsageItem) {
  if (item.item_type === 'app') {
    try {
      await invoke('open_app', { path: item.subtitle || item.id });
      await closePanel();
    } catch (e) {
      console.error('打开应用失败:', e);
    }
    return;
  }
  const pid = item.plugin_id || item.id.replace(/^plugin:/, '');
  // 最近使用进入插件时同样携带划词文本（与快捷工具宫格一致），避免选中文字丢失
  await launchQuickTool(pid, selectedText.value ? { text: selectedText.value } : undefined);
}

/** 关闭超级面板窗口 */
async function closePanel() {
  toastMessage.value = '';
  inlineAction.value = null;
  showQrCodeCard.value = false;
  await getCurrentWindow().hide();
}

// ─── 键盘导航与交互 ───

function handleKeydown(e: KeyboardEvent) {
  if (!hasData.value) return;

  // Option+Enter: 快捷回填替换原文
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
        } else if (activeTab.value === 'dock') {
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

/** 缓存当前窗口已生效的逻辑高度，避免重复触发底层 setSize */
let lastAppliedHeight = 0;
let adjustRafId: number | null = null;
let resizeObserver: ResizeObserver | null = null;

/** 动态调整独立浮动窗口高度 */
async function adjustWindowHeight() {
  await nextTick();
  if (adjustRafId !== null) {
    cancelAnimationFrame(adjustRafId);
  }
  adjustRafId = requestAnimationFrame(async () => {
    adjustRafId = null;
    const root = document.querySelector('.super-panel-root') as HTMLElement | null;
    if (root) {
      // scrollHeight 包含子元素撑开的完整高度，rectH 为当前外层容器高度
      const scrollH = root.scrollHeight;
      const rectH = root.getBoundingClientRect().height;
      const naturalHeight = Math.max(scrollH, rectH);
      const targetHeight = Math.min(Math.max(Math.ceil(naturalHeight), 120), 620);
      // 当高度变动大于等于 2px 时调用 OS 级 setSize，防抖且避免重复触发
      if (Math.abs(targetHeight - lastAppliedHeight) >= 2) {
        lastAppliedHeight = targetHeight;
        try {
          await getCurrentWindow().setSize(new LogicalSize(390, targetHeight));
        } catch {
          // 忽略平台特定微缩放异常
        }
      }
    }
  });
}

function initResizeObserver() {
  if (typeof ResizeObserver === 'undefined') return;
  const root = document.querySelector('.super-panel-root');
  if (!root) return;

  if (resizeObserver) {
    resizeObserver.disconnect();
  }

  resizeObserver = new ResizeObserver(() => {
    void adjustWindowHeight();
  });
  resizeObserver.observe(root);
}

/** 加载超级面板外观与模块展示配置 */
async function loadPanelAppearanceSettings() {
  try {
    const opacityStr = await invoke<string | null>('get_setting', { key: 'super_panel_opacity' });
    if (opacityStr) {
      const val = parseInt(opacityStr, 10);
      if (Number.isFinite(val) && val >= 30 && val <= 100) panelOpacity.value = val;
    }
  } catch {}
  try {
    const blurStr = await invoke<string | null>('get_setting', { key: 'super_panel_blur' });
    if (blurStr) {
      const val = parseInt(blurStr, 10);
      if (Number.isFinite(val) && val >= 0 && val <= 60) panelBlur.value = val;
    }
  } catch {}
  try {
    const recentsStr = await invoke<string | null>('get_setting', { key: 'super_panel_show_recents' });
    if (recentsStr !== null && recentsStr !== undefined) showRecents.value = recentsStr !== 'false';
  } catch {}
  try {
    const clipStr = await invoke<string | null>('get_setting', { key: 'super_panel_show_clipboard' });
    if (clipStr !== null && clipStr !== undefined) showClipboard.value = clipStr !== 'false';
  } catch {}
  try {
    const toolsStr = await invoke<string | null>('get_setting', { key: 'super_panel_quick_tools' });
    if (toolsStr) {
      const parsed = JSON.parse(toolsStr);
      if (Array.isArray(parsed) && parsed.length > 0) {
        configuredToolIds.value = parsed;
      }
    }
  } catch {}
}

/** 加载空白工作台态的数据（最近使用 + 剪贴板最新） */
async function loadDesktopHubData() {
  await loadPanelAppearanceSettings();
  try {
    const recents = await invoke<any[]>('get_recent_usage');
    if (recents && Array.isArray(recents)) {
      recentPlugins.value = recents.slice(0, 4).map((item) => ({
        id: item.id,
        title: item.title || item.name || item.id,
        subtitle: item.subtitle,
        icon: item.icon,
        item_type: item.item_type,
        plugin_id: item.plugin_id,
      }));
    } else {
      recentPlugins.value = [];
    }
  } catch {
    recentPlugins.value = [];
  }
  try {
    const history = await getClipboardHistory(1);
    if (history && history.length > 0 && history[0].content?.trim()) {
      latestClipboard.value = history[0].content.trim().slice(0, 80);
    } else {
      latestClipboard.value = '';
    }
  } catch {
    latestClipboard.value = '';
  }
  void adjustWindowHeight();
}

// ─── 生命周期 ───

onMounted(async () => {
  void pluginsStore.loadPlugins();
  const unShowV2 = await listen<{
    selectedText: string;
    windowInfo: ActiveWindowInfo | null;
    matches: ContentMatchResult[];
    previews: SmartPreview[];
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
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (adjustRafId !== null) {
    cancelAnimationFrame(adjustRafId);
    adjustRafId = null;
  }
  unlisteners.forEach((fn) => fn());
  window.removeEventListener('keydown', handleKeydown);
});

watch(
  [
    actionList,
    inlineAction,
    showQrCodeCard,
    activeTab,
    recentPlugins,
    latestClipboard,
    showRecents,
    showClipboard,
    configuredToolIds,
  ],
  () => {
    void adjustWindowHeight();
  },
  { deep: true },
);
</script>

<template>
  <div
    class="super-panel-root"
    v-if="hasData"
    :style="{
      '--sp-opacity': (panelOpacity / 100).toFixed(2),
      '--sp-blur': `${panelBlur}px`,
    }"
  >
    <!-- 顶部轻量浮动 Toast 提示 -->
    <Transition name="toast">
      <div v-if="toastMessage" class="sp-toast">
        <Check :size="12" />
        <span>{{ toastMessage }}</span>
      </div>
    </Transition>

    <!-- ── 头部栏（统一呈现，有上下文与无上下文自适应） ── -->
    <!-- 场景 1：有选区/上下文 -->
    <div class="sp-header" v-if="hasContext">
      <div class="sp-source-badge">
        <Globe v-if="windowInfo?.app_name.includes('Safari') || windowInfo?.app_name.includes('Chrome')" :size="12" />
        <FolderOpen v-else-if="windowInfo?.app_name === 'Finder'" :size="12" />
        <Bot v-else :size="12" />
        <span class="sp-source-name">{{ windowInfo?.app_name || t('superPanel.selectedText') }}</span>
      </div>

      <!-- 标签页分段切换器（有选区时可自由在选区感知与快捷工具之间切换） -->
      <div class="sp-tab-segment">
        <button
          :class="['sp-tab-btn', { active: activeTab === 'context' }]"
          @click="activeTab = 'context'"
        >
          <Sparkles :size="12" />
          <span>{{ t('superPanel.tabContext') }}</span>
        </button>
        <button
          :class="['sp-tab-btn', { active: activeTab === 'dock' }]"
          @click="activeTab = 'dock'"
        >
          <LayoutGrid :size="12" />
          <span>{{ t('superPanel.tabDock') }}</span>
        </button>
      </div>

      <div class="sp-header-spacer" />

      <!-- 设置按钮 -->
      <button class="sp-icon-btn" @click="openSettings" :title="t('superPanel.tools.settings')">
        <Settings :size="13" />
      </button>

      <!-- 关闭按钮 -->
      <button class="sp-close-btn" @click="closePanel" :title="t('common.close')">
        <X :size="13" />
      </button>
    </div>

    <!-- 场景 2：空白唤醒（无选区） -->
    <div class="sp-dock-header" v-else>
      <div class="sp-dock-title">
        <Sparkles :size="14" class="sp-accent-color" />
        <span>{{ t('superPanel.quickDockTitle') }}</span>
        <span class="sp-dock-badge">{{ t('superPanel.tabDock') }}</span>
      </div>
      <div class="sp-header-controls">
        <button class="sp-icon-btn" @click="openSettings" :title="t('superPanel.tools.settings')">
          <Settings :size="14" />
        </button>
        <button class="sp-close-btn" @click="closePanel" :title="t('common.close')">
          <X :size="13" />
        </button>
      </div>
    </div>

    <!-- ── 内容区域 A：选区感知视图 (activeTab === 'context') ── -->
    <template v-if="hasContext && activeTab === 'context'">
      <!-- 选中文本单行摘要提示：仅当无智能高光卡片时才显示，避免与 spotlight 卡片重复 -->
      <div class="sp-context-bar" v-if="selectedText && !primaryPreview">
        <FileText :size="11" class="sp-snippet-icon" />
        <span class="sp-context-snippet" :title="selectedText">{{ displaySnippet }}</span>
      </div>

      <!-- 智能感知高光卡片 -->
      <div class="sp-spotlight-card" v-if="primaryPreview">
        <!-- 语言识别与翻译 -->
        <div v-if="primaryPreview.type === 'Translation'" class="sp-card-translation">
          <div class="sp-card-icon translation"><Languages :size="18" /></div>
          <div class="sp-card-info">
            <div class="sp-card-title-row">
              <span class="sp-card-title">
                {{ primaryPreview.detected_lang === 'en' ? t('superPanel.preview.detectedEn') : t('superPanel.preview.detectedZh') }}
              </span>
              <span class="sp-lang-tag">{{ (primaryPreview.detected_lang || 'auto').toUpperCase() }}</span>
            </div>
            <span class="sp-card-sub text-truncate">{{ primaryPreview.source || selectedText }}</span>
          </div>
          <div class="sp-card-actions">
            <button class="sp-pill-btn primary" @click="runAiAction('translate')">
              <Languages :size="12" />
              <span>{{ t('superPanel.action.translate', { target: targetLangLabel }) }}</span>
            </button>
            <button
              class="sp-pill-btn"
              @click="launchQuickTool('translator', { text: selectedText })"
              :title="t('superPanel.action.openInTranslator')"
            >
              <ExternalLink :size="12" />
            </button>
          </div>
        </div>

        <!-- 颜色识别 -->
        <div v-else-if="primaryPreview.type === 'Color'" class="sp-card-color">
          <div class="sp-color-preview" :style="{ background: primaryPreview.hex }" />
          <div class="sp-card-info">
            <span class="sp-card-title">{{ primaryPreview.hex }}</span>
            <span class="sp-card-sub">{{ primaryPreview.rgb }}</span>
          </div>
          <button class="sp-pill-btn" @click="copyToClipboard(primaryPreview.hex!)">
            <Copy :size="12" /> {{ t('common.copy') }}
          </button>
        </div>

        <!-- 数学计算 -->
        <div v-else-if="primaryPreview.type === 'MathExpr'" class="sp-card-math">
          <div class="sp-card-icon"><Calculator :size="18" /></div>
          <div class="sp-card-info">
            <span class="sp-math-expr">{{ primaryPreview.expr }} =</span>
            <span class="sp-math-result">{{ primaryPreview.result }}</span>
          </div>
          <button class="sp-pill-btn primary" @click="copyToClipboard(primaryPreview.result!)">
            <Copy :size="12" /> {{ t('common.copy') }}
          </button>
        </div>

        <!-- 本地文件路径 -->
        <div v-else-if="primaryPreview.type === 'FilePath'" class="sp-card-file">
          <div class="sp-card-icon"><FolderOpen :size="18" /></div>
          <div class="sp-card-info">
            <span class="sp-card-title">{{ primaryPreview.file_name }}</span>
            <span class="sp-card-sub">{{ primaryPreview.path }}</span>
          </div>
          <span :class="['sp-status-tag', primaryPreview.exists ? 'success' : 'warn']">
            {{ primaryPreview.exists ? t('superPanel.preview.exists') : t('superPanel.preview.notExists') }}
          </span>
        </div>

        <!-- Finder 选中项 -->
        <div v-else-if="primaryPreview.type === 'FinderSelection'" class="sp-card-finder">
          <div class="sp-card-icon"><FolderOpen :size="18" /></div>
          <div class="sp-card-info">
            <span class="sp-card-title">{{ primaryPreview.summary }}</span>
            <span class="sp-card-sub">{{ primaryPreview.paths?.[0] }}</span>
          </div>
        </div>

        <!-- Base64 解码明文 -->
        <div v-else-if="primaryPreview.type === 'Base64'" class="sp-card-code">
          <div class="sp-card-icon"><FileCode :size="18" /></div>
          <div class="sp-card-info">
            <span class="sp-card-title">Base64 {{ t('common.preview', '预览') }}</span>
            <span class="sp-card-sub text-truncate">{{ primaryPreview.decoded }}</span>
          </div>
          <button class="sp-pill-btn" @click="copyToClipboard(primaryPreview.decoded!)">
            <Copy :size="12" />
          </button>
        </div>

        <!-- JWT Token -->
        <div v-else-if="primaryPreview.type === 'Jwt'" class="sp-card-jwt">
          <div class="sp-card-icon"><Key :size="18" /></div>
          <div class="sp-card-info">
            <span class="sp-card-title">JWT Payload</span>
            <span class="sp-card-sub text-truncate">{{ primaryPreview.payload }}</span>
          </div>
          <span v-if="primaryPreview.expired !== undefined" :class="['sp-status-tag', primaryPreview.expired ? 'warn' : 'success']">
            {{ primaryPreview.expired ? t('superPanel.preview.expired') : t('superPanel.preview.valid') }}
          </span>
        </div>

        <!-- 默认 URL / 邮箱 / 时间戳 (仅当存在有效展示内容时显示) -->
        <div v-else-if="primaryPreview.url || primaryPreview.formatted || primaryPreview.email || primaryPreview.ip" class="sp-card-generic">
          <div class="sp-card-icon"><Globe :size="16" /></div>
          <div class="sp-card-info">
            <span class="sp-card-title">{{ primaryPreview.url || primaryPreview.formatted || primaryPreview.email || primaryPreview.ip }}</span>
            <span class="sp-card-sub">{{ primaryPreview.domain || primaryPreview.relative || primaryPreview.version }}</span>
          </div>
        </div>
      </div>

      <!-- 快捷微动作胶囊栏 (Pill Chips) -->
      <div class="sp-micro-actions" v-if="selectedText.trim().length > 0">
        <!-- 快捷翻译 (仅当首要卡片非翻译时显示，防止与上方卡片重复) -->
        <button v-if="primaryPreview?.type !== 'Translation'" class="sp-micro-chip ai" @click="runAiAction('translate')">
          <Languages :size="12" />
          <span>{{ t('superPanel.action.translate', { target: targetLangLabel }) }}</span>
        </button>

        <!-- AI 快捷总结 -->
        <button class="sp-micro-chip ai" @click="runAiAction('summarize')">
          <Sparkles :size="12" />
          <span>{{ t('superPanel.action.aiSummarize') }}</span>
        </button>

        <!-- AI 文本润色 -->
        <button class="sp-micro-chip ai" @click="runAiAction('polish')">
          <Bot :size="12" />
          <span>{{ t('superPanel.action.aiPolish') }}</span>
        </button>

        <!-- 二维码投屏切换 -->
        <button :class="['sp-micro-chip', { active: showQrCodeCard }]" @click="showQrCodeCard = !showQrCodeCard">
          <QrCode :size="12" />
          <span>{{ t('superPanel.action.showQrCode') }}</span>
        </button>

        <!-- 大小写 / 格式转换微操作 -->
        <button class="sp-micro-chip" @click="runTextTransform('upper')">
          <span>AA</span>
        </button>
        <button class="sp-micro-chip" @click="runTextTransform('lower')">
          <span>aa</span>
        </button>
        <button class="sp-micro-chip" @click="runTextTransform('camel')">
          <span>aB</span>
        </button>
        <button class="sp-micro-chip" @click="runTextTransform('cleanLines')" :title="t('superPanel.action.removeNewlines')">
          <ArrowRightLeft :size="12" />
        </button>
      </div>

      <!-- 二维码展示卡片 -->
      <div class="sp-qr-wrapper" v-if="showQrCodeCard && selectedText">
        <img
          :src="`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(selectedText)}`"
          alt="QR"
          class="sp-qr-img"
        />
      </div>

      <!-- 内联微动作执行与结果区 -->
      <div class="sp-inline-card" v-if="inlineAction">
        <div class="sp-inline-header">
          <div class="sp-inline-title-wrap">
            <Bot :size="13" class="sp-accent-color" />
            <span class="sp-inline-title">{{ inlineAction.title }}</span>
          </div>
          <div class="sp-inline-ops" v-if="!inlineAction.isLoading">
            <button
              v-if="inlineAction.showAiConfigBtn"
              class="sp-mini-btn highlight"
              @click="navigateToAiSettings"
              :title="t('superPanel.action.goToAiConfig')"
            >
              <Settings :size="12" />
              <span>{{ t('superPanel.action.goToAiConfig') }}</span>
            </button>
            <button
              v-if="inlineAction.type === 'translate'"
              class="sp-mini-btn"
              @click="launchQuickTool('translator', { text: selectedText })"
              :title="t('superPanel.action.openInTranslator')"
            >
              <ExternalLink :size="12" />
              <span>{{ t('superPanel.tools.translator') }}</span>
            </button>
            <button v-if="!inlineAction.showAiConfigBtn" class="sp-mini-btn" @click="copyToClipboard(inlineAction.content)" :title="t('common.copy')">
              <Copy :size="12" />
              <span>{{ t('common.copy') }}</span>
            </button>
            <button v-if="!inlineAction.showAiConfigBtn" class="sp-mini-btn highlight" @click="handleReplaceOriginal(inlineAction.content)" :title="t('superPanel.replaceHint')">
              <CornerDownLeft :size="12" />
              <span>{{ t('superPanel.action.replaceOriginal') }}</span>
            </button>
          </div>
        </div>

        <div v-if="inlineAction.isLoading" class="sp-inline-loading">
          <Loader2 :size="14" class="sp-spin" />
          <span>{{ inlineAction.content }}</span>
        </div>
        <div v-else class="sp-inline-body">
          <div>{{ inlineAction.content }}</div>
          <div v-if="inlineAction.showAiConfigBtn" class="sp-inline-action-row">
            <button class="sp-pill-btn primary" @click="navigateToAiSettings">
              <Settings :size="13" />
              <span>{{ t('superPanel.action.goToAiConfig') }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 推荐与插件操作列表 -->
      <div class="sp-action-list" v-if="actionList.length > 0">
        <button
          v-for="(item, idx) in actionList"
          :key="item.id"
          :class="['sp-action', { active: idx === selectedIndex }]"
          @click="item.action()"
          @mouseenter="selectedIndex = idx"
        >
          <div class="sp-action-icon-wrap">
            <component :is="item.icon" :size="16" />
          </div>
          <div class="sp-action-body">
            <span class="sp-action-label">{{ item.label }}</span>
            <span v-if="item.typeBadge" class="sp-action-badge">{{ item.typeBadge }}</span>
          </div>
          <span v-if="item.pluginName" class="sp-action-source">{{ item.pluginName }}</span>
          <span class="sp-action-key">{{ idx < 9 ? idx + 1 : '' }}</span>
        </button>
      </div>

      <!-- 空匹配状态 -->
      <div class="sp-empty" v-else-if="!inlineAction">
        <Search :size="20" class="sp-empty-icon" />
        <span>{{ t('superPanel.noMatch') }}</span>
      </div>
    </template>

    <!-- ── 内容区域 B：快捷工具工作台视图 (activeTab === 'dock' 或 !hasContext) ── -->
    <template v-else>
      <!-- 常用工具宫格（支持在设置中心自定义选择与排序） -->
      <div class="sp-grid-container">
        <div class="sp-section-heading">{{ t('superPanel.quickTools') }}</div>
        <div class="sp-grid-tools">
          <button
            v-for="tool in renderedQuickTools"
            :key="tool.id"
            class="sp-tool-card"
            @click="tool.action()"
          >
            <div class="sp-tool-icon">
              <component :is="tool.iconComponent" :size="18" />
            </div>
            <span class="sp-tool-name">{{ tool.name }}</span>
          </button>
        </div>
      </div>

      <!-- 最近使用插件 / 应用 -->
      <div class="sp-recent-section" v-if="showRecents && recentPlugins.length > 0">
        <div class="sp-section-heading">{{ t('superPanel.recentUsed') }}</div>
        <div class="sp-recent-list">
          <button
            v-for="item in recentPlugins"
            :key="item.id"
            class="sp-recent-row"
            @click="handleRecentClick(item)"
          >
            <component :is="resolvePluginIcon(item.plugin_id || item.id, item.icon)" :size="14" class="sp-recent-icon" />
            <span class="sp-recent-name">{{ item.title }}</span>
            <span class="sp-recent-sub" v-if="item.subtitle && item.item_type === 'app'">{{ item.subtitle.split('/').pop() || item.subtitle }}</span>
            <ChevronRight :size="12" class="sp-recent-arrow" />
          </button>
        </div>
      </div>

      <!-- 剪贴板最新条目快捷使用 -->
      <div
        class="sp-clip-card clickable"
        v-if="showClipboard && latestClipboard"
        :title="t('superPanel.replaceHint')"
        @dblclick="handleFillLatestClipboard"
        @click="handleFillLatestClipboard"
      >
        <div class="sp-clip-header">
          <div class="sp-clip-title">
            <ClipboardList :size="12" />
            <span>{{ t('superPanel.clipboardRecent') }}</span>
          </div>
          <button class="sp-clip-copy-btn" @click.stop="copyToClipboard(latestClipboard)" :title="t('superPanel.action.copyClipboard')">
            <Copy :size="11" />
            <span>{{ t('superPanel.action.copyClipboard') }}</span>
          </button>
        </div>
        <div class="sp-clip-snippet">{{ latestClipboard }}</div>
      </div>
    </template>

    <!-- ──────────────────────── 极简脚标 ──────────────────────── -->
    <div class="sp-footer">
      <span class="sp-hint" v-if="hasContext && activeTab === 'context'"><kbd>↑↓</kbd> {{ t('common.navigate', '导航') }}</span>
      <span class="sp-hint" v-if="hasContext"><kbd>←→</kbd> {{ t('common.switch', '切换标签') }}</span>
      <span class="sp-hint"><kbd>↵</kbd> {{ t('common.select', '执行') }}</span>
      <span class="sp-hint" v-if="hasContext && activeTab === 'context'"><kbd>⌥↵</kbd> {{ t('superPanel.replaceHint') }}</span>
      <span class="sp-hint"><kbd>esc</kbd> {{ t('common.close', '关闭') }}</span>
    </div>
  </div>
</template>

<style scoped>
/* ── 根容器：纯正 macOS Sequoia / Sonoma 毛玻璃 ── */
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
  /* clip 仅做视觉裁剪（配合 clip-path 保持圆角） */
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
  from { opacity: 0.85; }
  to { opacity: 1; }
}

/* ── 轻量浮层 Toast ── */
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
.toast-enter-active { animation: sp-spring-in 0.15s ease-out; }
.toast-leave-active { transition: opacity 0.15s; }
.toast-leave-to { opacity: 0; }

/* ── 头部胶囊栏 ── */
.sp-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px 6px;
  border-bottom: 0.5px solid rgba(0, 0, 0, 0.06);
}

.sp-header-spacer {
  flex: 1;
}

.sp-header-controls {
  display: flex;
  align-items: center;
  gap: 4px;
}

.sp-source-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  background: rgba(0, 122, 255, 0.1);
  color: #007aff;
  font-size: 11px;
  font-weight: 600;
  border-radius: 12px;
  flex-shrink: 0;
}

.sp-tab-segment {
  display: flex;
  align-items: center;
  background: rgba(0, 0, 0, 0.05);
  padding: 2px;
  border-radius: 8px;
  gap: 2px;
  margin-left: 2px;
}

.sp-tab-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border: none;
  background: transparent;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 500;
  color: #86868b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.sp-tab-btn:hover {
  color: #1d1d1f;
}

.sp-tab-btn.active {
  background: #ffffff;
  color: #1d1d1f;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  font-weight: 600;
}

.sp-dock-badge {
  font-size: 10px;
  padding: 2px 6px;
  background: rgba(0, 122, 255, 0.1);
  color: #007aff;
  border-radius: 6px;
  font-weight: 600;
  margin-left: 4px;
}


.sp-context-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px 2px;
}

.sp-snippet-icon {
  color: #86868b;
  flex-shrink: 0;
}

.sp-context-snippet {
  flex: 1;
  font-size: 12px;
  color: #6e6e73;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sp-close-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: none;
  background: transparent;
  color: #86868b;
  border-radius: 50%;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}
.sp-close-btn:hover {
  background: rgba(0, 0, 0, 0.06);
  color: #1d1d1f;
}

/* ── 智能高光卡片 ── */
.sp-spotlight-card {
  margin: 6px 10px 4px;
  padding: 8px 12px;
  background: rgba(255, 255, 255, 0.65);
  border: 0.5px solid rgba(0, 0, 0, 0.05);
  border-radius: 10px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.02);
}

.sp-card-color,
.sp-card-math,
.sp-card-file,
.sp-card-finder,
.sp-card-code,
.sp-card-jwt,
.sp-card-translation,
.sp-card-generic {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sp-card-icon.translation {
  background: rgba(88, 86, 214, 0.1);
  color: #5856d6;
}

.sp-tool-icon.translation {
  background: rgba(88, 86, 214, 0.1);
  color: #5856d6;
}

.sp-card-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.sp-lang-tag {
  font-size: 9px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(88, 86, 214, 0.12);
  color: #5856d6;
  font-weight: 700;
}

.sp-card-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.sp-color-preview {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 0.5px solid rgba(0, 0, 0, 0.15);
  flex-shrink: 0;
}

.sp-card-icon {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: rgba(0, 122, 255, 0.08);
  color: #007aff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.sp-card-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.sp-card-title {
  font-size: 13px;
  font-weight: 600;
  color: #1d1d1f;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sp-card-sub {
  font-size: 11px;
  color: #86868b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sp-math-expr {
  font-size: 11px;
  color: #86868b;
}

.sp-math-result {
  font-size: 16px;
  font-weight: 700;
  color: #007aff;
  font-family: 'SF Pro Display', -apple-system, sans-serif;
}

.sp-pill-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border: 0.5px solid rgba(0, 0, 0, 0.1);
  background: #ffffff;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 500;
  color: #1d1d1f;
  cursor: pointer;
  transition: all 0.12s;
  flex-shrink: 0;
}
.sp-pill-btn:hover {
  background: #f5f5f7;
  border-color: rgba(0, 122, 255, 0.3);
  color: #007aff;
}
.sp-pill-btn.primary {
  background: #007aff;
  color: #fff;
  border: none;
}
.sp-pill-btn.primary:hover {
  background: #0062cc;
}

.sp-status-tag {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: 600;
  flex-shrink: 0;
}
.sp-status-tag.success {
  background: rgba(52, 199, 89, 0.12);
  color: #28cd41;
}
.sp-status-tag.warn {
  background: rgba(255, 149, 0, 0.12);
  color: #ff9500;
}

/* ── 快捷微动作胶囊栏 ── */
.sp-micro-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  overflow-x: auto;
  scrollbar-width: none;
}
.sp-micro-actions::-webkit-scrollbar { display: none; }

.sp-micro-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border: 0.5px solid rgba(0, 0, 0, 0.08);
  background: rgba(255, 255, 255, 0.7);
  border-radius: 14px;
  font-size: 11px;
  font-weight: 500;
  color: #48484a;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.12s;
  flex-shrink: 0;
}
.sp-micro-chip:hover {
  background: #ffffff;
  color: #007aff;
  border-color: rgba(0, 122, 255, 0.3);
  transform: translateY(-1px);
}
.sp-micro-chip.ai {
  background: linear-gradient(135deg, rgba(0, 122, 255, 0.08), rgba(175, 82, 222, 0.08));
  color: #007aff;
  border-color: rgba(0, 122, 255, 0.15);
}
.sp-micro-chip.active {
  background: #007aff;
  color: #fff;
  border-color: #007aff;
}

/* ── 二维码卡片 ── */
.sp-qr-wrapper {
  display: flex;
  justify-content: center;
  padding: 10px;
  background: #ffffff;
  margin: 4px 10px;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.04);
}
.sp-qr-img {
  width: 140px;
  height: 140px;
  border-radius: 4px;
}

/* ── 内联执行展开卡片 ── */
.sp-inline-card {
  margin: 4px 10px;
  padding: 8px 12px;
  background: rgba(255, 255, 255, 0.8);
  border: 0.5px solid rgba(0, 122, 255, 0.2);
  border-radius: 10px;
  box-shadow: 0 2px 8px rgba(0, 122, 255, 0.05);
}
.sp-inline-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.sp-inline-title-wrap {
  display: flex;
  align-items: center;
  gap: 5px;
}
.sp-inline-title {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  color: #007aff;
  letter-spacing: 0.3px;
}
.sp-inline-ops {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sp-mini-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  border: none;
  background: rgba(0, 0, 0, 0.05);
  border-radius: 4px;
  font-size: 10px;
  color: #48484a;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}
.sp-mini-btn:hover {
  background: rgba(0, 0, 0, 0.08);
  color: #1d1d1f;
}
.sp-mini-btn.highlight {
  background: rgba(0, 122, 255, 0.1);
  color: #007aff;
  font-weight: 600;
}
.sp-mini-btn.highlight:hover {
  background: #007aff;
  color: #fff;
}
.sp-inline-loading {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #86868b;
  padding: 4px 0;
}
.sp-inline-body {
  font-size: 12.5px;
  line-height: 1.45;
  color: #1d1d1f;
  word-break: break-word;
  user-select: text;
  max-height: 120px;
  overflow-y: auto;
}

/* ── 操作列表 ── */
.sp-action-list {
  padding: 4px 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.sp-action {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 10px;
  border: none;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
  transition: background 0.1s;
}
.sp-action:hover {
  background: rgba(0, 0, 0, 0.04);
}
.sp-action.active {
  background: #007aff;
}
.sp-action.active .sp-action-label,
.sp-action.active .sp-action-key {
  color: #ffffff;
}
.sp-action.active .sp-action-icon-wrap {
  background: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}
.sp-action.active .sp-action-badge {
  background: rgba(255, 255, 255, 0.2);
  color: rgba(255, 255, 255, 0.9);
}
.sp-action.active .sp-action-source {
  color: rgba(255, 255, 255, 0.7);
}

.sp-action-icon-wrap {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.04);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #6e6e73;
  flex-shrink: 0;
}
.sp-action-body {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.sp-action-label {
  font-size: 13px;
  font-weight: 500;
  color: #1d1d1f;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sp-action-badge {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.05);
  color: #86868b;
  flex-shrink: 0;
}
.sp-action-source {
  font-size: 11px;
  color: #86868b;
  flex-shrink: 0;
}
.sp-action-key {
  font-size: 10px;
  font-weight: 600;
  color: #86868b;
  width: 16px;
  text-align: right;
  flex-shrink: 0;
}

/* ── 空白工作台 (Mode B) ── */
.sp-dock-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px 6px;
  border-bottom: 0.5px solid rgba(0, 0, 0, 0.06);
}
.sp-dock-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #1d1d1f;
}
.sp-icon-btn {
  border: none;
  background: transparent;
  color: #86868b;
  cursor: pointer;
  padding: 4px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.12s, color 0.12s;
}
.sp-icon-btn:hover {
  background: rgba(0, 0, 0, 0.06);
  color: #1d1d1f;
}

.sp-section-heading {
  font-size: 11px;
  font-weight: 600;
  color: #86868b;
  margin-bottom: 6px;
  letter-spacing: 0.2px;
}

.sp-grid-container {
  padding: 8px 12px;
}
.sp-grid-tools {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.sp-tool-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 8px 4px;
  background: rgba(255, 255, 255, 0.6);
  border: 0.5px solid rgba(0, 0, 0, 0.05);
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.14s cubic-bezier(0.16, 1, 0.3, 1);
}
.sp-tool-card:hover {
  background: #ffffff;
  border-color: rgba(0, 122, 255, 0.3);
  transform: translateY(-2px);
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.05);
}
.sp-tool-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: rgba(0, 122, 255, 0.08);
  color: #007aff;
  display: flex;
  align-items: center;
  justify-content: center;
}
.sp-tool-name {
  font-size: 11px;
  font-weight: 500;
  color: #1d1d1f;
  white-space: nowrap;
}

.sp-recent-section {
  padding: 4px 12px;
}
.sp-recent-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.sp-recent-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  border: none;
  background: transparent;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  transition: background 0.12s;
}
.sp-recent-row:hover {
  background: rgba(0, 0, 0, 0.04);
}
.sp-recent-icon {
  color: #86868b;
}
.sp-recent-name {
  font-size: 12px;
  color: #1d1d1f;
  font-weight: 500;
  flex: 1;
}
.sp-recent-sub {
  font-size: 11px;
  color: #86868b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 130px;
  margin-right: 4px;
}
.sp-recent-arrow {
  color: #c7c7cc;
}

.sp-clip-card {
  margin: 6px 12px 4px;
  padding: 6px 10px;
  background: rgba(0, 0, 0, 0.03);
  border-radius: 8px;
}
.sp-clip-card.clickable {
  cursor: pointer;
  transition: background 0.15s ease;
}
.sp-clip-card.clickable:hover {
  background: rgba(0, 0, 0, 0.06);
}
.sp-clip-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 3px;
}
.sp-clip-title {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 600;
  color: #86868b;
}
.sp-clip-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: none;
  background: rgba(0, 0, 0, 0.05);
  color: #007aff;
  font-size: 10px;
  font-weight: 500;
  padding: 2px 6px;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.sp-clip-copy-btn:hover {
  background: rgba(0, 122, 255, 0.12);
}
.sp-clip-snippet {
  font-size: 11px;
  color: #48484a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-inline-action-row {
  display: flex;
  align-items: center;
  margin-top: 8px;
}

/* ── 空状态 ── */
.sp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 24px 16px;
  color: #86868b;
  font-size: 12px;
}
.sp-empty-icon {
  opacity: 0.35;
}

/* ── 底栏脚标 ── */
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

.sp-accent-color {
  color: #007aff;
}
.sp-spin {
  animation: sp-rotate 1s linear infinite;
}
@keyframes sp-rotate {
  to { transform: rotate(360deg); }
}

/* ── 显式深色模式适配 ── */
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
:root.dark .sp-header,
:root.dark .sp-dock-header,
:root.dark .sp-footer {
  border-color: rgba(255, 255, 255, 0.08);
}
:root.dark .sp-source-badge {
  background: rgba(10, 132, 255, 0.15);
  color: #0a84ff;
}
:root.dark .sp-context-snippet,
:root.dark .sp-card-sub,
:root.dark .sp-recent-sub,
:root.dark .sp-math-expr,
:root.dark .sp-action-source,
:root.dark .sp-hint,
:root.dark .sp-hint kbd {
  color: #98989d;
}
:root.dark .sp-card-title,
:root.dark .sp-action-label,
:root.dark .sp-dock-title,
:root.dark .sp-tool-name,
:root.dark .sp-recent-name,
:root.dark .sp-inline-body {
  color: #f5f5f7;
}
:root.dark .sp-spotlight-card,
:root.dark .sp-tool-card,
:root.dark .sp-inline-card {
  background: rgba(44, 44, 46, 0.6);
  border-color: rgba(255, 255, 255, 0.08);
}
:root.dark .sp-tool-card:hover {
  background: rgba(58, 58, 60, 0.9);
}
:root.dark .sp-micro-chip {
  background: rgba(44, 44, 46, 0.7);
  border-color: rgba(255, 255, 255, 0.1);
  color: #d1d1d6;
}
:root.dark .sp-micro-chip:hover {
  background: #3a3a3c;
  color: #0a84ff;
}
:root.dark .sp-pill-btn {
  background: #2c2c2e;
  border-color: rgba(255, 255, 255, 0.15);
  color: #f5f5f7;
}
:root.dark .sp-pill-btn:hover {
  background: #3a3a3c;
}
:root.dark .sp-pill-btn.primary {
  background: #0a84ff;
  color: #fff;
}
:root.dark .sp-action-icon-wrap {
  background: rgba(255, 255, 255, 0.08);
  color: #98989d;
}
:root.dark .sp-action:hover {
  background: rgba(255, 255, 255, 0.06);
}
:root.dark .sp-action.active {
  background: #0a84ff;
}
:root.dark .sp-action-badge,
:root.dark .sp-mini-btn {
  background: rgba(255, 255, 255, 0.08);
  color: #98989d;
}
:root.dark .sp-clip-card {
  background: rgba(255, 255, 255, 0.05);
}
:root.dark .sp-clip-snippet {
  color: #d1d1d6;
}
:root.dark .sp-clip-copy-btn {
  background: rgba(255, 255, 255, 0.08);
  color: #0a84ff;
}
:root.dark .sp-clip-copy-btn:hover {
  background: rgba(10, 132, 255, 0.2);
}
:root.dark .sp-tab-segment {
  background: rgba(255, 255, 255, 0.08);
}
:root.dark .sp-tab-btn {
  color: #98989d;
}
:root.dark .sp-tab-btn:hover {
  color: #f5f5f7;
}
:root.dark .sp-tab-btn.active {
  background: rgba(255, 255, 255, 0.18);
  color: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
}
:root.dark .sp-card-icon.translation,
:root.dark .sp-tool-icon.translation {
  background: rgba(94, 92, 230, 0.2);
  color: #5e5ce6;
}
:root.dark .sp-lang-tag {
  background: rgba(94, 92, 230, 0.25);
  color: #a39cf4;
}
</style>
