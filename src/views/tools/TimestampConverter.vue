<!-- @author ygw -->
<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { Copy, RefreshCw } from 'lucide-vue-next';
import {
  timestampToDate,
  dateToTimestamp,
  getCurrentTimestamp,
} from '@/services/tauri';

const timestampInput = ref('');
const dateInput = ref('');
const timestampResult = ref('');
const dateResult = ref('');
const currentTimestamp = ref('');
const unit = ref<'seconds' | 'milliseconds'>('seconds');
const error = ref<string | null>(null);
const copied = ref('');

let timer: ReturnType<typeof setInterval> | null = null;

/** 更新当前时间戳 */
async function updateCurrentTimestamp() {
  try {
    const result = await getCurrentTimestamp();
    if (result.success) {
      currentTimestamp.value = result.data;
    }
  } catch {
    currentTimestamp.value = String(
      unit.value === 'seconds'
        ? Math.floor(Date.now() / 1000)
        : Date.now(),
    );
  }
}

/** 时间戳转日期 */
async function convertTimestampToDate() {
  error.value = null;
  timestampResult.value = '';
  const raw = timestampInput.value.trim();
  if (!raw) return;

  let ts = parseInt(raw, 10);
  if (isNaN(ts)) {
    error.value = '请输入有效的时间戳';
    return;
  }

  if (unit.value === 'seconds' && ts > 9999999999) {
    ts = Math.floor(ts / 1000);
  } else if (unit.value === 'milliseconds' && ts < 9999999999) {
    ts = ts * 1000;
  }

  try {
    const result = await timestampToDate(ts);
    if (result.success) {
      timestampResult.value = result.data;
    } else {
      error.value = result.error ?? '转换失败';
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '转换失败';
  }
}

/** 日期转时间戳 */
async function convertDateToTimestamp() {
  error.value = null;
  dateResult.value = '';
  const raw = dateInput.value.trim();
  if (!raw) return;

  try {
    const result = await dateToTimestamp(raw);
    if (result.success) {
      dateResult.value = result.data;
    } else {
      error.value = result.error ?? '转换失败';
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '转换失败';
  }
}

/**
 * 复制文本到剪贴板
 * @param text 文本内容
 * @param key 复制标识
 */
async function copyText(text: string, key: string) {
  if (!text) return;
  await navigator.clipboard.writeText(text);
  copied.value = key;
  setTimeout(() => (copied.value = ''), 1500);
}

onMounted(() => {
  updateCurrentTimestamp();
  timer = setInterval(updateCurrentTimestamp, 1000);
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
});
</script>

<template>
  <div class="timestamp-converter">
    <!-- 当前时间戳 -->
    <div class="current-section">
      <div class="section-header">
        <span>当前时间戳</span>
        <div class="unit-toggle">
          <button
            :class="['unit-btn', { active: unit === 'seconds' }]"
            @click="unit = 'seconds'"
          >
            秒
          </button>
          <button
            :class="['unit-btn', { active: unit === 'milliseconds' }]"
            @click="unit = 'milliseconds'"
          >
            毫秒
          </button>
        </div>
      </div>
      <div class="current-value">
        <code>{{ currentTimestamp }}</code>
        <button
          class="icon-btn"
          title="刷新"
          @click="updateCurrentTimestamp"
        >
          <RefreshCw :size="14" />
        </button>
        <button
          class="icon-btn"
          title="复制"
          @click="copyText(currentTimestamp, 'current')"
        >
          <Copy :size="14" />
          <span v-if="copied === 'current'" class="copied-tip">已复制</span>
        </button>
      </div>
    </div>

    <!-- 时间戳 → 日期 -->
    <div class="convert-section">
      <div class="section-header">时间戳 → 日期时间</div>
      <div class="convert-row">
        <input
          v-model="timestampInput"
          type="text"
          class="convert-input"
          placeholder="输入时间戳"
          @keyup.enter="convertTimestampToDate"
        />
        <button class="convert-btn" @click="convertTimestampToDate">
          转换
        </button>
      </div>
      <div v-if="timestampResult" class="result-row">
        <code>{{ timestampResult }}</code>
        <button
          class="icon-btn"
          @click="copyText(timestampResult, 'ts-result')"
        >
          <Copy :size="14" />
        </button>
      </div>
    </div>

    <!-- 日期 → 时间戳 -->
    <div class="convert-section">
      <div class="section-header">日期时间 → 时间戳</div>
      <div class="convert-row">
        <input
          v-model="dateInput"
          type="text"
          class="convert-input"
          placeholder="如 2026-09-05 12:00:00"
          @keyup.enter="convertDateToTimestamp"
        />
        <button class="convert-btn" @click="convertDateToTimestamp">
          转换
        </button>
      </div>
      <div v-if="dateResult" class="result-row">
        <code>{{ dateResult }}</code>
        <button
          class="icon-btn"
          @click="copyText(dateResult, 'date-result')"
        >
          <Copy :size="14" />
        </button>
      </div>
    </div>

    <div v-if="error" class="error-bar">{{ error }}</div>
  </div>
</template>

<style scoped>
.timestamp-converter {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  overflow-y: auto;
  height: 100%;
}

.current-section,
.convert-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.unit-toggle {
  display: flex;
  gap: 2px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  padding: 2px;
}

.unit-btn {
  padding: 4px 10px;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 11px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.unit-btn.active {
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  box-shadow: var(--shadow-sm);
}

.current-value {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
}

.current-value code {
  flex: 1;
  font-family: var(--font-mono);
  font-size: 18px;
  color: var(--color-accent);
}

.convert-row {
  display: flex;
  gap: 8px;
}

.convert-input {
  flex: 1;
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 14px;
  font-family: var(--font-mono);
  user-select: text;
}

.convert-input:focus {
  outline: none;
  border-color: var(--color-accent);
}

.convert-btn {
  padding: 10px 16px;
  border: none;
  background: var(--color-accent);
  color: #ffffff;
  font-size: 13px;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.convert-btn:hover {
  background: var(--color-accent-hover);
}

.result-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
}

.result-row code {
  flex: 1;
  font-family: var(--font-mono);
  font-size: 13px;
  color: var(--color-text-primary);
  user-select: text;
}

.icon-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  position: relative;
}

.icon-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.copied-tip {
  font-size: 10px;
  color: var(--color-success);
}

.error-bar {
  padding: 8px 12px;
  background: color-mix(in srgb, var(--color-error) 10%, transparent);
  color: var(--color-error);
  font-size: 12px;
  border-radius: var(--radius-md);
}
</style>
