<!-- @author ixxxxoooo -->
<!-- 时间戳转换 — 单输入多格式输出，参考 uTools 风格 -->
<script setup lang="ts">
import { ArrowDownToLine, Check, Clock, Copy } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { detectInputType, parseTimestampInput } from '@/utils/time';

const route = useRoute();
const { t } = useI18n();

/** 插件数据共享（分离窗口时携带数据） */
const pluginData = inject<Record<string, string>>('pluginData', {});

const input = ref('');
const copiedKey = ref('');

let timer: ReturnType<typeof setInterval> | null = null;
let copyTimer: ReturnType<typeof setTimeout> | null = null;

const now = ref(new Date());

/** 同步 input 到 pluginData */
watch(input, (val) => {
  pluginData.content = val;
});

/** 输入类型 */
const inputType = computed(() => detectInputType(input.value));

/** 解析后的 Date 对象 */
const parsedDate = computed<Date | null>(() => parseTimestampInput(input.value));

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
 * 仅格式化日期
 * @param date 日期对象
 * @returns 日期字符串
 */
function formatDateOnly(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 获取 UTC 偏移描述
 * @param date 日期对象
 * @returns UTC 偏移文本
 */
function getTimezoneLabel(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const hours = Math.abs(Math.floor(offset / 60));
  return `UTC${sign}${hours}`;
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
  if (days > 0)
    text = t('timestamp.relativeDays', { n: days });
  else if (hours > 0)
    text = t('timestamp.relativeHours', { n: hours });
  else if (minutes > 0)
    text = t('timestamp.relativeMinutes', { n: minutes });
  else text = t('timestamp.relativeSeconds', { n: seconds });
  return isPast ? t('timestamp.relativePast', { time: text }) : t('timestamp.relativeFuture', { time: text });
}

/** 转换结果列表 */
const formatResults = computed(() => {
  const date = parsedDate.value;
  if (!date)
    return [];
  const tz = getTimezoneLabel(date);

  return [
    {
      key: 'local-datetime',
      label: t('timestamp.localDateTime', { tz }),
      value: formatDateTime(date),
    },
    {
      key: 'local-date',
      label: t('timestamp.localDateOnly', { tz }),
      value: formatDateOnly(date),
    },
    {
      key: 'unix-sec',
      label: t('timestamp.timestampSeconds'),
      value: String(Math.floor(date.getTime() / 1000)),
    },
    {
      key: 'unix-ms',
      label: t('timestamp.timestampMilliseconds'),
      value: String(date.getTime()),
    },
    {
      key: 'utc',
      label: t('timestamp.utcTime'),
      value: formatDateTime(new Date(date.getTime() + date.getTimezoneOffset() * 60000)),
    },
    {
      key: 'iso',
      label: 'ISO 8601',
      value: date.toISOString(),
    },
    {
      key: 'relative',
      label: t('timestamp.relativeTime'),
      value: formatRelative(date),
    },
  ];
});

/**
 * 复制文本
 * @param text 文本内容
 * @param key 标识键
 */
async function copyText(text: string, key: string) {
  try {
    await fasty.clipboard.write(text);
  }
  catch (e: unknown) {
    logger.warn('timestamp-converter', '复制到剪贴板失败', e);
    return;
  }
  copiedKey.value = key;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedKey.value = ''), 1500);
}

/** 填入当前时间戳（毫秒） */
function fillCurrentTimestamp() {
  input.value = String(now.value.getTime());
}

/** 加载初始内容 */
function loadInitialContent() {
  if (pluginData.content) {
    input.value = pluginData.content;
  }
  else {
    const initial
      = (typeof route.query.initialContent === 'string' ? route.query.initialContent : '')
        || (typeof route.query.text === 'string' ? route.query.text : '');
    if (initial) {
      input.value = initial;
    }
  }
}

onMounted(() => {
  loadInitialContent();
  timer = setInterval(() => {
    now.value = new Date();
  }, 1000);
});

onUnmounted(() => {
  if (timer)
    clearInterval(timer);
  if (copyTimer)
    clearTimeout(copyTimer);
});
</script>

<template>
  <div class="timestamp-converter">
    <!-- 输入区域 -->
    <div class="input-section">
      <div class="input-wrapper">
        <input v-model="input" type="text" class="ts-input" :placeholder="$t('timestamp.inputPlaceholder')">
        <span v-if="inputType !== 'empty'" class="input-badge">
          {{ inputType === 'timestamp' ? $t('timestamp.badgeTimestamp') : $t('timestamp.badgeDate') }}
        </span>
      </div>
    </div>

    <!-- 转换结果 -->
    <div v-if="formatResults.length > 0" class="results-section">
      <div v-for="item in formatResults" :key="item.key" class="result-card">
        <div class="result-body">
          <span class="result-label">{{ item.label }}</span>
          <code class="result-value">{{ item.value }}</code>
        </div>
        <button
          class="copy-btn"
          :title="$t('timestamp.copyLabel', { label: item.label })"
          @click="copyText(item.value, item.key)"
        >
          <template v-if="copiedKey === item.key">
            <Check :size="13" class="copied" />
          </template>
          <template v-else>
            <Copy :size="13" />
          </template>
        </button>
      </div>
    </div>

    <!-- 无法识别 -->
    <div v-else-if="input.trim() && !parsedDate" class="error-hint">
      {{ $t('timestamp.invalidInput') }}
    </div>

    <!-- 底部：当前时间 + 快速填入 -->
    <div class="footer-bar">
      <Clock :size="13" class="footer-icon" />
      <span class="footer-label">{{ $t('timestamp.currentTimeLabel') }}</span>
      <code class="footer-value">{{ formatDateTime(now) }}</code>
      <button class="footer-btn" :title="$t('timestamp.fillCurrentTimestamp')" @click="fillCurrentTimestamp">
        <ArrowDownToLine :size="13" />
        <span>{{ $t('timestamp.fill') }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.timestamp-converter {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow-y: auto;
}

/* 输入区 */
.input-section {
  padding: 14px 14px 10px;
  flex-shrink: 0;
}

.input-wrapper {
  position: relative;
}

.ts-input {
  width: 100%;
  padding: 10px 14px;
  border: 2px solid var(--color-accent);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 15px;
  font-family: var(--font-mono);
  font-weight: 600;
  user-select: text;
  outline: none;
  transition: border-color var(--duration-normal);
}

.ts-input::placeholder {
  font-weight: 400;
  color: var(--color-text-tertiary);
  font-size: var(--text-base);
}

.input-badge {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  font-size: var(--text-2xs);
  font-weight: 500;
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  color: var(--color-accent);
}

/* 结果列表 */
.results-section {
  flex: 1;
  padding: 0 14px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
}

.result-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  border: 0.5px solid var(--color-separator);
  transition: background var(--duration-fast);
}

.result-card:hover {
  background: var(--color-bg-tertiary);
}

.result-body {
  flex: 1;
  display: flex;
  align-items: baseline;
  gap: 12px;
  min-width: 0;
}

.result-label {
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  white-space: nowrap;
  flex-shrink: 0;
}

.result-value {
  font-family: var(--font-mono);
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
  user-select: text;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.copy-btn {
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
  flex-shrink: 0;
  transition: all var(--duration-fast);
}

.copy-btn:hover {
  background: var(--color-bg-primary);
  color: var(--color-accent);
}

.copied {
  color: var(--color-success);
}

/* 错误提示 */
.error-hint {
  margin: 0 14px;
  padding: 10px 14px;
  background: color-mix(in srgb, var(--color-error) 10%, transparent);
  color: var(--color-error);
  font-size: var(--text-sm);
  border-radius: var(--radius-md);
}

/* 底部当前时间栏 */
.footer-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-top: 0.5px solid var(--color-separator);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
}

.footer-icon {
  color: var(--color-text-tertiary);
}

.footer-label {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.footer-value {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-accent);
  flex: 1;
}

.footer-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all var(--duration-fast);
}

.footer-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
</style>
