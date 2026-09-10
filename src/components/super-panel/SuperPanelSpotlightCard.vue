<!-- @author ixxxxoooo -->
<!-- 超级面板 Spotlight 智能预览卡片 -->
<script setup lang="ts">
import type { SmartPreview } from '@/services/tauri';
import {
  BookOpen,
  Braces,
  Calculator,
  Copy,
  ExternalLink,
  FileCode,
  FileText,
  FolderOpen,
  Globe,
  Key,
  Languages,
  Sparkles,
  Volume2,
} from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';

defineProps<{
  primaryPreview: SmartPreview | null
  selectedText: string
  displaySnippet: string
  targetLangLabel: string
}>();

const emit = defineEmits<{
  translate: []
  aiTranslate: []
  openTranslator: []
  openDictionary: [word: string]
  copy: [text: string]
}>();

const { t } = useI18n();

/** 简单的原生系统语音朗读（0延迟、零依赖） */
function speakWord(word: string) {
  if (typeof window === 'undefined' || !window.speechSynthesis)
    return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(word);
  utterance.lang = 'en-US';
  utterance.rate = 0.9;
  window.speechSynthesis.speak(utterance);
}
</script>

<template>
  <!-- 选中文本单行摘要提示：仅当无智能高光卡片时才显示 -->
  <div v-if="selectedText && !primaryPreview" class="sp-context-bar">
    <FileText :size="11" class="sp-snippet-icon" />
    <span class="sp-context-snippet" :title="selectedText">{{ displaySnippet }}</span>
  </div>

  <!-- 智能感知高光卡片 -->
  <div v-if="primaryPreview" class="sp-spotlight-card">
    <!-- 语言识别与翻译 -->
    <div v-if="primaryPreview.type === 'Translation'" class="sp-card-translation">
      <div class="sp-card-icon translation">
        <Languages :size="18" />
      </div>
      <div class="sp-card-info">
        <div class="sp-card-title-row">
          <span class="sp-card-title">
            {{
              primaryPreview.detected_lang === 'en'
                ? t('superPanel.preview.detectedEn')
                : t('superPanel.preview.detectedZh')
            }}
          </span>
          <span class="sp-lang-tag">{{ (primaryPreview.detected_lang || 'auto').toUpperCase() }}</span>
        </div>
        <span class="sp-card-sub text-truncate">{{ primaryPreview.source || selectedText }}</span>
      </div>
      <div class="sp-card-actions">
        <button class="sp-pill-btn primary" @click="emit('translate')">
          <Languages :size="12" />
          <span>{{ t('superPanel.action.translate', { target: targetLangLabel }) }}</span>
        </button>
        <button
          class="sp-pill-btn ai"
          :title="t('superPanel.action.aiTranslate', { target: targetLangLabel })"
          @click="emit('aiTranslate')"
        >
          <Sparkles :size="12" />
          <span>{{ t('superPanel.action.aiTranslateButton') }}</span>
        </button>
        <button class="sp-pill-btn" :title="t('superPanel.action.openInTranslator')" @click="emit('openTranslator')">
          <ExternalLink :size="12" />
        </button>
      </div>
    </div>

    <!-- 单词识别与词典快速释义 -->
    <div v-else-if="primaryPreview.type === 'Dictionary'" class="sp-card-dictionary">
      <div class="sp-card-icon dictionary">
        <BookOpen :size="18" />
      </div>
      <div class="sp-card-info">
        <div class="sp-card-title-row">
          <span class="sp-card-title">{{ primaryPreview.word }}</span>
          <span v-if="primaryPreview.phonetic" class="sp-phonetic-tag">/{{ primaryPreview.phonetic }}/</span>
          <button
            class="sp-voice-btn"
            :title="t('superPanel.action.speak')"
            @click.stop="speakWord(primaryPreview.word || selectedText)"
          >
            <Volume2 :size="12" />
          </button>
        </div>
        <span class="sp-card-sub text-truncate" :title="primaryPreview.definition">
          {{ primaryPreview.definition }}
        </span>
      </div>
      <div class="sp-card-actions">
        <button class="sp-pill-btn" :title="t('common.copy')" @click="emit('copy', primaryPreview.definition || '')">
          <Copy :size="12" />
        </button>
        <button
          class="sp-pill-btn ai"
          :title="t('superPanel.action.aiTranslate', { target: targetLangLabel })"
          @click="emit('aiTranslate')"
        >
          <Sparkles :size="12" />
        </button>
        <button
          class="sp-pill-btn"
          :title="t('superPanel.action.openInDictionary')"
          @click="emit('openDictionary', primaryPreview.word || selectedText)"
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
      <button class="sp-pill-btn" @click="emit('copy', primaryPreview.hex!)">
        <Copy :size="12" /> {{ t('common.copy') }}
      </button>
    </div>

    <!-- 数学计算 -->
    <div v-else-if="primaryPreview.type === 'MathExpr'" class="sp-card-math">
      <div class="sp-card-icon">
        <Calculator :size="18" />
      </div>
      <div class="sp-card-info">
        <span class="sp-math-expr">{{ primaryPreview.expr }} =</span>
        <span class="sp-math-result">{{ primaryPreview.result }}</span>
      </div>
      <button class="sp-pill-btn primary" @click="emit('copy', String(primaryPreview.result!))">
        <Copy :size="12" /> {{ t('common.copy') }}
      </button>
    </div>

    <!-- 本地文件路径 -->
    <div v-else-if="primaryPreview.type === 'FilePath'" class="sp-card-file">
      <div class="sp-card-icon">
        <FolderOpen :size="18" />
      </div>
      <div class="sp-card-info">
        <span class="sp-card-title">{{ primaryPreview.file_name }}</span>
        <span class="sp-card-sub">{{ primaryPreview.path }}</span>
      </div>
      <span class="sp-status-tag" :class="[primaryPreview.exists ? 'success' : 'warn']">
        {{ primaryPreview.exists ? t('superPanel.preview.exists') : t('superPanel.preview.notExists') }}
      </span>
    </div>

    <!-- Finder 选中项 -->
    <div v-else-if="primaryPreview.type === 'FinderSelection'" class="sp-card-finder">
      <div class="sp-card-icon">
        <FolderOpen :size="18" />
      </div>
      <div class="sp-card-info">
        <span class="sp-card-title">{{ primaryPreview.summary }}</span>
        <span class="sp-card-sub">{{ primaryPreview.paths?.[0] }}</span>
      </div>
    </div>

    <!-- Base64 解码明文 -->
    <div v-else-if="primaryPreview.type === 'Base64'" class="sp-card-code">
      <div class="sp-card-icon">
        <FileCode :size="18" />
      </div>
      <div class="sp-card-info">
        <span class="sp-card-title">Base64 {{ t('common.preview', '预览') }}</span>
        <span class="sp-card-sub text-truncate">{{ primaryPreview.decoded }}</span>
      </div>
      <button class="sp-pill-btn" @click="emit('copy', primaryPreview.decoded!)">
        <Copy :size="12" />
      </button>
    </div>

    <!-- JSON 格式化预览 -->
    <div v-else-if="primaryPreview.type === 'Json'" class="sp-card-json">
      <div class="sp-card-icon json">
        <Braces :size="18" />
      </div>
      <div class="sp-card-info">
        <div class="sp-card-title-row">
          <span class="sp-card-title">{{ t('superPanel.preview.json') }}</span>
          <span v-if="primaryPreview.line_count" class="sp-lang-tag json">
            {{ primaryPreview.line_count }} {{ t('superPanel.preview.lines') }}
          </span>
        </div>
        <pre class="sp-card-json-preview" :title="primaryPreview.formatted">{{ primaryPreview.formatted }}</pre>
      </div>
      <div class="sp-card-actions">
        <button
          class="sp-pill-btn"
          :title="t('superPanel.action.copyFormattedJson')"
          @click="emit('copy', primaryPreview.formatted || '')"
        >
          <Copy :size="12" />
        </button>
      </div>
    </div>

    <!-- JWT Token -->
    <div v-else-if="primaryPreview.type === 'Jwt'" class="sp-card-jwt">
      <div class="sp-card-icon">
        <Key :size="18" />
      </div>
      <div class="sp-card-info">
        <span class="sp-card-title">JWT Payload</span>
        <span class="sp-card-sub text-truncate">{{ primaryPreview.payload }}</span>
      </div>
      <span
        v-if="primaryPreview.expired !== undefined"
        class="sp-status-tag"
        :class="[primaryPreview.expired ? 'warn' : 'success']"
      >
        {{ primaryPreview.expired ? t('superPanel.preview.expired') : t('superPanel.preview.valid') }}
      </span>
    </div>

    <!-- 默认 URL / 邮箱 / 时间戳（排除 Json，避免把格式化 JSON 整段塞进标题） -->
    <div
      v-else-if="
        primaryPreview.type !== 'Json'
          && (primaryPreview.url || primaryPreview.formatted || primaryPreview.email || primaryPreview.ip)
      "
      class="sp-card-generic"
    >
      <div class="sp-card-icon">
        <Globe :size="16" />
      </div>
      <div class="sp-card-info">
        <span class="sp-card-title">{{
          primaryPreview.url || primaryPreview.formatted || primaryPreview.email || primaryPreview.ip
        }}</span>
        <span class="sp-card-sub">{{
          primaryPreview.domain || primaryPreview.relative || primaryPreview.version
        }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './SuperPanelSpotlightCard.css';
</style>

<style>
@import './SuperPanelSpotlightCard.theme.css';
</style>
