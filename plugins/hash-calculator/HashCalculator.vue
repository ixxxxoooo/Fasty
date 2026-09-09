<!-- @author ixxxxoooo -->
<!-- Hash 计算器 — 支持 MD5/SHA-1/SHA-256/SHA-512 -->
<script setup lang="ts">
import { invoke } from '@tauri-apps/api/core';
import { Check, Copy, Hash, Loader2 } from 'lucide-vue-next';
import { inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const pluginData = inject<Record<string, string>>('pluginData', {});

interface HashResult {
  algorithm: string
  label: string
  value: string
}

const input = ref('');
const results = ref<HashResult[]>([]);
const isComputing = ref(false);
const copiedField = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;
let computeTimer: ReturnType<typeof setTimeout> | null = null;

const algorithms = [
  { key: 'md5', label: 'MD5' },
  { key: 'sha1', label: 'SHA-1' },
  { key: 'sha256', label: 'SHA-256' },
  { key: 'sha512', label: 'SHA-512' },
];

watch(input, (v) => {
  pluginData.content = v;
  if (computeTimer)
    clearTimeout(computeTimer);
  computeTimer = setTimeout(() => void computeAll(), 300);
});

async function computeAll() {
  const text = input.value;
  if (!text) {
    results.value = [];
    return;
  }
  isComputing.value = true;
  try {
    const res: HashResult[] = [];
    for (const alg of algorithms) {
      const r = await invoke<{ success: boolean, data: string }>('compute_hash', {
        input: text,
        algorithm: alg.key,
      });
      if (r.success)
        res.push({ algorithm: alg.key, label: alg.label, value: r.data });
    }
    results.value = res;
  }
  catch (e) {
    logger.error('hash', '计算失败', e);
  }
  finally {
    isComputing.value = false;
  }
}

function copyText(text: string, field: string) {
  fasty.clipboard.write(text);
  copiedField.value = field;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

function copyAll() {
  const text = results.value.map(r => `${r.label}: ${r.value}`).join('\n');
  copyText(text, 'all');
}

onMounted(async () => {
  if (pluginData.content) {
    input.value = pluginData.content;
  }
});

onUnmounted(() => {
  if (copyTimer)
    clearTimeout(copyTimer);
  if (computeTimer)
    clearTimeout(computeTimer);
});
</script>

<template>
  <div class="hash-calc">
    <div class="input-section">
      <textarea v-model="input" class="hash-input" :placeholder="$t('hash.inputPlaceholder')" />
    </div>

    <div v-if="results.length > 0" class="results-section">
      <div class="results-header">
        <span class="results-title"><Hash :size="13" /> {{ $t('hash.resultsTitle') }}</span>
        <button class="copy-all-btn" @click="copyAll">
          <Check v-if="copiedField === 'all'" :size="12" class="copied" />
          <Copy v-else :size="12" />
          {{ $t('hash.copyAll') }}
        </button>
      </div>
      <div v-for="r in results" :key="r.algorithm" class="hash-row" @click="copyText(r.value, r.algorithm)">
        <span class="hash-label">{{ r.label }}</span>
        <span class="hash-value">{{ r.value }}</span>
        <Check v-if="copiedField === r.algorithm" :size="12" class="copied" />
        <Copy v-else :size="12" class="copy-hint" />
      </div>
    </div>

    <div v-else-if="isComputing" class="empty-state">
      <Loader2 :size="16" class="spin" /> {{ $t('hash.computing') }}
    </div>
    <div v-else-if="!input" class="empty-state">
      {{ $t('hash.autoComputeHint') }}
    </div>
  </div>
</template>

<style scoped>
.hash-calc {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 12px;
  gap: 12px;
}
.input-section {
  flex-shrink: 0;
}
.hash-input {
  width: 100%;
  min-height: 80px;
  max-height: 150px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 10px 12px;
  font-size: 13px;
  font-family: var(--font-mono);
  color: var(--color-text-primary);
  background: var(--color-bg-primary);
  resize: vertical;
  outline: none;
}
.hash-input:focus {
  border-color: var(--color-accent);
}
.results-section {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.results-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}
.results-title {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-secondary);
}
.copy-all-btn {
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
.copy-all-btn:hover {
  background: var(--color-bg-tertiary);
}
.hash-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background 0.1s;
}
.hash-row:hover {
  background: var(--color-bg-secondary);
}
.hash-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-tertiary);
  width: 60px;
  flex-shrink: 0;
}
.hash-value {
  flex: 1;
  font-size: 12px;
  font-family: var(--font-mono);
  color: var(--color-text-primary);
  word-break: break-all;
}
.copy-hint {
  color: var(--color-text-tertiary);
  opacity: 0;
  flex-shrink: 0;
}
.hash-row:hover .copy-hint {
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
  gap: 8px;
  color: var(--color-text-tertiary);
  font-size: 13px;
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
