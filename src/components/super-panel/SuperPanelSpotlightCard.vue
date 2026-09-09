<!-- @author ixxxxoooo -->
<!-- 超级面板 Spotlight 智能预览卡片 -->
<script setup lang="ts">
import type { SmartPreview } from '@/services/tauri';
import {
  BookOpen,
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

    <!-- 默认 URL / 邮箱 / 时间戳 -->
    <div
      v-else-if="primaryPreview.url || primaryPreview.formatted || primaryPreview.email || primaryPreview.ip"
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
.sp-card-dictionary,
.sp-card-generic {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sp-card-icon.translation {
  background: rgba(88, 86, 214, 0.1);
  color: #5856d6;
}

.sp-card-icon.dictionary {
  background: rgba(16, 185, 129, 0.1);
  color: #10b981;
}

.sp-phonetic-tag {
  font-size: 11px;
  color: #86868b;
  font-style: normal;
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', 'Arial Unicode MS', sans-serif;
  letter-spacing: 0.2px;
}

.sp-voice-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  border: none;
  background: rgba(0, 0, 0, 0.05);
  color: #6e6e73;
  cursor: pointer;
  padding: 0;
  transition: all 0.12s;
}

.sp-voice-btn:hover {
  background: rgba(0, 122, 255, 0.15);
  color: #007aff;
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
  font-family:
    'SF Pro Display',
    -apple-system,
    sans-serif;
}

.sp-pill-btn {
  display: flex;
  align-items: center;
  justify-content: center;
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
.sp-pill-btn.ai {
  background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
  color: #fff;
  border: none;
}
.sp-pill-btn.ai:hover {
  opacity: 0.92;
  box-shadow: 0 2px 6px rgba(139, 92, 246, 0.35);
}
:root.dark .sp-pill-btn.ai {
  background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
  color: #fff;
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
</style>

<style>
:root.dark .sp-context-snippet,
:root.dark .sp-card-sub,
:root.dark .sp-math-expr {
  color: #98989d;
}
:root.dark .sp-card-title {
  color: #f5f5f7;
}
:root.dark .sp-spotlight-card {
  background: rgba(44, 44, 46, 0.6);
  border-color: rgba(255, 255, 255, 0.08);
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
:root.dark .sp-card-icon.translation {
  background: rgba(94, 92, 230, 0.2);
  color: #5e5ce6;
}
:root.dark .sp-card-icon.dictionary {
  background: rgba(16, 185, 129, 0.2);
  color: #34d399;
}
:root.dark .sp-phonetic-tag {
  color: #98989d;
}
:root.dark .sp-voice-btn {
  background: rgba(255, 255, 255, 0.1);
  color: #a1a1a6;
}
:root.dark .sp-voice-btn:hover {
  background: rgba(10, 132, 255, 0.25);
  color: #0a84ff;
}
:root.dark .sp-lang-tag {
  background: rgba(94, 92, 230, 0.25);
  color: #a39cf4;
}
</style>
