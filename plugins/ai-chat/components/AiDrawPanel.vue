<!-- @author ixxxxoooo -->
<!-- AI 助手 — 绘画面板 -->
<script setup lang="ts">
import type { AiChatData, AiDrawRecord } from '../aiChatStore';
import { convertFileSrc } from '@tauri-apps/api/core';
import { Check, Copy, FolderOpen, Image as ImageIcon, Loader2, Palette, Sparkles, Trash2 } from 'lucide-vue-next';
import { computed, onUnmounted, ref } from 'vue';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { addDrawRecord, generateId, removeDrawRecord } from '../aiChatStore';

const props = defineProps<{
  data: AiChatData
  selectedImageId: string | null
  aiEnabled: boolean
}>();

const emit = defineEmits<{
  'update:selectedImageId': [id: string | null]
}>();

const DRAW_SIZES = ['1024x1024', '1024x1792', '1792x1024'] as const;

const drawInput = ref('');
const isGenerating = ref(false);
let copyPromptTimer: ReturnType<typeof setTimeout> | null = null;
const drawError = ref('');
const selectedSize = ref('1024x1024');
const copiedPromptId = ref<string | null>(null);

/** 尺寸下拉选项（预计算，避免模板内 .map()） */
const drawSizeOptions = computed(() => DRAW_SIZES.map(s => ({ value: s, label: s })));

const drawRecords = computed<AiDrawRecord[]>(() => props.data.drawRecords);

const selectedImage = computed<AiDrawRecord | null>(() => {
  if (!props.selectedImageId)
    return null;
  return drawRecords.value.find(r => r.id === props.selectedImageId) ?? null;
});

function assetUrl(path: string): string {
  return convertFileSrc(path);
}

/** 输入框自动增高 */
function autoResize(e: Event) {
  const el = e.target as HTMLTextAreaElement;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
}

/** 绘画输入 Enter 生成 */
function handleDrawKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    void generateImage();
  }
}

/** 生成图片 */
async function generateImage() {
  const prompt = drawInput.value.trim();
  if (!prompt || isGenerating.value || !props.aiEnabled)
    return;
  isGenerating.value = true;
  drawError.value = '';
  try {
    const res = await fasty.ai.imageGenerate(prompt, selectedSize.value);
    const record: AiDrawRecord = {
      id: generateId(),
      prompt,
      path: res.path,
      size: res.size || selectedSize.value,
      createdAt: Date.now(),
    };
    addDrawRecord(props.data, record);
    emit('update:selectedImageId', record.id);
    drawInput.value = '';
  }
  catch (e: unknown) {
    logger.error('ai-chat', 'AI 绘画生成失败', e);
    drawError.value = e instanceof Error ? e.message : String(e);
  }
  finally {
    isGenerating.value = false;
  }
}

/** 删除绘画记录 */
async function deleteImage(record: AiDrawRecord) {
  removeDrawRecord(props.data, record.id);
  if (props.selectedImageId === record.id) {
    emit('update:selectedImageId', drawRecords.value[0]?.id ?? null);
  }
  try {
    await fasty.fs.delete(record.path);
  }
  catch (e: unknown) {
    logger.debug('ai-chat', '删除绘画文件失败（文件可能已不存在）', e);
  }
}

/** 复制绘画提示词 */
async function copyPrompt(record: AiDrawRecord) {
  try {
    await fasty.clipboard.write(record.prompt);
    copiedPromptId.value = record.id;
    if (copyPromptTimer)
      clearTimeout(copyPromptTimer);
    copyPromptTimer = setTimeout(() => {
      copiedPromptId.value = null;
    }, 1500);
  }
  catch (e: unknown) {
    logger.warn('ai-chat', '复制绘画提示词失败', e);
  }
}

onUnmounted(() => {
  if (copyPromptTimer)
    clearTimeout(copyPromptTimer);
});

/** 在 Finder 中显示图片 */
async function openInFolder(record: AiDrawRecord) {
  try {
    await fasty.shellShowInFolder(record.path);
  }
  catch (e) {
    logger.error('ai-chat', '打开所在文件夹失败', e);
  }
}
</script>

<template>
  <div class="draw-panel">
    <header class="main-header">
      <div class="header-title-wrap">
        <Palette :size="15" class="header-title-icon" />
        <span class="header-title">{{ $t('aiChat.draw.title') }}</span>
      </div>
      <div class="header-actions">
        <div class="size-picker">
          <AppSelect v-model="selectedSize" :options="drawSizeOptions" size="sm" :title="$t('aiChat.draw.sizeLabel')" />
        </div>
      </div>
    </header>

    <div class="draw-stage">
      <div v-if="selectedImage" class="draw-preview">
        <div class="draw-preview-img-wrap">
          <img :src="assetUrl(selectedImage.path)" class="draw-preview-img" alt="">
        </div>
        <div class="draw-preview-meta">
          <span class="draw-preview-prompt">{{ selectedImage.prompt }}</span>
          <div class="draw-preview-actions">
            <button class="msg-action-btn" @click="copyPrompt(selectedImage)">
              <Check v-if="copiedPromptId === selectedImage.id" :size="12" class="copied-icon" />
              <Copy v-else :size="12" />
            </button>
            <button class="msg-action-btn" :title="$t('aiChat.draw.openInFolder')" @click="openInFolder(selectedImage)">
              <FolderOpen :size="12" />
            </button>
            <button class="msg-action-btn danger" :title="$t('aiChat.draw.delete')" @click="deleteImage(selectedImage)">
              <Trash2 :size="12" />
            </button>
          </div>
        </div>
      </div>
      <div v-else-if="isGenerating" class="draw-empty">
        <Loader2 :size="26" class="draw-loading-spin" />
        <p class="empty-text">
          {{ $t('aiChat.draw.generating') }}
        </p>
      </div>
      <div v-else class="draw-empty">
        <ImageIcon :size="30" class="empty-icon" />
        <p class="empty-text">
          {{ $t('aiChat.draw.emptyHint') }}
        </p>
        <p class="empty-sub">
          {{ $t('aiChat.draw.emptySubHint') }}
        </p>
      </div>
      <div v-if="drawError" class="draw-error">
        <span>⚠️ {{ drawError }}</span>
      </div>
    </div>

    <div class="chat-input-area">
      <div class="input-wrap">
        <textarea
          v-model="drawInput"
          class="chat-input"
          :placeholder="$t('aiChat.draw.placeholder')"
          rows="1"
          :disabled="!aiEnabled"
          @keydown="handleDrawKeydown"
          @input="autoResize($event)"
        />
        <div class="input-actions">
          <button
            class="send-btn"
            :disabled="!drawInput.trim() || isGenerating || !aiEnabled"
            :title="$t('aiChat.draw.generate')"
            @click="generateImage"
          >
            <Loader2 v-if="isGenerating" :size="15" class="reasoning-spin" />
            <Sparkles v-else :size="15" />
          </button>
        </div>
      </div>
      <div class="input-hint">
        <span class="shortcut-hint">{{ $t('aiChat.draw.sizeLabel') }}: {{ selectedSize }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './AiDrawPanel.css';
</style>
