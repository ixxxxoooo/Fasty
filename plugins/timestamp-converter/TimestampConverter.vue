<!-- @author ixxxxoooo -->
<!-- 时间戳转换 — 单输入多格式输出，参考 uTools 风格 -->
<script setup lang="ts">
import { Check, Copy } from 'lucide-vue-next';
import { computed, inject, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import PluginEmptyState from '@/components/common/PluginEmptyState.vue';
import { useCopyFeedback } from '@/composables/useCopyFeedback';
import { parseTimestampInput } from '@/utils/time';

const route = useRoute();
const { t } = useI18n();

/** 插件数据共享（分离窗口时携带数据） */
const pluginData = inject<Record<string, string>>('pluginData', {});

const input = ref('');
const { copiedField, copyText } = useCopyFeedback();

/** 同步 input 到 pluginData */
watch(input, (val) => {
  pluginData.content = val;
});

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

/** 填入当前时间戳（秒） */
function fillNow(): void {
  input.value = String(Math.floor(Date.now() / 1000));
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
    if (initial)
      input.value = initial;
  }
  if (!input.value)
    fillNow();
}

onMounted(loadInitialContent);
</script>

<template>
  <div class="timestamp-converter pl-pad">
    <div class="pl-field">
      <span>{{ $t('timestamp.inputLabel') }}</span>
      <div class="pl-line">
        <input
          v-model="input"
          type="text"
          class="pl-input mono"
          spellcheck="false"
          :placeholder="$t('timestamp.inputPlaceholder')"
        >
        <button type="button" class="pl-btn primary" @click="fillNow">
          {{ $t('timestamp.now') }}
        </button>
      </div>
    </div>

    <div v-if="formatResults.length > 0" class="pl-list">
      <div v-for="item in formatResults" :key="item.key" class="pl-item">
        <span class="pl-key">{{ item.label }}</span>
        <code>{{ item.value }}</code>
        <button
          type="button"
          class="pl-ibtn"
          :class="{ ok: copiedField === item.key }"
          :title="$t('timestamp.copyLabel', { label: item.label })"
          @click="copyText(item.value, item.key)"
        >
          <Check v-if="copiedField === item.key" :size="14" />
          <Copy v-else :size="14" />
        </button>
      </div>
    </div>
    <PluginEmptyState v-else>
      {{ input.trim() ? $t('timestamp.invalidInput') : $t('timestamp.emptyHint') }}
    </PluginEmptyState>
  </div>
</template>
