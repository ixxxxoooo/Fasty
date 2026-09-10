<!-- @author ixxxxoooo -->
<!-- 超级面板内联操作结果卡片（翻译/AI操作结果与快速互切） -->
<script setup lang="ts">
import type { InlineActionResult } from '@/composables/super-panel/useSuperPanelActions';
import { Bot, Copy, CornerDownLeft, ExternalLink, Languages, Loader2, Settings, Sparkles } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';

defineProps<{
  inlineAction: InlineActionResult | null
}>();

const emit = defineEmits<{
  switchTranslateEngine: [engine: 'quick' | 'ai']
  navigateToAiSettings: []
  openTranslator: []
  copy: [text: string]
  replaceOriginal: [text: string]
}>();

const { t } = useI18n();
</script>

<template>
  <!-- 内联操作执行与结果区 -->
  <div v-if="inlineAction" class="sp-inline-card">
    <div class="sp-inline-header">
      <div class="sp-inline-title-wrap">
        <Sparkles v-if="inlineAction.engine === 'ai'" :size="13" class="sp-ai-color" />
        <Languages v-else-if="inlineAction.type === 'translate'" :size="13" class="sp-accent-color" />
        <Bot v-else :size="13" class="sp-accent-color" />
        <span class="sp-inline-title" :class="{ 'sp-ai-title': inlineAction.engine === 'ai' }">
          {{ inlineAction.title }}
        </span>
      </div>
      <div v-if="!inlineAction.isLoading" class="sp-inline-ops">
        <!-- 翻译引擎互切按钮 -->
        <template v-if="inlineAction.type === 'translate' && !inlineAction.showAiConfigBtn">
          <button
            v-if="inlineAction.engine === 'quick'"
            class="sp-mini-btn ai-switch"
            :title="t('superPanel.action.switchToAi')"
            @click="emit('switchTranslateEngine', 'ai')"
          >
            <Sparkles :size="11" />
            <span>{{ t('superPanel.action.switchToAi') }}</span>
          </button>
          <button
            v-else-if="inlineAction.engine === 'ai'"
            class="sp-mini-btn"
            :title="t('superPanel.action.switchToQuick')"
            @click="emit('switchTranslateEngine', 'quick')"
          >
            <Languages :size="11" />
            <span>{{ t('superPanel.action.switchToQuick') }}</span>
          </button>
        </template>

        <button
          v-if="inlineAction.showAiConfigBtn"
          class="sp-mini-btn highlight"
          :title="t('superPanel.action.goToAiConfig')"
          @click="emit('navigateToAiSettings')"
        >
          <Settings :size="12" />
          <span>{{ t('superPanel.action.goToAiConfig') }}</span>
        </button>
        <button
          v-if="inlineAction.type === 'translate'"
          class="sp-mini-btn"
          :title="t('superPanel.action.openInTranslator')"
          @click="emit('openTranslator')"
        >
          <ExternalLink :size="12" />
          <span>{{ t('superPanel.action.openTranslatorBrief') }}</span>
        </button>
        <button
          v-if="!inlineAction.showAiConfigBtn"
          class="sp-mini-btn"
          :title="t('common.copy')"
          @click="emit('copy', inlineAction.content)"
        >
          <Copy :size="12" />
          <span>{{ t('common.copy') }}</span>
        </button>
        <button
          v-if="!inlineAction.showAiConfigBtn"
          class="sp-mini-btn highlight"
          :title="t('superPanel.replaceHint')"
          @click="emit('replaceOriginal', inlineAction.content)"
        >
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
        <button class="sp-pill-btn primary" @click="emit('navigateToAiSettings')">
          <Settings :size="13" />
          <span>{{ t('superPanel.action.goToAiConfig') }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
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
  gap: 8px;
}
.sp-inline-title-wrap {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.sp-inline-title {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  color: var(--color-accent);
  letter-spacing: 0.3px;
  white-space: nowrap;
}
.sp-inline-title.sp-ai-title {
  color: #8b5cf6;
}
.sp-inline-ops {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: nowrap;
  flex-shrink: 0;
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
  white-space: nowrap;
  flex-shrink: 0;
  line-height: 1.4;
  transition:
    background 0.12s,
    color 0.12s;
}
.sp-mini-btn:hover {
  background: rgba(0, 0, 0, 0.08);
  color: var(--color-text-primary);
}
.sp-mini-btn.highlight {
  background: rgba(0, 122, 255, 0.1);
  color: var(--color-accent);
  font-weight: 600;
}
.sp-mini-btn.highlight:hover {
  background: var(--color-accent);
  color: var(--color-on-accent);
}
.sp-mini-btn.ai-switch {
  background: rgba(139, 92, 246, 0.12);
  color: #8b5cf6;
  font-weight: 500;
}
.sp-mini-btn.ai-switch:hover {
  background: #8b5cf6;
  color: var(--color-on-accent);
}
.sp-inline-loading {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--color-text-muted);
  padding: 4px 0;
}
.sp-inline-body {
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--color-text-primary);
  word-break: break-word;
  user-select: text;
  max-height: 120px;
  overflow-y: auto;
}
.sp-inline-action-row {
  display: flex;
  align-items: center;
  margin-top: 8px;
}

.sp-pill-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border: 0.5px solid rgba(0, 0, 0, 0.1);
  background: var(--color-bg-primary);
  border-radius: 6px;
  font-size: 11px;
  font-weight: 500;
  color: var(--color-text-primary);
  cursor: pointer;
  transition: all 0.12s;
  flex-shrink: 0;
}
.sp-pill-btn.primary {
  background: var(--color-accent);
  color: var(--color-on-accent);
  border: none;
}
.sp-pill-btn.primary:hover {
  background: var(--color-accent-hover);
}

.sp-accent-color {
  color: var(--color-accent);
}
.sp-ai-color {
  color: #8b5cf6;
}
.sp-spin {
  animation: sp-rotate 1s linear infinite;
}
@keyframes sp-rotate {
  to {
    transform: rotate(360deg);
  }
}
</style>

<style>
:root.dark .sp-inline-card {
  background: rgba(44, 44, 46, 0.6);
  border-color: rgba(255, 255, 255, 0.08);
}
:root.dark .sp-mini-btn {
  background: rgba(255, 255, 255, 0.08);
  color: var(--color-text-secondary);
}
:root.dark .sp-mini-btn.ai-switch {
  background: rgba(167, 139, 250, 0.18);
  color: #c4b5fd;
}
:root.dark .sp-mini-btn.ai-switch:hover {
  background: #8b5cf6;
  color: var(--color-on-accent);
}
:root.dark .sp-pill-btn {
  background: var(--color-bg-secondary);
  border-color: rgba(255, 255, 255, 0.15);
}
</style>
