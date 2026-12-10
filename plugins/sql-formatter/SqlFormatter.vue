<!-- @author ixxxxoooo -->
<!-- SQL 格式化 — 输入 | 输出双栏，多方言语法高亮 + 格式化 / 压缩（对齐原型） -->
<script setup lang="ts">
import type { SqlDialectId } from './sqlDialectUtils';
import { Check, Copy } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import AppSelect from '@/components/common/AppSelect.vue';
import CodeEditor from '@/components/editor/CodeEditor.vue';
import { useCopyFeedback } from '@/composables/useCopyFeedback';
import { useKeyboard } from '@/composables/useKeyboard';
import { logger } from '@/utils/logger';
import { normalizeDialect, SQL_DIALECT_OPTIONS, toCodeMirrorDialect } from './sqlDialectUtils';
import { createSqlWorkerClient } from './sqlWorkerClient';

type Mode = 'format' | 'minify';

/** 输入变化后的自动处理防抖（粘贴首次内容更快响应） */
const FIRST_INPUT_DELAY_MS = 100;
const TYPING_DELAY_MS = 300;

const formatter = createSqlWorkerClient();
const route = useRoute();
const { t } = useI18n();
const { copiedField, copyText } = useCopyFeedback();

/** 插件持久化数据 */
const pluginData = inject<Record<string, string>>('pluginData', {});

const input = ref('');
const output = ref('');
const error = ref<string | null>(null);
const indent = ref(2);
const mode = ref<Mode>('format');
const dialect = ref<SqlDialectId>('mysql');

let runSeq = 0;
let autoTimer: ReturnType<typeof setTimeout> | null = null;

/** 深色主题（驱动 CodeMirror 配色） */
const isDark = ref(document.documentElement.classList.contains('dark'));
let themeObserver: MutationObserver | null = null;

const cmDialect = computed(() => toCodeMirrorDialect(dialect.value));
const dialectOptions = computed(() =>
  SQL_DIALECT_OPTIONS.map(d => ({ value: d.id, label: t(`sqlFormatter.dialects.${d.labelKey}`) })),
);
const indentOptions = [2, 4] as const;
const hasResult = computed(() => !!output.value && !error.value);

function clearAutoTimer(): void {
  if (autoTimer) {
    clearTimeout(autoTimer);
    autoTimer = null;
  }
}

/** 在 Worker 中处理输入，输出到右栏（不改动左栏输入） */
async function run(next: Mode = mode.value): Promise<void> {
  clearAutoTimer();
  mode.value = next;
  const sql = input.value;
  const seq = ++runSeq;
  if (!sql.trim()) {
    output.value = '';
    error.value = null;
    return;
  }
  try {
    const result = await formatter.run({ sql, dialect: dialect.value, indent: indent.value, mode: next });
    if (seq !== runSeq)
      return;
    output.value = result;
    error.value = null;
  }
  catch (e: unknown) {
    if (seq !== runSeq || (e instanceof Error && e.name === 'AbortError'))
      return;
    logger.warn('sql-formatter', 'SQL 转换失败', e);
    error.value = t(next === 'format' ? 'sqlFormatter.formatFailed' : 'sqlFormatter.minifyFailed');
  }
}

watch(input, (value, previous) => {
  pluginData.content = value;
  runSeq++;
  formatter.cancel();
  clearAutoTimer();
  if (!value.trim()) {
    output.value = '';
    error.value = null;
    return;
  }
  const delay = previous?.trim() ? TYPING_DELAY_MS : FIRST_INPUT_DELAY_MS;
  autoTimer = setTimeout(() => void run(), delay);
});

watch(dialect, (value) => {
  pluginData.dialect = value;
  void run();
});
watch(indent, (value) => {
  pluginData.indent = String(value);
  void run();
});

useKeyboard([
  { key: 'f', meta: true, shift: true, handler: () => void run('format'), fireInInput: true },
  { key: 'm', meta: true, shift: true, handler: () => void run('minify'), fireInInput: true },
]);

onMounted(() => {
  const fromQuery
    = (typeof route.query.initialContent === 'string' ? route.query.initialContent : '')
      || (typeof route.query.text === 'string' ? route.query.text : '');
  dialect.value = normalizeDialect(pluginData.dialect);
  const savedIndent = Number(pluginData.indent);
  if (savedIndent === 2 || savedIndent === 4)
    indent.value = savedIndent;
  const init = pluginData.content || fromQuery;
  if (init)
    input.value = init;

  themeObserver = new MutationObserver(() => {
    isDark.value = document.documentElement.classList.contains('dark');
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
});

onUnmounted(() => {
  runSeq++;
  formatter.dispose();
  clearAutoTimer();
  themeObserver?.disconnect();
});
</script>

<template>
  <div class="pl-root">
    <div class="pl-toolbar">
      <AppSelect
        :model-value="dialect"
        :options="dialectOptions"
        size="sm"
        :title="$t('sqlFormatter.dialect')"
        @change="dialect = normalizeDialect($event)"
      />
      <div class="pl-seg" role="group" :title="$t('sqlFormatter.indent')">
        <button v-for="n in indentOptions" :key="n" type="button" :class="{ on: indent === n }" @click="indent = n">
          {{ n }}
        </button>
      </div>
      <button type="button" class="pl-btn primary" :title="$t('sqlFormatter.formatShortcut')" @click="run('format')">
        {{ $t('sqlFormatter.format') }}
      </button>
      <button type="button" class="pl-btn" :title="$t('sqlFormatter.minifyShortcut')" @click="run('minify')">
        {{ $t('sqlFormatter.minify') }}
      </button>
      <button type="button" class="pl-btn" :disabled="!output" @click="copyText(output, 'out')">
        <Check v-if="copiedField === 'out'" :size="14" />
        <Copy v-else :size="14" />
        {{ $t('sqlFormatter.copy') }}
      </button>
      <button type="button" class="pl-btn ghost" :disabled="!input" @click="input = ''">
        {{ $t('sqlFormatter.clear') }}
      </button>
      <span class="pl-grow" />
      <span v-if="error" class="pl-chip bad">{{ error }}</span>
      <span v-else-if="hasResult" class="pl-chip ok">{{ $t('sqlFormatter.formatted') }}</span>
    </div>

    <div class="pl-panes">
      <div class="pl-pane">
        <div class="pl-pane-label">
          {{ $t('sqlFormatter.input') }}
        </div>
        <CodeEditor
          v-model="input"
          class="pane-editor"
          language="sql"
          :sql-dialect="cmDialect"
          :dark="isDark"
          :show-line-numbers="false"
          :placeholder="$t('sqlFormatter.editorPlaceholder')"
        />
      </div>
      <div class="pl-pane">
        <div class="pl-pane-label">
          {{ $t('sqlFormatter.output', { dialect: $t(`sqlFormatter.dialects.${dialect}`) }) }}
        </div>
        <CodeEditor
          :model-value="output"
          class="pane-editor"
          language="sql"
          :sql-dialect="cmDialect"
          :dark="isDark"
          :show-line-numbers="false"
          readonly
        />
      </div>
    </div>

    <div class="pl-foot">
      <span>{{ $t('base64.inputChars', { n: input.length }) }}</span>
      <span>{{ $t('base64.outputChars', { n: output.length }) }}</span>
    </div>
  </div>
</template>

<style scoped>
/* 双栏内的 CodeMirror 占满剩余高度 */
.pane-editor {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
</style>
