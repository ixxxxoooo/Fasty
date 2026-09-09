<!-- @author ixxxxoooo -->
<!-- SQL 格式化 — 多方言语法高亮 + 格式化/压缩 -->
<script setup lang="ts">
import type { SqlDialectId } from './sqlFormatUtils';
import { AlignLeft, Check, Copy, Minimize2, Trash2 } from 'lucide-vue-next';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import AppSelect from '@/components/common/AppSelect.vue';
import CodeEditor from '@/components/editor/CodeEditor.vue';
import { useKeyboard } from '@/composables/useKeyboard';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { formatSql, minifySql, normalizeDialect, SQL_DIALECT_OPTIONS, toCodeMirrorDialect } from './sqlFormatUtils';

const route = useRoute();
const { t } = useI18n();

/** 插件持久化数据 */
const pluginData = inject<Record<string, string>>('pluginData', {});

const content = ref('');
const error = ref<string | null>(null);
const indent = ref(2);
const dialect = ref<SqlDialectId>('mysql');
const copied = ref(false);
const statusOk = ref(false);

/** 内部格式化标志，防止 watch(content) 循环触发 */
let isFormatting = false;
/** 自动格式化防抖定时器 */
let autoFormatTimer: ReturnType<typeof setTimeout> | null = null;

/** 检测当前是否深色主题 */
const isDark = ref(document.documentElement.classList.contains('dark'));
let themeObserver: MutationObserver | null = null;
let copyTimer: ReturnType<typeof setTimeout> | null = null;

/** 同步到 pluginData，并监听内容输入自动触发格式化 */
watch(content, (newVal, oldVal) => {
  pluginData.content = newVal;
  if (isFormatting) return;
  if (autoFormatTimer) {
    clearTimeout(autoFormatTimer);
    autoFormatTimer = null;
  }

  if (!newVal.trim()) {
    error.value = null;
    statusOk.value = false;
    return;
  }

  // 粘贴/从空到有内容 100ms 快速响应；连续输入 300ms 防抖
  const delay = !oldVal?.trim() && newVal.trim() ? 100 : 300;
  autoFormatTimer = setTimeout(() => {
    handleFormat();
  }, delay);
});
watch(dialect, (val) => {
  pluginData.dialect = val;
});
watch(indent, (val) => {
  pluginData.indent = String(val);
});

/** CodeMirror SQL 方言 */
const cmDialect = computed(() => toCodeMirrorDialect(dialect.value));

/** 方言下拉选项 */
const dialectOptions = computed(() =>
  SQL_DIALECT_OPTIONS.map((d) => ({
    value: d.id,
    label: t(`sqlFormatter.dialects.${d.labelKey}`),
  })),
);

/** 内容字节大小 */
const contentSize = computed(() => {
  const bytes = new Blob([content.value]).size;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
});

/** 粗略统计语句条数（按分号） */
const statementCount = computed(() => {
  const text = content.value.trim();
  if (!text) return 0;
  return text.split(';').filter((s) => s.trim().length > 0).length;
});

/**
 * 格式化 SQL
 */
function handleFormat() {
  if (autoFormatTimer) {
    clearTimeout(autoFormatTimer);
    autoFormatTimer = null;
  }
  error.value = null;
  statusOk.value = false;
  if (!content.value.trim()) return;

  try {
    const formatted = formatSql(content.value, dialect.value, indent.value);
    if (content.value !== formatted) {
      isFormatting = true;
      content.value = formatted;
      void nextTick(() => {
        isFormatting = false;
      });
    }
    statusOk.value = true;
  } catch (e: unknown) {
    logger.warn('sql-formatter', 'SQL 格式化失败', e);
    error.value = e instanceof Error ? e.message : t('sqlFormatter.formatFailed');
  }
}

/**
 * 压缩 SQL
 */
function handleMinify() {
  if (autoFormatTimer) {
    clearTimeout(autoFormatTimer);
    autoFormatTimer = null;
  }
  error.value = null;
  statusOk.value = false;
  if (!content.value.trim()) return;

  try {
    const minified = minifySql(content.value, dialect.value);
    if (content.value !== minified) {
      isFormatting = true;
      content.value = minified;
      void nextTick(() => {
        isFormatting = false;
      });
    }
    statusOk.value = true;
  } catch (e: unknown) {
    logger.warn('sql-formatter', 'SQL 压缩失败', e);
    error.value = e instanceof Error ? e.message : t('sqlFormatter.minifyFailed');
  }
}

/**
 * 复制到剪贴板
 */
async function handleCopy() {
  if (!content.value) return;
  try {
    await fasty.clipboard.write(content.value);
  } catch (e: unknown) {
    logger.warn('sql-formatter', '复制到剪贴板失败', e);
    return;
  }
  copied.value = true;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copied.value = false), 1500);
}

/** 清空 */
function handleClear() {
  if (autoFormatTimer) {
    clearTimeout(autoFormatTimer);
    autoFormatTimer = null;
  }
  content.value = '';
  error.value = null;
  statusOk.value = false;
}

useKeyboard([
  {
    key: 'f',
    meta: true,
    shift: true,
    handler: () => {
      handleFormat();
    },
    fireInInput: true,
  },
  {
    key: 'm',
    meta: true,
    shift: true,
    handler: () => {
      handleMinify();
    },
    fireInInput: true,
  },
]);

onMounted(() => {
  const fromQuery =
    (typeof route.query.initialContent === 'string' ? route.query.initialContent : '') ||
    (typeof route.query.text === 'string' ? route.query.text : '');
  const init = (pluginData.content || fromQuery) as string;

  dialect.value = normalizeDialect(pluginData.dialect);
  const savedIndent = Number(pluginData.indent);
  if (savedIndent === 2 || savedIndent === 4) indent.value = savedIndent;

  if (init) {
    isFormatting = true;
    content.value = init;
    handleFormat();
    void nextTick(() => {
      isFormatting = false;
    });
  }

  themeObserver = new MutationObserver(() => {
    isDark.value = document.documentElement.classList.contains('dark');
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
});

onUnmounted(() => {
  if (copyTimer) clearTimeout(copyTimer);
  if (autoFormatTimer) clearTimeout(autoFormatTimer);
  themeObserver?.disconnect();
});

/** 切换方言或缩进后，有内容则重新格式化 */
watch([dialect, indent], () => {
  if (content.value.trim()) {
    handleFormat();
  }
});
</script>

<template>
  <div class="sql-formatter">
    <div class="toolbar">
      <div class="toolbar-left">
        <button class="tool-btn primary" :title="$t('sqlFormatter.formatShortcut')" @click="handleFormat">
          <AlignLeft :size="13" />
          <span>{{ $t('sqlFormatter.format') }}</span>
        </button>
        <button class="tool-btn" :title="$t('sqlFormatter.minifyShortcut')" @click="handleMinify">
          <Minimize2 :size="13" />
          <span>{{ $t('sqlFormatter.minify') }}</span>
        </button>
        <button class="tool-btn" :disabled="!content" :title="$t('sqlFormatter.copy')" @click="handleCopy">
          <Check v-if="copied" :size="13" class="copied-icon" />
          <Copy v-else :size="13" />
          <span>{{ copied ? $t('common.copied') : $t('sqlFormatter.copy') }}</span>
        </button>
        <button class="tool-btn" :title="$t('sqlFormatter.clear')" @click="handleClear">
          <Trash2 :size="13" />
          <span>{{ $t('sqlFormatter.clear') }}</span>
        </button>
      </div>
      <div class="toolbar-right">
        <AppSelect
          :model-value="dialect"
          :options="dialectOptions"
          size="sm"
          :title="$t('sqlFormatter.dialect')"
          @change="dialect = normalizeDialect($event)"
        />
        <AppSelect
          :model-value="indent"
          :options="[
            { value: 2, label: $t('sqlFormatter.indentSpaces', { n: 2 }) },
            { value: 4, label: $t('sqlFormatter.indentSpaces', { n: 4 }) },
          ]"
          size="sm"
          :title="$t('sqlFormatter.indent')"
          @change="indent = Number($event)"
        />
      </div>
    </div>

    <div class="editor-area">
      <CodeEditor
        v-model="content"
        language="sql"
        :sql-dialect="cmDialect"
        :dark="isDark"
        :placeholder="$t('sqlFormatter.editorPlaceholder')"
      />
    </div>

    <div class="status-bar">
      <span v-if="statementCount > 0" class="status-item">
        {{ $t('sqlFormatter.statementCount', { n: statementCount }) }}
      </span>
      <span v-if="content" class="status-item">{{ contentSize }}</span>
      <span class="status-item dialect-tag">{{ $t(`sqlFormatter.dialects.${dialect}`) }}</span>
      <span v-if="error" class="status-error">{{ error }}</span>
      <span v-else-if="statusOk && content" class="status-ok">{{ $t('sqlFormatter.formatted') }}</span>
    </div>
  </div>
</template>

<style scoped>
.sql-formatter {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 10px;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  gap: 8px;
  flex-shrink: 0;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 2px;
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

.tool-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 12px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.1s;
}

.tool-btn:hover:not(:disabled) {
  color: var(--color-text-primary);
  background: var(--color-bg-tertiary);
}

.tool-btn.primary {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  font-weight: 600;
}

.tool-btn.primary:hover:not(:disabled) {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 18%, transparent);
}

.tool-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.tool-btn:disabled:hover {
  background: transparent;
  color: var(--color-text-tertiary);
}

.copied-icon {
  color: var(--color-success, #34c759);
}

.editor-area {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.status-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px 12px;
  border-top: 1px solid var(--color-border-light);
  font-size: 11px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
  min-height: 24px;
}

.status-item {
  white-space: nowrap;
}

.dialect-tag {
  margin-left: auto;
  color: var(--color-accent);
}

.status-error {
  color: var(--color-error, #ff3b30);
}

.status-ok {
  color: var(--color-success, #34c759);
}
</style>
