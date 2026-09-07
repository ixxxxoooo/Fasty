<!-- @author ixxxxoooo -->
<!-- AI 助手 — 绘画面板 -->
<script setup lang="ts">
import type { AiChatData, AiDrawRecord } from '../aiChatStore';
import { convertFileSrc } from '@tauri-apps/api/core';
import { Check, Copy, FolderOpen, Image as ImageIcon, Loader2, Palette, Sparkles, Trash2 } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty } from '@/services/fasty-api';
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
const drawError = ref('');
const selectedSize = ref('1024x1024');
const copiedPromptId = ref<string | null>(null);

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
  catch (e) {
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
  catch {
    // 文件可能已不存在，忽略
  }
}

/** 复制绘画提示词 */
async function copyPrompt(record: AiDrawRecord) {
  try {
    await fasty.clipboard.write(record.prompt);
    copiedPromptId.value = record.id;
    setTimeout(() => {
      copiedPromptId.value = null;
    }, 1500);
  }
  catch {
    // 忽略
  }
}

/** 在 Finder 中显示图片 */
async function openInFolder(record: AiDrawRecord) {
  try {
    await fasty.shellShowInFolder(record.path);
  }
  catch (e) {
    console.error('打开所在文件夹失败:', e);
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
          <AppSelect
            v-model="selectedSize"
            :options="DRAW_SIZES.map((s) => ({ value: s, label: s }))"
            size="sm"
            :title="$t('aiChat.draw.sizeLabel')"
          />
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
.draw-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.main-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}

.header-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.header-title-icon {
  color: var(--color-accent);
}

.header-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.draw-stage {
  flex: 1;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  position: relative;
  min-height: 0;
}

.draw-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 40px 20px;
  text-align: center;
}

.empty-icon {
  color: var(--color-text-tertiary);
  opacity: 0.4;
}

.empty-text {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.empty-sub {
  font-size: 12px;
  color: var(--color-text-tertiary);
}

.draw-loading-spin {
  animation: spin 1.2s linear infinite;
  color: var(--color-accent);
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.draw-preview {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  max-width: 460px;
  align-items: center;
}

.draw-preview-img-wrap {
  width: 100%;
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--color-bg-secondary);
  box-shadow: var(--shadow-md);
  border: 1px solid var(--color-border-light);
}

.draw-preview-img {
  width: 100%;
  display: block;
}

.draw-preview-meta {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
}

.draw-preview-prompt {
  flex: 1;
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.5;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.draw-preview-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

.draw-preview:hover .draw-preview-actions {
  opacity: 1;
}

.draw-error {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  max-width: 90%;
  padding: 6px 14px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-error) 12%, var(--color-bg-primary));
  color: var(--color-error);
  font-size: 12px;
  border: 1px solid color-mix(in srgb, var(--color-error) 25%, transparent);
}

.msg-action-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  background: var(--color-bg-tertiary);
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.msg-action-btn:hover {
  color: var(--color-accent);
}

.msg-action-btn.danger:hover {
  color: var(--color-error);
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
}

.copied-icon {
  color: var(--color-success);
}

.chat-input-area {
  padding: 10px 14px 12px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-primary);
  flex-shrink: 0;
}

.input-wrap {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-bg-secondary);
}

.chat-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  color: var(--color-text-primary);
  font-size: 13px;
  line-height: 1.6;
  resize: none;
  max-height: 120px;
  min-height: 28px;
  font-family: inherit;
}

.chat-input::placeholder {
  color: var(--color-text-tertiary);
}

.chat-input:disabled {
  opacity: 0.5;
}

.input-actions {
  flex-shrink: 0;
}

.send-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  background: var(--color-accent);
  color: #fff;
  transition: all 0.15s;
}

.send-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.send-btn:not(:disabled):hover {
  filter: brightness(1.1);
}

.reasoning-spin {
  animation: spin 1.2s linear infinite;
}

.input-hint {
  margin-top: 6px;
  padding-left: 4px;
}

.shortcut-hint {
  font-size: 10px;
  color: var(--color-text-tertiary);
}
</style>
