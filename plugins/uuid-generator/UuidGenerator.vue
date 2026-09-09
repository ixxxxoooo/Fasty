<!-- @author ixxxxoooo -->
<!-- UUID 生成器 — 批量生成 UUID，支持大小写和格式切换 -->
<script setup lang="ts">
import { Check, Copy, RefreshCw, Trash2 } from 'lucide-vue-next';
import { inject, onMounted, ref } from 'vue';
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

function formatUUID(uuid: string): string {
  const result = withHyphens.value ? uuid : uuid.replace(/-/g, '');
  return uppercase.value ? result.toUpperCase() : result;
}

function generate() {
  uuids.value = Array.from({ length: count.value }, () => formatUUID(generateUUID()));
  pluginData.content = uuids.value.join('\n');
}

function copyText(text: string, field: string) {
  fasty.clipboard.write(text);
  copiedField.value = field;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

function copyAll() {
  copyText(uuids.value.join('\n'), 'all');
}

onMounted(() => {
  generate();
});
</script>

<template>
  <div class="uuid-gen">
    <div class="controls">
      <div class="control-group">
        <label class="ctrl-label">{{ $t('uuid.count') }}</label>
        <input v-model.number="count" type="number" min="1" max="100" class="ctrl-input" @change="generate" />
      </div>
      <div class="control-group">
        <label class="toggle-label">
          <input v-model="uppercase" type="checkbox" @change="generate" />
          <span>{{ $t('uuid.uppercase') }}</span>
        </label>
      </div>
      <div class="control-group">
        <label class="toggle-label">
          <input v-model="withHyphens" type="checkbox" @change="generate" />
          <span>{{ $t('uuid.hyphens') }}</span>
        </label>
      </div>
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

    <div class="uuid-list">
      <div v-for="(uuid, i) in uuids" :key="uuid" class="uuid-row" @click="copyText(uuid, `${i}`)">
        <span class="uuid-index">{{ i + 1 }}</span>
        <span class="uuid-value">{{ uuid }}</span>
        <Check v-if="copiedField === `${i}`" :size="12" class="copied" />
        <Copy v-else :size="12" class="copy-hint" />
      </div>
    </div>

    <div v-if="uuids.length === 0" class="empty-state">
      {{ $t('uuid.emptyHint') }}
    </div>
  </div>
</template>

<style scoped>
.uuid-gen {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 12px;
  gap: 10px;
}
.controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  flex-wrap: wrap;
}
.control-group {
  display: flex;
  align-items: center;
  gap: 4px;
}
.ctrl-label {
  font-size: 12px;
  color: var(--color-text-secondary);
}
.ctrl-input {
  width: 60px;
  padding: 4px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font-size: 12px;
  color: var(--color-text-primary);
  background: var(--color-bg-primary);
  outline: none;
}
.ctrl-input:focus {
  border-color: var(--color-accent);
}
.toggle-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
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
}
.tool-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.uuid-list {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
}
.uuid-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background 0.1s;
}
.uuid-row:hover {
  background: var(--color-bg-secondary);
}
.uuid-index {
  font-size: 10px;
  color: var(--color-text-tertiary);
  width: 20px;
  text-align: right;
}
.uuid-value {
  flex: 1;
  font-size: 13px;
  font-family: var(--font-mono);
  color: var(--color-text-primary);
  user-select: all;
}
.copy-hint {
  color: var(--color-text-tertiary);
  opacity: 0;
  flex-shrink: 0;
}
.uuid-row:hover .copy-hint {
  opacity: 1;
}
.copied {
  color: var(--color-success);
  flex-shrink: 0;
}
.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-tertiary);
  font-size: 13px;
}
</style>
