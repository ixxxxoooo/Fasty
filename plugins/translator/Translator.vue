<!-- @author ixxxxoooo -->
<!-- 翻译助手 — 中英文互译，自动检测源语言 -->
<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, inject, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { invoke } from '@tauri-apps/api/core';
import { Copy, Check, ArrowLeftRight, Loader2, Trash2, Volume2, VolumeX, Bot, Globe } from 'lucide-vue-next';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const pluginData = inject<Record<string, string>>('pluginData', {});

const input = ref('');
const result = ref('');
const sourceLang = ref('auto');
const targetLang = ref('en');
const isTranslating = ref(false);
const copiedField = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;
let translateTimer: ReturnType<typeof setTimeout> | null = null;

/** TTS 朗读状态 */
const isSpeaking = ref(false);
const speakingField = ref<'input' | 'result' | null>(null);

/** 翻译引擎：'free' 免费 API | 'ai' AI 翻译 */
const engine = ref<'free' | 'ai'>('free');
/** AI 是否可用 */
const aiAvailable = ref(false);

const languages = computed(() => [
  { code: 'auto', label: t('translator.autoDetect') },
  { code: 'zh-CN', label: t('translator.languages.zhCN') },
  { code: 'en', label: t('translator.languages.en') },
  { code: 'ja', label: t('translator.languages.ja') },
  { code: 'ko', label: t('translator.languages.ko') },
  { code: 'fr', label: t('translator.languages.fr') },
  { code: 'de', label: t('translator.languages.de') },
  { code: 'es', label: t('translator.languages.es') },
  { code: 'ru', label: t('translator.languages.ru') },
]);

/** 检测是否包含中文字符 */
function hasChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

/** 自动推断目标语言 */
const effectiveTarget = computed(() => {
  if (sourceLang.value === 'auto') {
    return hasChinese(input.value) ? 'en' : 'zh-CN';
  }
  return targetLang.value;
});

const effectiveSource = computed(() => {
  if (sourceLang.value === 'auto') {
    return hasChinese(input.value) ? 'zh-CN' : 'en';
  }
  return sourceLang.value;
});

watch(input, (v) => {
  pluginData.content = v;
  if (translateTimer) clearTimeout(translateTimer);
  if (!v.trim()) { result.value = ''; return; }
  translateTimer = setTimeout(() => void doTranslate(), 500);
});

// 切换引擎时重新翻译
watch(engine, () => {
  if (input.value.trim()) void doTranslate();
});

async function doTranslate() {
  const text = input.value.trim();
  if (!text) return;
  isTranslating.value = true;
  try {
    if (engine.value === 'ai') {
      // 使用 AI 翻译
      const translated = await doAiTranslate(text);
      result.value = translated;
    } else {
      // 使用免费翻译 API
      const translated = await invoke<string>('translate_text', {
        text,
        from: effectiveSource.value,
        to: effectiveTarget.value,
      });
      result.value = translated;
    }
  } catch (e) {
    logger.error('translator', '翻译失败', e);
    result.value = t('translator.translateFailed', { error: String(e) });
  } finally {
    isTranslating.value = false;
  }
}

/**
 * 使用系统 AI 进行翻译
 * 调用底层 ai_chat 命令，使用用户在设置中配置的 AI 模型
 */
async function doAiTranslate(text: string): Promise<string> {
  const langNames: Record<string, string> = {
    'auto': '', 'zh-CN': 'Chinese', 'en': 'English',
    'ja': 'Japanese', 'ko': 'Korean', 'fr': 'French',
    'de': 'German', 'es': 'Spanish', 'ru': 'Russian',
  };
  const targetName = langNames[effectiveTarget.value] || effectiveTarget.value;

  const reply = await invoke<{ role: string; content: string | null }>('ai_chat', {
    messages: [
      {
        role: 'system',
        content: `You are a professional translator. Translate the following text to ${targetName}. Only output the translation result, nothing else. Do not add any explanations, notes, or formatting.`,
      },
      { role: 'user', content: text },
    ],
  });

  if (reply?.content) {
    return reply.content;
  }
  throw new Error('AI 返回为空');
}

/** 检查 AI 是否可用 */
async function checkAiAvailability() {
  try {
    const config = await invoke<{ provider?: string; api_key?: string }>('ai_get_config');
    aiAvailable.value = !!(config?.provider && config?.api_key);
  } catch {
    aiAvailable.value = false;
  }
}

function swapLangs() {
  const temp = input.value;
  input.value = result.value;
  result.value = temp;
  if (sourceLang.value !== 'auto') {
    const tmpLang = sourceLang.value;
    sourceLang.value = targetLang.value;
    targetLang.value = tmpLang;
  }
}

function copyText(text: string, field: string) {
  fasty.clipboard.write(text);
  copiedField.value = field;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

/** TTS 朗读文本 */
async function speakText(text: string, field: 'input' | 'result') {
  if (!text.trim()) return;
  if (isSpeaking.value) {
    await fasty.tts.stop();
    isSpeaking.value = false;
    speakingField.value = null;
    return;
  }
  try {
    isSpeaking.value = true;
    speakingField.value = field;
    await fasty.tts.speak(text);
  } catch (e) {
    logger.error('translator', 'TTS 朗读失败', e);
  } finally {
    isSpeaking.value = false;
    speakingField.value = null;
  }
}

onMounted(() => {
  if (pluginData.content) input.value = pluginData.content;
  // 检查 AI 是否可用
  void checkAiAvailability();
});

onUnmounted(async () => {
  if (isSpeaking.value) {
    await fasty.tts.stop().catch(() => {});
  }
});
</script>

<template>
  <div class="translator">
    <div class="lang-bar">
      <select v-model="sourceLang" class="lang-select">
        <option v-for="l in languages" :key="l.code" :value="l.code">{{ l.label }}</option>
      </select>
      <button class="swap-btn" @click="swapLangs"><ArrowLeftRight :size="14" /></button>
      <select v-model="targetLang" class="lang-select">
        <option v-for="l in languages.filter(l => l.code !== 'auto')" :key="l.code" :value="l.code">{{ l.label }}</option>
      </select>
      <div class="lang-spacer" />
      <!-- 引擎切换 -->
      <div class="engine-toggle">
        <button
          :class="['engine-btn', { active: engine === 'free' }]"
          @click="engine = 'free'"
          :title="$t('translator.engineFree', '免费翻译')"
        >
          <Globe :size="12" />
        </button>
        <button
          :class="['engine-btn', { active: engine === 'ai', disabled: !aiAvailable }]"
          @click="aiAvailable && (engine = 'ai')"
          :title="aiAvailable ? $t('translator.engineAi', 'AI 翻译') : $t('translator.aiNotConfigured', '请先在设置中配置 AI')"
        >
          <Bot :size="12" />
        </button>
      </div>
      <button class="tool-btn" @click="input = ''; result = ''" :title="$t('common.clear')"><Trash2 :size="14" /></button>
    </div>

    <div class="panels">
      <div class="panel">
        <div class="panel-header">
          <button class="speak-btn" @click="speakText(input, 'input')" :disabled="!input.trim()" :title="$t('translator.speak') ?? '朗读'">
            <VolumeX v-if="speakingField === 'input'" :size="12" class="speaking" />
            <Volume2 v-else :size="12" />
          </button>
          <div class="panel-spacer" />
        </div>
        <textarea v-model="input" class="panel-textarea" :placeholder="$t('translator.inputPlaceholder')" />
      </div>
      <div class="panel">
        <div class="panel-header">
          <span v-if="isTranslating" class="translating"><Loader2 :size="12" class="spin" /> {{ $t('translator.translating') }}</span>
          <span v-else-if="result && engine === 'ai'" class="engine-label"><Bot :size="10" /> AI</span>
          <button class="speak-btn" @click="speakText(result, 'result')" :disabled="!result.trim()" :title="$t('translator.speak') ?? '朗读'">
            <VolumeX v-if="speakingField === 'result'" :size="12" class="speaking" />
            <Volume2 v-else :size="12" />
          </button>
          <div class="panel-spacer" />
          <button class="copy-btn" @click="copyText(result, 'result')" :disabled="!result">
            <Check v-if="copiedField === 'result'" :size="12" class="copied" />
            <Copy v-else :size="12" />
            {{ $t('translator.copy') }}
          </button>
        </div>
        <textarea :value="result" class="panel-textarea result" readonly :placeholder="$t('translator.resultPlaceholder')" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.translator { display:flex; flex-direction:column; height:100%; padding:12px; gap:10px; }
.lang-bar { display:flex; align-items:center; gap:8px; flex-shrink:0; }
.lang-select { padding:5px 10px; border:1px solid var(--color-border); border-radius:var(--radius-md); font-size:12px; color:var(--color-text-primary); background:var(--color-bg-primary); cursor:pointer; outline:none; }
.lang-select:focus { border-color:var(--color-accent); }
.swap-btn { display:flex; align-items:center; justify-content:center; width:28px; height:28px; border:none; background:var(--color-bg-secondary); color:var(--color-text-secondary); border-radius:var(--radius-md); cursor:pointer; }
.swap-btn:hover { background:var(--color-bg-tertiary); color:var(--color-accent); }
.lang-spacer { flex:1; }
.engine-toggle { display:flex; align-items:center; background:var(--color-bg-secondary); border-radius:var(--radius-md); padding:2px; gap:1px; }
.engine-btn { display:flex; align-items:center; justify-content:center; width:26px; height:24px; border:none; background:transparent; color:var(--color-text-tertiary); border-radius:var(--radius-sm); cursor:pointer; transition:all 0.15s; }
.engine-btn.active { background:var(--color-bg-primary); color:var(--color-accent); box-shadow:0 1px 2px rgba(0,0,0,0.06); }
.engine-btn.disabled { opacity:0.35; cursor:not-allowed; }
.engine-btn:hover:not(.disabled):not(.active) { color:var(--color-text-secondary); }
.engine-label { display:flex; align-items:center; gap:3px; font-size:10px; color:var(--color-accent); font-weight:500; }
.tool-btn { display:flex; align-items:center; justify-content:center; width:28px; height:28px; border:none; background:transparent; color:var(--color-text-tertiary); border-radius:var(--radius-sm); cursor:pointer; }
.tool-btn:hover { background:var(--color-bg-tertiary); color:var(--color-text-primary); }
.panels { flex:1; display:flex; flex-direction:column; gap:8px; overflow:hidden; }
.panel { flex:1; display:flex; flex-direction:column; min-height:0; }
.panel-header { display:flex; align-items:center; margin-bottom:4px; }
.panel-spacer { flex:1; }
.panel-textarea { flex:1; border:1px solid var(--color-border); border-radius:var(--radius-md); padding:10px 12px; font-size:13px; line-height:1.6; color:var(--color-text-primary); background:var(--color-bg-primary); resize:none; outline:none; }
.panel-textarea:focus { border-color:var(--color-accent); }
.panel-textarea.result { background:var(--color-bg-secondary); }
.copy-btn { display:flex; align-items:center; gap:4px; padding:3px 8px; border:none; background:transparent; color:var(--color-text-tertiary); font-size:11px; border-radius:var(--radius-sm); cursor:pointer; }
.copy-btn:hover { background:var(--color-bg-tertiary); }
.speak-btn { display:flex; align-items:center; gap:4px; padding:3px 8px; border:none; background:transparent; color:var(--color-text-tertiary); font-size:11px; border-radius:var(--radius-sm); cursor:pointer; }
.speak-btn:hover:not(:disabled) { background:var(--color-bg-tertiary); color:var(--color-accent); }
.speak-btn:disabled { opacity:0.3; cursor:not-allowed; }
.speaking { color:var(--color-accent); animation:pulse 1s ease-in-out infinite; }
@keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:0.4; } }
.translating { display:flex; align-items:center; gap:4px; font-size:11px; color:var(--color-text-tertiary); }
.copied { color:var(--color-success); }
.spin { animation:spin 1s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }
</style>
