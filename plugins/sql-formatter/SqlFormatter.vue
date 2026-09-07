<!-- @author ixxxxoooo -->
<!-- SQL 格式化 — 多方言语法高亮 + 格式化/压缩 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, inject } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty } from '@/services/fasty-api';
import { Copy, Trash2, AlignLeft, Minimize2, Check } from 'lucide-vue-next';
import { useKeyboard } from '@/composables/useKeyboard';
import CodeEditor from '@/components/editor/CodeEditor.vue';
import {
  SQL_DIALECT_OPTIONS,
  formatSql,
  minifySql,
  normalizeDialect,
  toCodeMirrorDialect,
  type SqlDialectId,
} from './sqlFormatUtils';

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

/** 检测当前是否深色主题 */
const isDark = ref(document.documentElement.classList.contains('dark'));
let themeObserver: MutationObserver | null = null;
let copyTimer: ReturnType<typeof setTimeout> | null = null;

/** 同步到 pluginData */
watch(content, (val) => { pluginData.content = val; });
watch(dialect, (val) => { pluginData.dialect = val; });
watch(indent, (val) => { pluginData.indent = String(val); });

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
  error.value = null;
  statusOk.value = false;
  if (!content.value.trim()) return;

  try {
    content.value = formatSql(content.value, dialect.value, indent.value);
    statusOk.value = true;
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('sqlFormatter.formatFailed');
  }
}

/**
 * 压缩 SQL
 */
function handleMinify() {
  error.value = null;
  statusOk.value = false;
  if (!content.value.trim()) return;

  try {
    content.value = minifySql(content.value, dialect.value);
    statusOk.value = true;
  } catch (e) {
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
  } catch {
    return;
  }
  copied.value = true;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copied.value = false), 1500);
}

/** 清空 */
function handleClear() {
  content.value = '';
  error.value = null;
  statusOk.value = false;
}

useKeyboard([
  {
    key: 'f',
    meta: true,
    shift: true,
    handler: () => { handleFormat(); },
    fireInInput: true,
  },
  {
    key: 'm',
    meta: true,
    shift: true,
    handler: () => { handleMinify(); },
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
    content.value = init;
    // 外部传入内容时自动格式化
    handleFormat();
  }

  themeObserver = new MutationObserver(() => {
    isDark.value = document.documentElement.classList.contains('dark');
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
});

onUnmounted(() => {
  if (copyTimer) clearTimeout(copyTimer);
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
        <button
          class="tool-btn primary"
          :title="$t('sqlFormatter.formatShortcut')"
          @click="handleFormat"
        >
          <AlignLeft :size="14" />
          <span class="btn-label">{{ $t('sqlFormatter.format') }}</span>
        </button>
        <button
          class="tool-btn"
          :title="$t('sqlFormatter.minifyShortcut')"
          @click="handleMinify"
        >
          <Minimize2 :size="14" />
          <span class="btn-label">{{ $t('sqlFormatter.minify') }}</span>
        </button>
        <button
          class="tool-btn"
          :disabled="!content"
          :title="$t('sqlFormatter.copy')"
          @click="handleCopy"
        >
          <Check v-if="copied" :size="14" class="copied-icon" />
          <Copy v-else :size="14" />
        </button>
        <button class="tool-btn" :title="$t('sqlFormatter.clear')" @click="handleClear">
          <Trash2 :size="14" />
        </button>
      </div>
      <div class="toolbar-right">
        <label class="opt-label">
          {{ $t('sqlFormatter.dialect') }}
          <AppSelect
            :model-value="dialect"
            :options="dialectOptions"
            size="sm"
            @change="dialect = normalizeDialect($event)"
          />
        </label>
        <label class="opt-label">
          {{ $t('sqlFormatter.indent') }}
          <AppSelect
            :model-value="indent"
            :options="[
              { value: 2, label: $t('sqlFormatter.indentSpaces', { n: 2 }) },
              { value: 4, label: $t('sqlFormatter.indentSpaces', { n: 4 }) },
            ]"
            size="sm"
            @change="indent = Number($event)"
          />
        </label>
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
  padding: 6px 10px;
  border-bottom: 1px solid var(--color-border-light);
  gap: 8px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.toolbar-left,
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 4px;
}

.tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 5px 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.1s ease;
}

.tool-btn:hover:not(:disabled) {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.tool-btn.primary {
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: #fff;
}

.tool-btn.primary:hover:not(:disabled) {
  opacity: 0.9;
  color: #fff;
}

.tool-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn-label {
  font-size: 12px;
}

.copied-icon {
  color: var(--color-success, #34c759);
}

.opt-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--color-text-secondary);
  white-space: nowrap;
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
