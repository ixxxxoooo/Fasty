<!-- @author ixxxxoooo -->
<!-- 翻译助手全新升级 — 多源翻译（MyMemory / AI四种风格 / 权威词典 / 多源对照）+ 英文发音修复 + 历史记录 + macOS 现代化卡片 UI -->
<script setup lang="ts">
import { invoke } from '@tauri-apps/api/core';
import {
  ArrowLeftRight,
  BookOpen,
  Bot,
  Check,
  ClipboardPaste,
  Columns2,
  Copy,
  Globe,
  History,
  Loader2,
  Settings as SettingsIcon,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { hasChinese, resolveEffectiveLanguages, swapLanguages } from './langUtils';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const pluginData = inject<Record<string, string>>('pluginData', {});

// ─── 核心输入与结果状态 ───
const input = ref('');
const result = ref('');
const sourceLang = ref('auto');
const targetLang = ref('en');

/** 源语言下拉选项 */
const sourceLangOptions = computed(() => languages.value.map(l => ({ value: l.code, label: l.label })));
/** 目标语言下拉选项（不含自动检测） */
const targetLangOptions = computed(() =>
  languages.value.filter(l => l.code !== 'auto').map(l => ({ value: l.code, label: l.label })),
);
const isTranslating = ref(false);
const copiedField = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;
let translateTimer: ReturnType<typeof setTimeout> | null = null;
let currentRequestId = 0;

// ─── 多翻译引擎与模式 ───
/**
 * 翻译引擎模式：
 * - 'free': MyMemory 免费多语言引擎
 * - 'ai': AI 智能翻译（支持润色、直译、学术等）
 * - 'compare': 多源对照模式（同屏对比 MyMemory 与 AI）
 * - 'dict': 权威英汉词典模式
 */
type EngineMode = 'free' | 'ai' | 'compare' | 'dict';
const engine = ref<EngineMode>('free');

/** AI 翻译风格 */
type AiStyle = 'direct' | 'polish' | 'academic' | 'casual';
const aiStyle = ref<AiStyle>('direct');

/** AI 配置状态 */
const aiAvailable = ref(false);
const showAiConfigDialog = ref(false);

/** 对照模式下的并排结果 */
const compareFreeResult = ref('');
const compareAiResult = ref('');

// ─── 权威词典状态 ───
interface DictEntry {
  word: string
  phonetic?: string
  audioUk?: string
  audioUs?: string
  meanings: Array<{
    partOfSpeech: string
    definitions: Array<{
      definition: string
      example?: string
    }>
  }>
}
const dictEntry = ref<DictEntry | null>(null);
const isDictLoading = ref(false);

// ─── 历史记录 ───
interface HistoryItem {
  id: string
  sourceText: string
  resultText: string
  from: string
  to: string
  engine: string
  timestamp: number
}
const historyList = ref<HistoryItem[]>([]);
const showHistoryDrawer = ref(false);

// ─── TTS 朗读状态 ───
const isSpeaking = ref(false);
const speakingField = ref<'input' | 'result' | 'compareFree' | 'compareAi' | null>(null);

// ─── 语言定义 ───
const languages = computed(() => [
  { code: 'auto', label: t('translator.autoDetect'), short: t('translator.langShort.auto') },
  { code: 'zh-CN', label: t('translator.languages.zhCN'), short: t('translator.langShort.zh') },
  { code: 'en', label: t('translator.languages.en'), short: t('translator.langShort.en') },
  { code: 'ja', label: t('translator.languages.ja'), short: t('translator.langShort.ja') },
  { code: 'ko', label: t('translator.languages.ko'), short: t('translator.langShort.ko') },
  { code: 'fr', label: t('translator.languages.fr'), short: t('translator.langShort.fr') },
  { code: 'de', label: t('translator.languages.de'), short: t('translator.langShort.de') },
  { code: 'es', label: t('translator.languages.es'), short: t('translator.langShort.es') },
  { code: 'ru', label: t('translator.languages.ru'), short: t('translator.langShort.ru') },
]);

/** 常用快速语言胶囊 */
const quickLangs = computed(() => [
  { code: 'zh-CN', label: t('translator.langShort.zh') },
  { code: 'en', label: t('translator.langShort.en') },
  { code: 'ja', label: t('translator.langShort.ja') },
  { code: 'ko', label: t('translator.langShort.ko') },
  { code: 'fr', label: t('translator.langShort.fr') },
  { code: 'de', label: t('translator.langShort.de') },
]);

/** 是否为单个英文单词 */
const isSingleEnglishWord = computed(() => {
  const trimmed = input.value.trim();
  return /^[a-z\s'-]{1,40}$/i.test(trimmed) && trimmed.split(/\s+/).length <= 2;
});

/** 实际生效的源语言与目标语言 */
const effectiveLanguages = computed(() => resolveEffectiveLanguages(sourceLang.value, targetLang.value, input.value));

const effectiveSource = computed(() => effectiveLanguages.value.source);
const effectiveTarget = computed(() => effectiveLanguages.value.target);

// ─── 监听输入与变化 ───

watch(input, (v) => {
  pluginData.content = v;
  if (translateTimer)
    clearTimeout(translateTimer);
  if (!v.trim()) {
    result.value = '';
    compareFreeResult.value = '';
    compareAiResult.value = '';
    dictEntry.value = null;
    return;
  }
  translateTimer = setTimeout(() => void triggerTranslationFlow(), 400);
});

// 切换引擎、AI 风格或语言时重新翻译
watch([engine, aiStyle, sourceLang, targetLang], () => {
  if (input.value.trim()) {
    if (translateTimer)
      clearTimeout(translateTimer);
    void triggerTranslationFlow();
  }
});

// ─── 核心翻译分发流程 ───

async function triggerTranslationFlow() {
  const text = input.value.trim();
  if (!text)
    return;

  const reqId = ++currentRequestId;

  // 1. 如果是单词且在词典或免费模式下，后台自动检索英汉词典补充音标
  if (isSingleEnglishWord.value) {
    void fetchDictionary(text);
  }
  else {
    dictEntry.value = null;
  }

  // 2. 根据当前引擎模式执行翻译
  if (engine.value === 'compare') {
    await doCompareTranslate(text, reqId);
  }
  else if (engine.value === 'ai') {
    await doAiOnlyTranslate(text, reqId);
  }
  else if (engine.value === 'dict') {
    // 词典模式下同步获取翻译
    await doFreeTranslate(text, reqId);
  }
  else {
    // 默认免费 MyMemory 引擎
    await doFreeTranslate(text, reqId);
  }
}

/** 执行免费 MyMemory 翻译 */
async function doFreeTranslate(text: string, reqId?: number) {
  isTranslating.value = true;
  try {
    const translated = await invoke<string>('translate_text', {
      text,
      from: effectiveSource.value,
      to: effectiveTarget.value,
    });
    if (reqId && reqId !== currentRequestId)
      return;
    result.value = translated;
    saveToHistory(text, translated, 'MyMemory');
  }
  catch (e) {
    if (reqId && reqId !== currentRequestId)
      return;
    logger.error('translator', 'MyMemory 翻译失败', e);
    result.value = t('translator.translateFailed', { error: String(e) });
  }
  finally {
    if (!reqId || reqId === currentRequestId) {
      isTranslating.value = false;
    }
  }
}

/** 执行纯 AI 翻译 */
async function doAiOnlyTranslate(text: string, reqId?: number) {
  if (!aiAvailable.value) {
    showAiConfigDialog.value = true;
    // 降级使用免费翻译作为兜底
    await doFreeTranslate(text, reqId);
    return;
  }

  isTranslating.value = true;
  try {
    const translated = await requestAiTranslation(text, aiStyle.value);
    if (reqId && reqId !== currentRequestId)
      return;
    result.value = translated;
    saveToHistory(text, translated, `AI (${aiStyle.value})`);
  }
  catch (e) {
    if (reqId && reqId !== currentRequestId)
      return;
    logger.error('translator', 'AI 翻译失败', e);
    result.value = t('translator.translateFailed', { error: String(e) });
  }
  finally {
    if (!reqId || reqId === currentRequestId) {
      isTranslating.value = false;
    }
  }
}

/** 执行多源对照翻译 (MyMemory 与 AI 同时请求) */
async function doCompareTranslate(text: string, reqId?: number) {
  isTranslating.value = true;
  try {
    const freePromise = invoke<string>('translate_text', {
      text,
      from: effectiveSource.value,
      to: effectiveTarget.value,
    });

    const aiPromise = aiAvailable.value
      ? requestAiTranslation(text, aiStyle.value)
      : Promise.resolve(t('translator.aiNotConfiguredCompare'));

    const [freeRes, aiRes] = await Promise.allSettled([freePromise, aiPromise]);
    if (reqId && reqId !== currentRequestId)
      return;

    compareFreeResult.value = freeRes.status === 'fulfilled' ? freeRes.value : t('translator.fetchFailed');
    compareAiResult.value = aiRes.status === 'fulfilled' ? aiRes.value : t('translator.fetchFailed');
    result.value = compareFreeResult.value;

    saveToHistory(text, `${compareFreeResult.value} | ${compareAiResult.value}`, t('translator.compareEngine'));
  }
  finally {
    if (!reqId || reqId === currentRequestId) {
      isTranslating.value = false;
    }
  }
}

/** 调用底层 AI 进行专业翻译 */
async function requestAiTranslation(text: string, style: AiStyle): Promise<string> {
  const langNames: Record<string, string> = {
    'auto': '',
    'zh-CN': 'Simplified Chinese (简体中文)',
    'en': 'English (US)',
    'ja': 'Japanese (日本語)',
    'ko': 'Korean (한국어)',
    'fr': 'French (Français)',
    'de': 'German (Deutsch)',
    'es': 'Spanish (Español)',
    'ru': 'Russian (Русский)',
  };
  const targetName = langNames[effectiveTarget.value] || effectiveTarget.value;

  let promptInstruction = `Translate the following text into ${targetName}.`;
  if (style === 'polish') {
    promptInstruction = `Translate and polish the following text into ${targetName}, making it elegant, natural, and fluent for native speakers.`;
  }
  else if (style === 'academic') {
    promptInstruction = `Translate the following text into ${targetName} using formal, precise academic and scientific prose.`;
  }
  else if (style === 'casual') {
    promptInstruction = `Translate the following text into ${targetName} using natural, colloquial, everyday conversational style.`;
  }

  const reply = await invoke<{ role: string, content: string | null }>('ai_chat', {
    messages: [
      {
        role: 'system',
        content: `You are a world-class translation engine. ${promptInstruction} Output ONLY the translation directly, without greetings, explanations, notes, pinyin, or markdown quotes.`,
      },
      { role: 'user', content: text },
    ],
  });

  if (reply?.content) {
    return reply.content.trim();
  }
  throw new Error('AI 返回内容为空');
}

/** 查询权威词典 */
async function fetchDictionary(word: string) {
  isDictLoading.value = true;
  try {
    const cleanWord = word.trim().toLowerCase();
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleanWord)}`);
    if (!res.ok) {
      dictEntry.value = null;
      return;
    }
    const data = await res.json();
    if (Array.isArray(data) && data[0]) {
      const item = data[0];
      let ukAudio = '';
      let usAudio = '';
      if (Array.isArray(item.phonetics)) {
        for (const p of item.phonetics) {
          if (p.audio?.includes('-uk'))
            ukAudio = p.audio;
          if (p.audio?.includes('-us'))
            usAudio = p.audio;
          if (!ukAudio && p.audio)
            ukAudio = p.audio;
        }
      }

      dictEntry.value = {
        word: item.word,
        phonetic: item.phonetic || item.phonetics?.[0]?.text,
        audioUk: ukAudio,
        audioUs: usAudio,
        meanings: (item.meanings || []).slice(0, 3).map((m: any) => ({
          partOfSpeech: m.partOfSpeech,
          definitions: (m.definitions || []).slice(0, 2).map((d: any) => ({
            definition: d.definition,
            example: d.example,
          })),
        })),
      };
    }
  }
  catch {
    dictEntry.value = null;
  }
  finally {
    isDictLoading.value = false;
  }
}

/** 播放音频链接 */
function playAudioUrl(url?: string) {
  if (!url)
    return;
  try {
    const audio = new Audio(url);
    audio.play();
  }
  catch (err) {
    logger.warn('translator', '音频播放失败', err);
  }
}

// ─── 检查 AI 可用性 ───

async function checkAiAvailability() {
  try {
    const config = await invoke<{
      has_api_key?: boolean
      api_key_masked?: string
      provider?: string
      enabled?: boolean
    }>('ai_get_config');
    aiAvailable.value = Boolean(config?.has_api_key && config?.enabled !== false);
  }
  catch {
    aiAvailable.value = false;
  }
}

/** 选择引擎 */
function selectEngine(mode: EngineMode) {
  if (mode === 'ai' && !aiAvailable.value) {
    showAiConfigDialog.value = true;
    return;
  }
  engine.value = mode;
}

/** 跳转到系统设置页 */
async function goToSettings() {
  showAiConfigDialog.value = false;
  try {
    // 跨窗口或路由导航到设置页
    const { emit } = await import('@tauri-apps/api/event');
    await emit('super-panel-navigate', { pluginId: 'settings', query: { tab: 'ai' } });
    await router.push('/settings');
  }
  catch {
    await router.push('/settings');
  }
}

// ─── TTS 朗读与英文发音修复 ───

async function speakText(text: string, field: 'input' | 'result' | 'compareFree' | 'compareAi') {
  if (!text.trim())
    return;
  if (isSpeaking.value && speakingField.value === field) {
    try {
      await fasty.tts.stop();
    }
    catch (e) {
      logger.warn('translator', '停止 TTS 朗读失败', e);
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    isSpeaking.value = false;
    speakingField.value = null;
    return;
  }

  isSpeaking.value = true;
  speakingField.value = field;
  const isEn = !hasChinese(text);

  try {
    // 优先调用 Rust 原生 TTS（Samantha 对应标准美式英语，Tingting 对应普通话）
    await fasty.tts.speak(text, 180, isEn ? 'Samantha' : 'Tingting');
  }
  catch (e) {
    logger.warn('translator', '原生 TTS 朗读异常，启用浏览器 SpeechSynthesis 备用方案', e);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = isEn ? 'en-US' : 'zh-CN';
      utterance.rate = 1.0;
      utterance.onend = () => {
        isSpeaking.value = false;
        speakingField.value = null;
      };
      utterance.onerror = () => {
        isSpeaking.value = false;
        speakingField.value = null;
      };
      window.speechSynthesis.speak(utterance);
      return;
    }
  }
  finally {
    // 保护超时：原生 say 命令在朗读完毕后自动复位状态
    setTimeout(
      () => {
        if (speakingField.value === field) {
          isSpeaking.value = false;
          speakingField.value = null;
        }
      },
      Math.min(Math.max(text.length * 90, 1500), 12000),
    );
  }
}

// ─── 历史记录管理 ───

function loadHistory() {
  try {
    const raw = localStorage.getItem('fasty_translation_history');
    if (raw) {
      historyList.value = JSON.parse(raw);
    }
  }
  catch (e) {
    logger.warn('translator', '加载翻译历史失败', e);
  }
}

function saveToHistory(src: string, res: string, eng: string) {
  if (!src.trim() || !res.trim() || res.startsWith(t('translator.failedPrefix')))
    return;
  const item: HistoryItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sourceText: src.slice(0, 300),
    resultText: res.slice(0, 300),
    from: effectiveSource.value,
    to: effectiveTarget.value,
    engine: eng,
    timestamp: Date.now(),
  };
  // 去重并限制最多保存 20 条
  historyList.value = [item, ...historyList.value.filter(h => h.sourceText !== item.sourceText)].slice(0, 20);
  try {
    localStorage.setItem('fasty_translation_history', JSON.stringify(historyList.value));
  }
  catch (e) {
    logger.warn('translator', '保存翻译历史失败', e);
  }
}

function clearHistory() {
  historyList.value = [];
  try {
    localStorage.removeItem('fasty_translation_history');
  }
  catch (e) {
    logger.warn('translator', '清空翻译历史失败', e);
  }
}

function restoreHistory(item: HistoryItem) {
  input.value = item.sourceText;
  result.value = item.resultText;
  showHistoryDrawer.value = false;
}

// ─── 剪贴板与便捷操作 ───

async function pasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText();
    if (text)
      input.value = text;
  }
  catch (e) {
    logger.warn('translator', '读取剪贴板失败', e);
  }
}

function copyText(text: string, field: string) {
  fasty.clipboard.write(text);
  copiedField.value = field;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

function swapLangs() {
  const temp = input.value;
  input.value = result.value;
  result.value = temp;

  const { newSource, newTarget } = swapLanguages(
    sourceLang.value,
    targetLang.value,
    effectiveSource.value,
    effectiveTarget.value,
  );
  sourceLang.value = newSource;
  targetLang.value = newTarget;
}

function applyIncomingContent() {
  const incoming
    = (route?.query?.text as string) || (route?.query?.initialContent as string) || pluginData.content || '';
  if (incoming && incoming !== input.value) {
    input.value = incoming;
  }
}

// ─── 生命周期 ───

onMounted(() => {
  applyIncomingContent();
  void checkAiAvailability();
  loadHistory();
});

watch(
  () => [route?.query?.text, route?.query?.initialContent, pluginData.content],
  () => {
    applyIncomingContent();
  },
);

onUnmounted(async () => {
  if (isSpeaking.value) {
    await fasty.tts.stop().catch(() => {});
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }
});
</script>

<template>
  <div class="translator-container">
    <!-- ── 顶部核心操作栏 ── -->
    <header class="t-top-bar">
      <!-- 语言切换组 -->
      <div class="lang-selector-group">
        <AppSelect v-model="sourceLang" :options="sourceLangOptions" size="sm" />

        <button class="icon-action-btn swap-btn" :title="$t('translator.swap')" @click="swapLangs">
          <ArrowLeftRight :size="13" />
        </button>

        <AppSelect v-model="targetLang" :options="targetLangOptions" size="sm" />
      </div>

      <!-- 引擎分段选项卡 -->
      <div class="engine-segmented-control">
        <button
          class="engine-tab" :class="[{ active: engine === 'free' }]"
          :title="$t('translator.engineFree')"
          @click="selectEngine('free')"
        >
          <Globe :size="12" />
          <span>MyMemory</span>
        </button>

        <button
          class="engine-tab" :class="[{ 'active': engine === 'ai', 'is-warn': !aiAvailable }]"
          :title="aiAvailable ? $t('translator.engineAi') : $t('translator.aiNotConfigured')"
          @click="selectEngine('ai')"
        >
          <Bot :size="12" />
          <span>{{ $t('translator.engineAi') }}</span>
          <span v-if="!aiAvailable" class="warn-dot" />
        </button>

        <button
          class="engine-tab" :class="[{ active: engine === 'compare' }]"
          :title="$t('translator.engineCompare')"
          @click="selectEngine('compare')"
        >
          <Columns2 :size="12" />
          <span>{{ $t('translator.engineCompare') }}</span>
        </button>

        <button
          class="engine-tab" :class="[{ active: engine === 'dict' }]"
          :title="$t('translator.engineDict')"
          @click="selectEngine('dict')"
        >
          <BookOpen :size="12" />
          <span>{{ $t('translator.engineDict') }}</span>
        </button>
      </div>

      <!-- 右侧工具 -->
      <div class="top-actions">
        <button
          class="icon-action-btn" :class="[{ active: showHistoryDrawer }]"
          :title="$t('translator.history')"
          @click="showHistoryDrawer = !showHistoryDrawer"
        >
          <History :size="14" />
        </button>
        <button
          class="icon-action-btn"
          :title="$t('translator.clear')"
          @click="
            input = '';
            result = '';
          "
        >
          <Trash2 :size="14" />
        </button>
      </div>
    </header>

    <!-- ── AI 风格细选栏（当且仅当处于 AI 模式或对照模式） ── -->
    <div v-if="engine === 'ai' || engine === 'compare'" class="ai-style-bar">
      <span class="style-label"><Sparkles :size="11" /> {{ $t('translator.aiModeLabel') }}</span>
      <div class="style-chips">
        <button class="chip-btn" :class="[{ active: aiStyle === 'direct' }]" @click="aiStyle = 'direct'">
          {{ $t('translator.aiStyleDirect') }}
        </button>
        <button class="chip-btn" :class="[{ active: aiStyle === 'polish' }]" @click="aiStyle = 'polish'">
          {{ $t('translator.aiStylePolish') }}
        </button>
        <button class="chip-btn" :class="[{ active: aiStyle === 'academic' }]" @click="aiStyle = 'academic'">
          {{ $t('translator.aiStyleAcademic') }}
        </button>
        <button class="chip-btn" :class="[{ active: aiStyle === 'casual' }]" @click="aiStyle = 'casual'">
          {{ $t('translator.aiStyleCasual') }}
        </button>
      </div>
    </div>

    <!-- ── 快速语言预设胶囊 ── -->
    <div class="quick-lang-strip">
      <span class="strip-label">{{ $t('translator.targetLang') }}:</span>
      <div class="strip-capsules">
        <button
          v-for="ql in quickLangs"
          :key="ql.code"
          class="strip-capsule" :class="[{ active: targetLang === ql.code }]"
          @click="targetLang = ql.code"
        >
          {{ ql.label }}
        </button>
      </div>
    </div>

    <!-- ── 主翻译工作区 ── -->
    <main class="t-main-layout">
      <!-- 输入面板卡片 -->
      <div class="t-card input-card">
        <textarea v-model="input" class="t-textarea" :placeholder="$t('translator.inputPlaceholder')" autofocus />
        <div class="t-card-footer">
          <div class="footer-left">
            <button
              class="footer-btn"
              :disabled="!input.trim()"
              :title="$t('translator.speak')"
              @click="speakText(input, 'input')"
            >
              <VolumeX v-if="speakingField === 'input'" :size="13" class="pulse-icon" />
              <Volume2 v-else :size="13" />
              <span>{{ speakingField === 'input' ? $t('translator.listening') : $t('translator.speak') }}</span>
            </button>
            <button class="footer-btn" :title="$t('translator.paste')" @click="pasteFromClipboard">
              <ClipboardPaste :size="13" />
              <span>{{ $t('translator.paste') }}</span>
            </button>
          </div>
          <div class="footer-right">
            <span class="char-count">{{ $t('translator.charCount', { n: input.length }) }}</span>
            <button v-if="input" class="clear-text-btn" @click="input = ''">
              <X :size="12" />
            </button>
          </div>
        </div>
      </div>

      <!-- 结果卡片展示区（多源对照视图 或 标准结果视图） -->
      <!-- 1. 多源对照模式视图 -->
      <div v-if="engine === 'compare'" class="compare-grid">
        <!-- MyMemory 栏 -->
        <div class="t-card compare-card">
          <div class="t-card-header">
            <div class="source-tag free">
              <Globe :size="11" /> MyMemory
            </div>
            <div class="header-tools">
              <button
                class="card-action-btn"
                :disabled="!compareFreeResult"
                @click="speakText(compareFreeResult, 'compareFree')"
              >
                <Volume2 :size="12" />
              </button>
              <button
                class="card-action-btn"
                :disabled="!compareFreeResult"
                @click="copyText(compareFreeResult, 'compareFree')"
              >
                <Check v-if="copiedField === 'compareFree'" :size="12" class="text-success" />
                <Copy v-else :size="12" />
              </button>
            </div>
          </div>
          <div class="compare-content">
            <div v-if="isTranslating" class="loading-state">
              <Loader2 :size="14" class="spin" />
              <span>{{ $t('translator.translating') }}</span>
            </div>
            <p v-else class="result-text">
              {{ compareFreeResult || $t('translator.resultPlaceholder') }}
            </p>
          </div>
        </div>

        <!-- AI 栏 -->
        <div class="t-card compare-card">
          <div class="t-card-header">
            <div class="source-tag ai">
              <Bot :size="11" /> AI ({{ aiStyle }})
            </div>
            <div class="header-tools">
              <button
                class="card-action-btn"
                :disabled="!compareAiResult"
                @click="speakText(compareAiResult, 'compareAi')"
              >
                <Volume2 :size="12" />
              </button>
              <button
                class="card-action-btn"
                :disabled="!compareAiResult"
                @click="copyText(compareAiResult, 'compareAi')"
              >
                <Check v-if="copiedField === 'compareAi'" :size="12" class="text-success" />
                <Copy v-else :size="12" />
              </button>
            </div>
          </div>
          <div class="compare-content">
            <div v-if="isTranslating" class="loading-state">
              <Loader2 :size="14" class="spin" />
              <span>{{ $t('translator.translating') }}</span>
            </div>
            <p v-else class="result-text">
              {{ compareAiResult || $t('translator.resultPlaceholder') }}
            </p>
          </div>
        </div>
      </div>

      <!-- 2. 标准单引擎翻译结果视图 -->
      <div v-else class="t-card result-card">
        <div class="t-card-header">
          <div class="badge-group">
            <span v-if="engine === 'ai'" class="engine-badge ai">
              <Bot :size="11" /> {{ $t('translator.aiTranslateBadge') }} ·
              {{ $t(`translator.aiStyle${aiStyle.charAt(0).toUpperCase() + aiStyle.slice(1)}`) }}
            </span>
            <span v-else class="engine-badge free"> <Globe :size="11" /> MyMemory </span>
            <span v-if="isTranslating" class="translating-indicator">
              <Loader2 :size="12" class="spin" /> {{ $t('translator.translating') }}
            </span>
          </div>

          <div class="header-tools">
            <button
              class="card-action-btn"
              :disabled="!result.trim()"
              :title="$t('translator.speak')"
              @click="speakText(result, 'result')"
            >
              <VolumeX v-if="speakingField === 'result'" :size="13" class="pulse-icon" />
              <Volume2 v-else :size="13" />
            </button>
            <button
              class="card-action-btn copy-main-btn"
              :disabled="!result"
              :title="$t('translator.copy')"
              @click="copyText(result, 'result')"
            >
              <Check v-if="copiedField === 'result'" :size="13" class="text-success" />
              <Copy v-else :size="13" />
              <span>{{ copiedField === 'result' ? $t('common.copied') : $t('translator.copy') }}</span>
            </button>
          </div>
        </div>

        <textarea
          :value="result"
          class="t-textarea result-area"
          readonly
          :placeholder="$t('translator.resultPlaceholder')"
        />

        <!-- 权威词典内嵌展示卡片（当识别到单词或处于词典模式时） -->
        <div v-if="dictEntry" class="dict-embedded-card">
          <div class="dict-head">
            <div class="dict-word-group">
              <span class="dict-word">{{ dictEntry.word }}</span>
              <span v-if="dictEntry.phonetic" class="dict-phonetic">{{ dictEntry.phonetic }}</span>
            </div>
            <div class="dict-audios">
              <button v-if="dictEntry.audioUk" class="audio-pill" @click="playAudioUrl(dictEntry.audioUk)">
                <Volume2 :size="11" /> {{ $t('translator.phoneticUk') }}
              </button>
              <button v-if="dictEntry.audioUs" class="audio-pill" @click="playAudioUrl(dictEntry.audioUs)">
                <Volume2 :size="11" /> {{ $t('translator.phoneticUs') }}
              </button>
            </div>
          </div>

          <div class="dict-meanings">
            <div v-for="(m, idx) in dictEntry.meanings" :key="idx" class="meaning-item">
              <span class="pos-badge">{{ m.partOfSpeech }}</span>
              <div class="defs-list">
                <div v-for="(def, dIdx) in m.definitions" :key="dIdx" class="def-entry">
                  <p class="def-desc">
                    {{ def.definition }}
                  </p>
                  <p v-if="def.example" class="def-example">
                    “{{ def.example }}”
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>

    <!-- ── AI 未配置提示引导弹窗 ── -->
    <Transition name="fade">
      <div v-if="showAiConfigDialog" class="modal-backdrop" @click="showAiConfigDialog = false">
        <div class="modal-dialog" @click.stop>
          <div class="modal-icon-wrap">
            <Bot :size="24" />
          </div>
          <h4 class="modal-title">
            {{ $t('translator.aiConfigTitle') }}
          </h4>
          <p class="modal-desc">
            {{ $t('translator.aiConfigDesc') }}
          </p>
          <div class="modal-actions">
            <button class="modal-cancel-btn" @click="showAiConfigDialog = false">
              {{ $t('common.cancel') }}
            </button>
            <button class="modal-primary-btn" @click="goToSettings">
              <SettingsIcon :size="13" />
              <span>{{ $t('translator.goToSettings') }}</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- ── 历史记录抽屉面板 ── -->
    <Transition name="drawer">
      <div v-if="showHistoryDrawer" class="history-drawer">
        <div class="drawer-header">
          <div class="drawer-title">
            <History :size="14" />
            <span>{{ $t('translator.history') }}</span>
          </div>
          <div class="drawer-actions">
            <button v-if="historyList.length" class="text-btn danger" @click="clearHistory">
              {{ $t('translator.clearHistory') }}
            </button>
            <button class="icon-action-btn" @click="showHistoryDrawer = false">
              <X :size="14" />
            </button>
          </div>
        </div>

        <div class="drawer-body">
          <div v-if="!historyList.length" class="history-empty">
            <span>{{ $t('translator.historyEmpty') }}</span>
          </div>
          <div v-for="h in historyList" :key="h.id" class="history-card" @click="restoreHistory(h)">
            <div class="h-src">
              {{ h.sourceText }}
            </div>
            <div class="h-res">
              {{ h.resultText }}
            </div>
            <div class="h-meta">
              <span class="h-engine">{{ h.engine }}</span>
              <span class="h-time">{{ new Date(h.timestamp).toLocaleTimeString() }}</span>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.translator-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 12px 14px;
  gap: 8px;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  box-sizing: border-box;
  position: relative;
  overflow: hidden;
}

/* 顶部操作条 */
.t-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-shrink: 0;
}

.lang-selector-group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.lang-select {
  padding: 5px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: 12px;
  color: var(--color-text-primary);
  background: var(--color-bg-secondary);
  cursor: pointer;
  outline: none;
  transition: all 0.15s ease;
}
.lang-select:focus {
  border-color: var(--color-accent);
}

.icon-action-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid transparent;
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.15s ease;
}
.icon-action-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-accent);
}
.icon-action-btn.active {
  background: var(--color-accent);
  color: #fff;
}

/* 引擎分段选项卡 */
.engine-segmented-control {
  display: flex;
  align-items: center;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 2px;
  gap: 2px;
}

.engine-tab {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  font-size: 11px;
  font-weight: 500;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s ease;
  position: relative;
}
.engine-tab.active {
  background: var(--color-bg-primary);
  color: var(--color-accent);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}
.engine-tab:hover:not(.active) {
  color: var(--color-text-primary);
}
.warn-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--color-warning, #f59e0b);
}

.top-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

/* AI 细化风格栏 */
.ai-style-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  flex-shrink: 0;
}
.style-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-text-tertiary);
  font-weight: 500;
}
.style-chips {
  display: flex;
  align-items: center;
  gap: 4px;
}
.chip-btn {
  padding: 2px 8px;
  font-size: 11px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: all 0.15s ease;
}
.chip-btn.active {
  background: var(--color-accent);
  color: #fff;
}
.chip-btn:hover:not(.active) {
  background: var(--color-bg-tertiary);
}

/* 快速语言胶囊条 */
.quick-lang-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  flex-shrink: 0;
}
.strip-label {
  color: var(--color-text-tertiary);
}
.strip-capsules {
  display: flex;
  align-items: center;
  gap: 4px;
}
.strip-capsule {
  padding: 2px 7px;
  font-size: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.15s;
}
.strip-capsule.active {
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: #fff;
}
.strip-capsule:hover:not(.active) {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

/* 主工作区卡片容器 */
.t-main-layout {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  overflow: hidden;
}

.t-card {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-bg-primary);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
  position: relative;
  overflow: hidden;
}

.input-card {
  flex: 1;
  min-height: 100px;
}
.result-card {
  flex: 1.2;
  min-height: 120px;
  background: var(--color-bg-secondary);
}

.t-textarea {
  flex: 1;
  width: 100%;
  border: none;
  background: transparent;
  padding: 10px 12px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--color-text-primary);
  resize: none;
  outline: none;
  box-sizing: border-box;
}
.t-textarea.result-area {
  font-size: 13px;
}

/* 卡片头部与底部 */
.t-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.badge-group {
  display: flex;
  align-items: center;
  gap: 8px;
}
.engine-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
  padding: 2px 7px;
  border-radius: var(--radius-sm);
}
.engine-badge.free {
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
}
.engine-badge.ai {
  background: rgba(139, 92, 246, 0.12);
  color: #8b5cf6;
}

.translating-indicator {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.header-tools {
  display: flex;
  align-items: center;
  gap: 6px;
}

.card-action-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  font-size: 11px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s ease;
}
.card-action-btn:hover:not(:disabled) {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.card-action-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.t-card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 10px;
  border-top: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
}
.footer-left {
  display: flex;
  align-items: center;
  gap: 6px;
}
.footer-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-text-secondary);
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 3px 6px;
  border-radius: var(--radius-sm);
}
.footer-btn:hover:not(:disabled) {
  background: var(--color-bg-tertiary);
  color: var(--color-accent);
}
.footer-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.footer-right {
  display: flex;
  align-items: center;
  gap: 6px;
}
.char-count {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.clear-text-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: none;
  background: var(--color-bg-tertiary);
  color: var(--color-text-tertiary);
  cursor: pointer;
}
.clear-text-btn:hover {
  color: var(--color-text-primary);
}

/* 对照模式两栏并排 */
.compare-grid {
  flex: 1.2;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  min-height: 0;
}
.compare-card {
  background: var(--color-bg-secondary);
}
.source-tag {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
}
.source-tag.free {
  color: #3b82f6;
}
.source-tag.ai {
  color: #8b5cf6;
}
.compare-content {
  flex: 1;
  padding: 8px 10px;
  overflow-y: auto;
}
.result-text {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
}

/* 词典内嵌展示 */
.dict-embedded-card {
  margin: 0 10px 10px;
  padding: 8px 12px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  max-height: 140px;
  overflow-y: auto;
}
.dict-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.dict-word-group {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.dict-word {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-accent);
}
.dict-phonetic {
  font-size: 11px;
  color: var(--color-text-tertiary);
  font-family: monospace;
}
.dict-audios {
  display: flex;
  align-items: center;
  gap: 4px;
}
.audio-pill {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  font-size: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  border-radius: 8px;
  color: var(--color-text-secondary);
  cursor: pointer;
}
.audio-pill:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.dict-meanings {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.meaning-item {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 11px;
}
.pos-badge {
  padding: 1px 4px;
  font-size: 9px;
  border-radius: 3px;
  background: rgba(16, 185, 129, 0.12);
  color: #10b981;
  font-weight: 600;
  flex-shrink: 0;
}
.defs-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.def-desc {
  margin: 0;
  color: var(--color-text-primary);
}
.def-example {
  margin: 0;
  color: var(--color-text-tertiary);
  font-style: italic;
}

/* 动效与通用微类 */
.pulse-icon {
  color: var(--color-accent);
  animation: pulse 1s ease-in-out infinite;
}
@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.text-success {
  color: var(--color-success, #10b981);
}

/* AI 引导弹窗 */
.modal-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 50;
}
.modal-dialog {
  width: 280px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 18px;
  text-align: center;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2);
}
.modal-icon-wrap {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(139, 92, 246, 0.12);
  color: #8b5cf6;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 10px;
}
.modal-title {
  margin: 0 0 6px;
  font-size: 14px;
  font-weight: 600;
}
.modal-desc {
  margin: 0 0 14px;
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.5;
}
.modal-actions {
  display: flex;
  gap: 8px;
}
.modal-cancel-btn {
  flex: 1;
  padding: 6px 12px;
  font-size: 12px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  border-radius: var(--radius-md);
  cursor: pointer;
}
.modal-primary-btn {
  flex: 1;
  padding: 6px 12px;
  font-size: 12px;
  border: none;
  background: var(--color-accent);
  color: #fff;
  border-radius: var(--radius-md);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

/* 历史记录抽屉 */
.history-drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 240px;
  background: var(--color-bg-primary);
  border-left: 1px solid var(--color-border);
  box-shadow: -4px 0 12px rgba(0, 0, 0, 0.1);
  display: flex;
  flex-direction: column;
  z-index: 40;
}
.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border);
}
.drawer-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
}
.drawer-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.text-btn {
  border: none;
  background: transparent;
  font-size: 11px;
  cursor: pointer;
}
.text-btn.danger {
  color: var(--color-danger, #ef4444);
}
.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.history-empty {
  padding: 20px;
  text-align: center;
  font-size: 12px;
  color: var(--color-text-tertiary);
}
.history-card {
  padding: 8px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.15s;
}
.history-card:hover {
  border-color: var(--color-accent);
}
.h-src {
  font-size: 12px;
  font-weight: 500;
  margin-bottom: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.h-res {
  font-size: 11px;
  color: var(--color-text-secondary);
  margin-bottom: 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.h-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 9px;
  color: var(--color-text-tertiary);
}

/* 抽屉过渡动画 */
.drawer-enter-active,
.drawer-leave-active {
  transition: transform 0.2s ease;
}
.drawer-enter-from,
.drawer-leave-to {
  transform: translateX(100%);
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
