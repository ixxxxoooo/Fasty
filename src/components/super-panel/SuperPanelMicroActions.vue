<!-- @author ixxxxoooo -->
<!-- 超级面板微动作胶囊区域（含二维码与内联结果卡片） -->
<script setup lang="ts">
import type { InlineActionResult } from '@/composables/super-panel/useSuperPanelActions';
import type { SmartPreview } from '@/services/tauri';
import {
  ArrowRightLeft,
  Bot,
  Copy,
  CornerDownLeft,
  ExternalLink,
  Languages,
  Loader2,
  QrCode,
  Settings,
  Sparkles,
} from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';

defineProps<{
  selectedText: string
  primaryPreview: SmartPreview | null
  targetLangLabel: string
  showQrCodeCard: boolean
  inlineAction: InlineActionResult | null
}>();

const emit = defineEmits<{
  runAiAction: [type: 'translate' | 'summarize' | 'polish' | 'explain']
  runTextTransform: [kind: 'upper' | 'lower' | 'camel' | 'snake' | 'cleanLines']
  toggleQrCode: []
  navigateToAiSettings: []
  openTranslator: []
  copy: [text: string]
  replaceOriginal: [text: string]
}>();

const { t } = useI18n();
</script>

<template>
  <!-- 快捷微动作胶囊栏 -->
  <div v-if="selectedText.trim().length > 0" class="sp-micro-actions">
    <button
      v-if="primaryPreview?.type !== 'Translation'"
      class="sp-micro-chip ai"
      @click="emit('runAiAction', 'translate')"
    >
      <Languages :size="12" />
      <span>{{ t('superPanel.action.translate', { target: targetLangLabel }) }}</span>
    </button>

    <button class="sp-micro-chip ai" @click="emit('runAiAction', 'summarize')">
      <Sparkles :size="12" />
      <span>{{ t('superPanel.action.aiSummarize') }}</span>
    </button>

    <button class="sp-micro-chip ai" @click="emit('runAiAction', 'polish')">
      <Bot :size="12" />
      <span>{{ t('superPanel.action.aiPolish') }}</span>
    </button>

    <button class="sp-micro-chip" :class="[{ active: showQrCodeCard }]" @click="emit('toggleQrCode')">
      <QrCode :size="12" />
      <span>{{ t('superPanel.action.showQrCode') }}</span>
    </button>

    <button class="sp-micro-chip" @click="emit('runTextTransform', 'upper')">
      <span>AA</span>
    </button>
    <button class="sp-micro-chip" @click="emit('runTextTransform', 'lower')">
      <span>aa</span>
    </button>
    <button class="sp-micro-chip" @click="emit('runTextTransform', 'camel')">
      <span>aB</span>
    </button>
    <button
      class="sp-micro-chip"
      :title="t('superPanel.action.removeNewlines')"
      @click="emit('runTextTransform', 'cleanLines')"
    >
      <ArrowRightLeft :size="12" />
    </button>
  </div>

  <!-- 二维码展示卡片 -->
  <div v-if="showQrCodeCard && selectedText" class="sp-qr-wrapper">
    <img
      :src="`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(selectedText)}`"
      alt="QR"
      class="sp-qr-img"
    >
  </div>

  <!-- 内联微动作执行与结果区 -->
  <div v-if="inlineAction" class="sp-inline-card">
    <div class="sp-inline-header">
      <div class="sp-inline-title-wrap">
        <Bot :size="13" class="sp-accent-color" />
        <span class="sp-inline-title">{{ inlineAction.title }}</span>
      </div>
      <div v-if="!inlineAction.isLoading" class="sp-inline-ops">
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
          <span>{{ t('superPanel.tools.translator') }}</span>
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
.sp-micro-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  overflow-x: auto;
  scrollbar-width: none;
}
.sp-micro-actions::-webkit-scrollbar {
  display: none;
}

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

.sp-qr-wrapper {
  display: flex;
  justify-content: center;
  padding: 10px;
  background: #ffffff;
  margin: 4px 10px;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}
.sp-qr-img {
  width: 140px;
  height: 140px;
  border-radius: 4px;
}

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
  transition:
    background 0.12s,
    color 0.12s;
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
  background: #ffffff;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 500;
  color: #1d1d1f;
  cursor: pointer;
  transition: all 0.12s;
  flex-shrink: 0;
}
.sp-pill-btn.primary {
  background: #007aff;
  color: #fff;
  border: none;
}
.sp-pill-btn.primary:hover {
  background: #0062cc;
}

.sp-accent-color {
  color: #007aff;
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
:root.dark .sp-micro-chip {
  background: rgba(44, 44, 46, 0.7);
  border-color: rgba(255, 255, 255, 0.1);
  color: #d1d1d6;
}
:root.dark .sp-micro-chip:hover {
  background: #3a3a3c;
  color: #0a84ff;
}
:root.dark .sp-inline-card {
  background: rgba(44, 44, 46, 0.6);
  border-color: rgba(255, 255, 255, 0.08);
}
:root.dark .sp-inline-body {
  color: #f5f5f7;
}
:root.dark .sp-mini-btn {
  background: rgba(255, 255, 255, 0.08);
  color: #98989d;
}
:root.dark .sp-pill-btn {
  background: #2c2c2e;
  border-color: rgba(255, 255, 255, 0.15);
  color: #f5f5f7;
}
:root.dark .sp-pill-btn.primary {
  background: #0a84ff;
  color: #fff;
}
</style>
