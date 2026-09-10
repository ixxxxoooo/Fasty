<!-- @author ixxxxoooo -->
<!-- URL 编解码 — 编码/解码 URL，支持组件级编解码 -->
<script setup lang="ts">
import { ArrowDownUp, Check, Copy, Trash2 } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const pluginData = inject<Record<string, string>>('pluginData', {});

const input = ref('');
const mode = ref<'encode' | 'decode'>('encode');
const copiedField = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;

watch(input, (v) => {
  pluginData.content = v;
});

/** 编码结果 */
const encoded = computed(() => {
  if (!input.value)
    return '';
  try {
    return encodeURIComponent(input.value);
  }
  catch (e: unknown) {
    logger.debug('url-codec', 'URL 组件编码失败', e);
    return t('urlCodec.encodeError');
  }
});

/** 解码结果 */
const decoded = computed(() => {
  if (!input.value)
    return '';
  try {
    return decodeURIComponent(input.value);
  }
  catch (e: unknown) {
    logger.debug('url-codec', 'URL 组件解码失败', e);
    return t('urlCodec.decodeError');
  }
});

/** 完整 URL 编码 */
const fullEncoded = computed(() => {
  if (!input.value)
    return '';
  try {
    return encodeURI(input.value);
  }
  catch (e: unknown) {
    logger.debug('url-codec', '完整 URL 编码失败', e);
    return '';
  }
});

/** 输出文本 */
const output = computed(() => (mode.value === 'encode' ? encoded.value : decoded.value));

/** 是否已编码 */
const isEncoded = computed(() => {
  try {
    return decodeURIComponent(input.value) !== input.value;
  }
  catch (e: unknown) {
    logger.debug('url-codec', '检测 URL 编码状态失败', e);
    return false;
  }
});

function copyText(text: string, field: string) {
  fasty.clipboard.write(text);
  copiedField.value = field;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

function swap() {
  input.value = output.value;
  mode.value = mode.value === 'encode' ? 'decode' : 'encode';
}

onMounted(() => {
  if (pluginData.content)
    input.value = pluginData.content;
  if (isEncoded.value)
    mode.value = 'decode';
});

onUnmounted(() => {
  if (copyTimer)
    clearTimeout(copyTimer);
});
</script>

<template>
  <div class="url-codec">
    <div class="mode-bar">
      <button class="mode-btn" :class="[{ active: mode === 'encode' }]" @click="mode = 'encode'">
        {{ $t('urlCodec.encode') }}
      </button>
      <button class="mode-btn" :class="[{ active: mode === 'decode' }]" @click="mode = 'decode'">
        {{ $t('urlCodec.decode') }}
      </button>
      <div class="mode-spacer" />
      <button class="tool-btn" :title="$t('urlCodec.swap')" @click="swap">
        <ArrowDownUp :size="14" />
      </button>
      <button class="tool-btn" :title="$t('urlCodec.clear')" @click="input = ''">
        <Trash2 :size="14" />
      </button>
    </div>

    <div class="editor-area">
      <div class="editor-section">
        <label class="editor-label">{{
          mode === 'encode' ? $t('urlCodec.originalText') : $t('urlCodec.encodedText')
        }}</label>
        <textarea
          v-model="input"
          class="editor-textarea"
          :placeholder="
            mode === 'encode' ? $t('urlCodec.encodeInputPlaceholder') : $t('urlCodec.decodeInputPlaceholder')
          "
        />
      </div>
      <div class="editor-section">
        <div class="editor-label-row">
          <label class="editor-label">{{
            mode === 'encode' ? $t('urlCodec.encodeResult') : $t('urlCodec.decodeResult')
          }}</label>
          <button class="copy-btn" :disabled="!output" @click="copyText(output, 'main')">
            <Check v-if="copiedField === 'main'" :size="12" class="copied" />
            <Copy v-else :size="12" />
            {{ $t('urlCodec.copy') }}
          </button>
        </div>
        <textarea :value="output" class="editor-textarea result" readonly />
      </div>
    </div>

    <div v-if="mode === 'encode' && input && fullEncoded !== encoded" class="extra-result">
      <div class="extra-row">
        <span class="extra-label">encodeURI</span>
        <span class="extra-value">{{ fullEncoded }}</span>
        <button class="copy-sm" @click="copyText(fullEncoded, 'uri')">
          <Check v-if="copiedField === 'uri'" :size="11" class="copied" /> <Copy v-else :size="11" />
        </button>
      </div>
      <div class="extra-row">
        <span class="extra-label">encodeURIComponent</span>
        <span class="extra-value">{{ encoded }}</span>
        <button class="copy-sm" @click="copyText(encoded, 'comp')">
          <Check v-if="copiedField === 'comp'" :size="11" class="copied" /> <Copy v-else :size="11" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.url-codec {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 12px;
  gap: 10px;
}
.mode-bar {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-shrink: 0;
}
/* 无边框 Tab，对齐剪贴板分类标签 */
.mode-btn {
  padding: 4px 12px;
  height: 26px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 12px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.1s;
}
.mode-btn:hover {
  color: var(--color-text-primary);
  background: var(--color-bg-tertiary);
}
.mode-btn.active {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  font-weight: 600;
}
.mode-spacer {
  flex: 1;
}
.tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.1s;
  flex-shrink: 0;
}
.tool-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.editor-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow: hidden;
}
.editor-section {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 0;
}
.editor-label {
  font-size: 11px;
  color: var(--color-text-tertiary);
  font-weight: 500;
}
.editor-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.editor-textarea {
  flex: 1;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 8px 10px;
  font-family: var(--font-mono);
  font-size: 13px;
  color: var(--color-text-primary);
  background: var(--color-bg-primary);
  resize: none;
  outline: none;
}
.editor-textarea:focus {
  border-color: var(--color-accent);
}
.editor-textarea.result {
  background: var(--color-bg-secondary);
}
.copy-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 11px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.copy-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.copied {
  color: var(--color-success);
}
.extra-result {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  flex-shrink: 0;
}
.extra-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.extra-label {
  font-size: 10px;
  color: var(--color-text-tertiary);
  width: 130px;
  flex-shrink: 0;
  font-family: var(--font-mono);
}
.extra-value {
  flex: 1;
  font-size: 11px;
  color: var(--color-text-primary);
  font-family: var(--font-mono);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.copy-sm {
  display: flex;
  align-items: center;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  padding: 2px;
  border-radius: var(--radius-sm);
}
.copy-sm:hover {
  color: var(--color-text-primary);
}
</style>
