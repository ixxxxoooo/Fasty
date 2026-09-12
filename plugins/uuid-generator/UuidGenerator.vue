<!-- @author ixxxxoooo -->
<!-- UUID 生成器 — 批量生成 UUID，居中卡片展示，点击即复制 -->
<script setup lang="ts">
import { Check, Copy, Fingerprint, RefreshCw, Trash2 } from 'lucide-vue-next';
import { inject, onMounted, onUnmounted, ref } from 'vue';
import { fasty } from '@/services/fasty-api';

const pluginData = inject<Record<string, string>>('pluginData', {});

const count = ref(5);
const uppercase = ref(false);
const withHyphens = ref(true);
const uuids = ref<string[]>([]);
const copiedField = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;

/** 生成 UUID v4 */
function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * 按当前设置格式化 UUID
 * @param uuid 原始 UUID
 */
function formatUUID(uuid: string): string {
  const result = withHyphens.value ? uuid : uuid.replace(/-/g, '');
  return uppercase.value ? result.toUpperCase() : result;
}

/** 生成一批 UUID 并同步到 pluginData */
function generate() {
  const n = Math.min(100, Math.max(1, Math.floor(count.value) || 1));
  count.value = n;
  uuids.value = Array.from({ length: n }, () => formatUUID(generateUUID()));
  pluginData.content = uuids.value.join('\n');
}

/**
 * 复制文本并给出复制反馈
 * @param text 待复制文本
 * @param field 反馈标记（行索引或 all）
 */
function copyText(text: string, field: string) {
  fasty.clipboard.write(text);
  copiedField.value = field;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

/** 复制全部 UUID */
function copyAll() {
  copyText(uuids.value.join('\n'), 'all');
}

onMounted(() => {
  generate();
});

onUnmounted(() => {
  if (copyTimer)
    clearTimeout(copyTimer);
});
</script>

<template>
  <div class="uuid-gen">
    <div class="controls">
      <div class="control-group">
        <label class="ctrl-label">{{ $t('uuid.count') }}</label>
        <input v-model.number="count" type="number" min="1" max="100" class="ctrl-input" @change="generate">
      </div>
      <label class="toggle-label">
        <input v-model="uppercase" type="checkbox" @change="generate">
        <span>{{ $t('uuid.uppercase') }}</span>
      </label>
      <label class="toggle-label">
        <input v-model="withHyphens" type="checkbox" @change="generate">
        <span>{{ $t('uuid.hyphens') }}</span>
      </label>
      <div class="control-spacer" />
      <button class="tool-btn" :title="$t('uuid.regenerate')" @click="generate">
        <RefreshCw :size="14" />
      </button>
      <button class="tool-btn" :title="$t('uuid.copyAll')" @click="copyAll">
        <Check v-if="copiedField === 'all'" :size="14" class="copied" />
        <Copy v-else :size="14" />
      </button>
      <button class="tool-btn" :title="$t('common.clear')" @click="uuids = []">
        <Trash2 :size="14" />
      </button>
    </div>

    <div class="uuid-stage">
      <div v-if="uuids.length === 0" class="empty-state">
        <Fingerprint :size="28" class="empty-icon" />
        <span>{{ $t('uuid.emptyHint') }}</span>
      </div>

      <div v-else class="uuid-list" :class="{ single: uuids.length === 1 }">
        <div
          v-for="(uuid, i) in uuids"
          :key="uuid"
          class="uuid-card"
          :class="{ copied: copiedField === `${i}` }"
          role="button"
          tabindex="0"
          :title="$t('uuid.copy')"
          @click="copyText(uuid, `${i}`)"
          @keydown.enter="copyText(uuid, `${i}`)"
          @keydown.space.prevent="copyText(uuid, `${i}`)"
        >
          <span class="uuid-value">{{ uuid }}</span>
          <Check v-if="copiedField === `${i}`" :size="14" class="copied-icon" />
          <Copy v-else :size="14" class="copy-hint" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.uuid-gen {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: var(--space-6);
  gap: var(--space-5);
}

/* ─── 工具栏 ─── */
.controls {
  display: flex;
  align-items: center;
  gap: var(--space-5);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.control-group {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.ctrl-label {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}
.ctrl-input {
  width: 60px;
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  background: var(--color-bg-primary);
  outline: none;
}
.ctrl-input:focus-visible {
  border-color: var(--color-accent);
  outline: 2px solid color-mix(in srgb, var(--color-accent) 35%, transparent);
  outline-offset: 1px;
}
.toggle-label {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  cursor: pointer;
}
.control-spacer {
  flex: 1;
}
.tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition:
    background var(--duration-fast) ease,
    color var(--duration-fast) ease;
}
.tool-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.tool-btn:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 1px;
}

/* ─── 居中展示区 ─── */
.uuid-stage {
  flex: 1;
  min-height: 0;
  display: flex;
}
.uuid-list {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-1);
  overflow-y: auto;
}
.uuid-list.single {
  justify-content: center;
}

.uuid-card {
  position: relative;
  width: 100%;
  max-width: 460px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-6) 40px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition:
    background var(--duration-fast) ease,
    border-color var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}
.uuid-card:hover {
  background: var(--color-bg-tertiary);
  border-color: var(--color-border);
}
.uuid-card:active {
  transform: scale(0.99);
}
.uuid-card:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}
.uuid-card.copied {
  border-color: color-mix(in srgb, var(--color-success) 55%, transparent);
  background: color-mix(in srgb, var(--color-success) 10%, var(--color-bg-secondary));
}
.uuid-list.single .uuid-card {
  padding: 22px 44px;
}

.uuid-value {
  font-family: var(--font-mono);
  font-size: var(--text-md);
  letter-spacing: 0.02em;
  line-height: 1.5;
  color: var(--color-text-primary);
  text-align: center;
  word-break: break-all;
  user-select: text;
}
.uuid-list.single .uuid-value {
  font-size: var(--text-lg);
  letter-spacing: 0.04em;
}

.copy-hint,
.copied-icon {
  position: absolute;
  right: var(--space-6);
  top: 50%;
  transform: translateY(-50%);
  flex-shrink: 0;
}
.copy-hint {
  color: var(--color-text-tertiary);
  opacity: 0;
  transition: opacity var(--duration-fast) ease;
}
.uuid-card:hover .copy-hint {
  opacity: 1;
}
.copied-icon {
  color: var(--color-success);
}

/* ─── 空状态 ─── */
.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-4);
  color: var(--color-text-tertiary);
  font-size: var(--text-base);
}
.empty-icon {
  opacity: 0.4;
}
</style>
