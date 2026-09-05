<!-- @author ygw -->
<!-- 时间戳转换 — 单输入多格式输出 -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { Copy, Check, ArrowDownToLine } from 'lucide-vue-next';
import { detectInputType, parseTimestampInput } from '@/utils/time';

const route = useRoute();

const input = ref('');
const unit = ref<'seconds' | 'milliseconds'>('seconds');
const copiedKey = ref('');

let timer: ReturnType<typeof setInterval> | null = null;
let copyTimer: ReturnType<typeof setTimeout> | null = null;

const now = ref(new Date());

/** 当前时间戳（秒） */
const currentSeconds = computed(() => Math.floor(now.value.getTime() / 1000));

/** 当前时间戳（毫秒） */
const currentMilliseconds = computed(() => now.value.getTime());

/** 当前显示的时间戳 */
const currentTimestamp = computed(() =>
  unit.value === 'seconds' ? currentSeconds.value : currentMilliseconds.value,
);

/** 当前日期时间显示 */
const currentDateDisplay = computed(() => formatDateTime(now.value));

/** 输入类型 */
const inputType = computed(() => detectInputType(input.value));

/** 解析后的 Date 对象 */
const parsedDate = computed<Date | null>(() => parseTimestampInput(input.value));

/** 转换结果列表 */
const formatResults = computed(() => {
  const date = parsedDate.value;
  if (!date) return [];

  return [
    { key: 'unix-sec', label: 'Unix 秒', value: String(Math.floor(date.getTime() / 1000)) },
    { key: 'unix-ms', label: 'Unix 毫秒', value: String(date.getTime()) },
    { key: 'datetime-dash', label: 'YYYY-MM-DD HH:mm:ss', value: formatDateTime(date) },
    {
      key: 'datetime-slash',
      label: 'YYYY/MM/DD HH:mm:ss',
      value: formatDateTime(date, '/'),
    },
    { key: 'iso', label: 'ISO 8601', value: date.toISOString() },
    { key: 'rfc2822', label: 'RFC 2822', value: date.toUTCString() },
    { key: 'relative', label: '相对时间', value: formatRelative(date) },
  ];
});

/**
 * 格式化日期时间
 * @param date 日期对象
 * @param sep 日期分隔符
 * @returns 格式化字符串
 */
function formatDateTime(date: Date, sep = '-'): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${y}${sep}${m}${sep}${d} ${h}:${mi}:${s}`;
}

/**
 * 格式化相对时间
 * @param date 日期对象
 * @returns 相对时间描述
 */
function formatRelative(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const absDiff = Math.abs(diffMs);
  const isPast = diffMs > 0;

  const seconds = Math.floor(absDiff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  let text: string;
  if (days > 0) text = `${days} 天`;
  else if (hours > 0) text = `${hours} 小时`;
  else if (minutes > 0) text = `${minutes} 分钟`;
  else text = `${seconds} 秒`;

  return isPast ? `${text}前` : `${text}后`;
}

/**
 * 复制文本
 * @param text 文本内容
 * @param key 标识键
 */
async function copyText(text: string, key: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return;
  }
  copiedKey.value = key;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedKey.value = ''), 1500);
}

/** 填入当前时间戳 */
function fillCurrentTimestamp() {
  input.value = String(currentTimestamp.value);
}

/** 从路由 query 加载初始内容 */
function loadInitialContent() {
  const initial = route.query.initialContent;
  if (typeof initial === 'string' && initial) {
    input.value = initial;
  }
}

onMounted(() => {
  loadInitialContent();
  timer = setInterval(() => {
    now.value = new Date();
  }, 1000);
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<template>
  <div class="timestamp-converter">
    <!-- 当前时间 -->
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
          <code class="current-value">{{ currentTimestamp }}</code>
          <button class="icon-btn" title="填入到输入框" @click="fillCurrentTimestamp">
            <ArrowDownToLine :size="14" />
          </button>
          <button
            class="icon-btn"
            title="复制"
            @click="copyText(String(currentTimestamp), 'current-ts')"
          >
            <Copy v-if="copiedKey !== 'current-ts'" :size="14" />
            <Check v-else :size="14" class="copied" />
          </button>
        </div>
        <div class="current-row">
          <span class="current-label">日期时间</span>
          <code class="current-date">{{ currentDateDisplay }}</code>
        </div>
      </div>
    </div>

    <!-- 输入区 -->
    <div class="input-section">
      <div class="section-header">
        <span>输入转换</span>
        <span v-if="inputType !== 'empty'" class="input-type-badge">
          {{ inputType === 'timestamp' ? '时间戳' : '日期字符串' }}
        </span>
      </div>
      <input
        v-model="input"
        type="text"
        class="convert-input"
        placeholder="输入时间戳或日期，如 1693526400 或 2026-09-05 12:00:00"
      />
    </div>

    <!-- 转换结果 -->
    <div v-if="formatResults.length > 0" class="results-section">
      <div class="section-header">
        <span>转换结果</span>
      </div>
      <ul class="results-list">
        <li v-for="item in formatResults" :key="item.key" class="result-item">
          <span class="result-label">{{ item.label }}</span>
          <code class="result-value">{{ item.value }}</code>
          <button class="icon-btn" :title="`复制 ${item.label}`" @click="copyText(item.value, item.key)">
            <Copy v-if="copiedKey !== item.key" :size="14" />
            <Check v-else :size="14" class="copied" />
          </button>
        </li>
      </ul>
    </div>

    <div v-else-if="input.trim() && !parsedDate" class="error-hint">
      无法识别输入格式，请检查内容
    </div>
  </div>
</template>

<style scoped>
.timestamp-converter {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
  height: 100%;
}

.current-section,
.input-section,
.results-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.input-type-badge {
  font-size: 10px;
  font-weight: 500;
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
  text-transform: none;
  letter-spacing: 0;
}

.unit-toggle {
  display: flex;
  gap: 2px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  padding: 2px;
}

.unit-btn {
  padding: 3px 10px;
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
  padding: 10px 14px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  display: flex;
  flex-direction: column;
  gap: 6px;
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
  font-size: 16px;
  color: var(--color-accent);
}

.current-date {
  flex: 1;
  font-family: var(--font-mono);
  font-size: 13px;
  color: var(--color-text-primary);
}

.convert-input {
  width: 100%;
  padding: 9px 12px;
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

.results-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.result-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 7px 10px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
}

.result-label {
  font-size: 11px;
  color: var(--color-text-tertiary);
  min-width: 150px;
  flex-shrink: 0;
}

.result-value {
  flex: 1;
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--color-text-primary);
  user-select: text;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 11px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  flex-shrink: 0;
}

.icon-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.copied {
  color: var(--color-success);
}

.error-hint {
  padding: 10px 12px;
  background: color-mix(in srgb, var(--color-error) 10%, transparent);
  color: var(--color-error);
  font-size: 12px;
  border-radius: var(--radius-md);
}
</style>