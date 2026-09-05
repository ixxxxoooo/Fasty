<!-- @author ygw -->
<!-- 时间戳转换工具 — 秒/毫秒时间戳与日期互转 -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { Copy, RefreshCw, ArrowRightLeft } from 'lucide-vue-next';
import {
  timestampToDate,
  dateToTimestamp,
  getCurrentTimestamp,
} from '@/services/tauri';

const timestampInput = ref('');
const dateInput = ref('');
const timestampResult = ref('');
const dateResult = ref('');
const currentSeconds = ref(0);
const currentMilliseconds = ref(0);
const unit = ref<'seconds' | 'milliseconds'>('seconds');
const error = ref<string | null>(null);
const copied = ref('');

let timer: ReturnType<typeof setInterval> | null = null;

/** 当前显示的时间戳值（根据单位切换） */
const currentDisplayValue = computed(() => {
  return unit.value === 'seconds'
    ? String(currentSeconds.value)
    : String(currentMilliseconds.value);
});

/** 当前日期时间格式化显示 */
const currentDateDisplay = computed(() => {
  const now = new Date();
  return now.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
});

/** 更新当前时间戳 */
async function updateCurrentTimestamp() {
  try {
    const result = await getCurrentTimestamp();
    if (result.success) {
      const data = JSON.parse(result.data);
      currentSeconds.value = data.seconds;
      currentMilliseconds.value = data.milliseconds;
    }
  } catch {
    currentSeconds.value = Math.floor(Date.now() / 1000);
    currentMilliseconds.value = Date.now();
  }
}

/** 时间戳转日期 */
async function convertTimestampToDate() {
  error.value = null;
  timestampResult.value = '';
  const raw = timestampInput.value.trim();
  if (!raw) {
    error.value = '请输入时间戳';
    return;
  }

  const ts = parseInt(raw, 10);
  if (isNaN(ts)) {
    error.value = '请输入有效的数字时间戳';
    return;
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
  if (!raw) {
    error.value = '请输入日期时间';
    return;
  }

  try {
    const result = await dateToTimestamp(raw);
    if (result.success) {
      const ts = parseInt(result.data, 10);
      if (unit.value === 'milliseconds') {
        dateResult.value = String(ts * 1000);
      } else {
        dateResult.value = result.data;
      }
    } else {
      error.value = result.error ?? '转换失败';
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '转换失败';
  }
}

/** 快速填入当前时间戳 */
function fillCurrentTimestamp() {
  timestampInput.value = currentDisplayValue.value;
}

/** 快速填入当前日期 */
function fillCurrentDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  dateInput.value = `${y}-${m}-${d} ${h}:${mi}:${s}`;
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
        <span>当前时间</span>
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
      <div class="current-card">
        <div class="current-row">
          <span class="current-label">时间戳</span>
          <code class="current-value">{{ currentDisplayValue }}</code>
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
            @click="copyText(currentDisplayValue, 'current')"
          >
            <Copy :size="14" />
            <span v-if="copied === 'current'" class="copied-tip">✓</span>
          </button>
        </div>
        <div class="current-row">
          <span class="current-label">日期时间</span>
          <code class="current-date">{{ currentDateDisplay }}</code>
        </div>
      </div>
    </div>

    <!-- 时间戳 → 日期 -->
    <div class="convert-section">
      <div class="section-header">
        <span>时间戳 → 日期时间</span>
        <button class="fill-btn" @click="fillCurrentTimestamp">
          填入当前
        </button>
      </div>
      <div class="convert-row">
        <input
          v-model="timestampInput"
          type="text"
          class="convert-input"
          placeholder="输入时间戳，如 1693526400"
          @keyup.enter="convertTimestampToDate"
        />
        <button class="convert-btn" @click="convertTimestampToDate">
          <ArrowRightLeft :size="14" />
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
          <span v-if="copied === 'ts-result'" class="copied-tip">✓</span>
        </button>
      </div>
    </div>

    <!-- 日期 → 时间戳 -->
    <div class="convert-section">
      <div class="section-header">
        <span>日期时间 → 时间戳</span>
        <button class="fill-btn" @click="fillCurrentDate">
          填入当前
        </button>
      </div>
      <div class="convert-row">
        <input
          v-model="dateInput"
          type="text"
          class="convert-input"
          placeholder="如 2026-09-05 12:00:00"
          @keyup.enter="convertDateToTimestamp"
        />
        <button class="convert-btn" @click="convertDateToTimestamp">
          <ArrowRightLeft :size="14" />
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
          <span v-if="copied === 'date-result'" class="copied-tip">✓</span>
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

.fill-btn {
  padding: 2px 8px;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-accent);
  font-size: 11px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.fill-btn:hover {
  background: var(--color-bg-secondary);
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

.current-card {
  padding: 12px 16px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.current-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.current-label {
  font-size: 11px;
  color: var(--color-text-tertiary);
  min-width: 48px;
}

.current-value {
  flex: 1;
  font-family: var(--font-mono);
  font-size: 18px;
  color: var(--color-accent);
}

.current-date {
  flex: 1;
  font-family: var(--font-mono);
  font-size: 14px;
  color: var(--color-text-primary);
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
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 16px;
  border: none;
  background: var(--color-accent);
  color: #ffffff;
  font-size: 13px;
  border-radius: var(--radius-md);
  cursor: pointer;
  white-space: nowrap;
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
  font-size: 14px;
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
