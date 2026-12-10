<!-- @author ixxxxoooo -->
<!-- JSON 格式化 — 输入 | 输出双栏，CodeMirror 语法高亮，格式化 / 压缩（对齐原型） -->
<script setup lang="ts">
import { Check, Copy } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import CodeEditor from '@/components/editor/CodeEditor.vue';
import { useCopyFeedback } from '@/composables/useCopyFeedback';
import { useKeyboard } from '@/composables/useKeyboard';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

type Mode = 'format' | 'minify';

interface ToolResult {
  success: boolean
  data: string
  error?: string
}

/** 缩进可选值 */
const INDENT_OPTIONS = [2, 4] as const;
/** 粘贴首次内容 / 连续输入时的自动处理延迟 */
const FIRST_INPUT_DELAY_MS = 100;
const TYPING_DELAY_MS = 300;

const route = useRoute();
const { t } = useI18n();
const { copiedField, copyText } = useCopyFeedback();

/** 插件数据共享（分离窗口时携带数据） */
const pluginData = inject<Record<string, string>>('pluginData', {});

const input = ref('');
const output = ref('');
const error = ref<string | null>(null);
const indent = ref<number>(2);
const mode = ref<Mode>('format');
const nodeCount = ref(0);

/** 防止慢请求覆盖新结果的自增序号 */
let runSeq = 0;
let autoTimer: ReturnType<typeof setTimeout> | null = null;

/** 深色主题（驱动 CodeMirror 配色） */
const isDark = ref(document.documentElement.classList.contains('dark'));
let themeObserver: MutationObserver | null = null;

const hasResult = computed(() => !!output.value && !error.value);

/** 递归统计 JSON 节点数 */
function countNodes(value: unknown): number {
  if (value === null || typeof value !== 'object')
    return 1;
  const children = Array.isArray(value) ? value : Object.values(value as Record<string, unknown>);
  return 1 + children.reduce<number>((sum, item) => sum + countNodes(item), 0);
}

function clearAutoTimer(): void {
  if (autoTimer) {
    clearTimeout(autoTimer);
    autoTimer = null;
  }
}

/** 重置输出区状态 */
function resetOutput(): void {
  output.value = '';
  error.value = null;
  nodeCount.value = 0;
}

/** 处理输入并写入右栏（不改动左栏输入） */
async function run(next: Mode = mode.value): Promise<void> {
  clearAutoTimer();
  mode.value = next;
  const text = input.value;
  const seq = ++runSeq;
  if (!text.trim()) {
    resetOutput();
    return;
  }
  const failKey = next === 'format' ? 'jsonFormatter.formatFailed' : 'jsonFormatter.minifyFailed';
  try {
    const result = (await (next === 'format'
      ? fasty.tools.formatJson(text, indent.value)
      : fasty.tools.minifyJson(text))) as ToolResult;
    if (seq !== runSeq)
      return;
    if (!result.success) {
      output.value = '';
      nodeCount.value = 0;
      error.value = result.error ?? t(failKey);
      return;
    }
    output.value = result.data;
    error.value = null;
    try {
      nodeCount.value = countNodes(JSON.parse(result.data));
    }
    catch (e: unknown) {
      logger.debug('json-formatter', '统计 JSON 节点数失败', e);
      nodeCount.value = 0;
    }
  }
  catch (e: unknown) {
    if (seq !== runSeq)
      return;
    logger.warn('json-formatter', 'JSON 处理失败', e);
    output.value = '';
    nodeCount.value = 0;
    error.value = e instanceof Error ? e.message : t(failKey);
  }
}

watch(input, (value, previous) => {
  pluginData.content = value;
  runSeq++;
  clearAutoTimer();
  if (!value.trim()) {
    resetOutput();
    return;
  }
  const delay = previous?.trim() ? TYPING_DELAY_MS : FIRST_INPUT_DELAY_MS;
  autoTimer = setTimeout(() => void run(), delay);
});

watch(indent, () => {
  if (mode.value === 'format')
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
  clearAutoTimer();
  themeObserver?.disconnect();
});
</script>

<template>
  <div class="pl-root">
    <div class="pl-toolbar">
      <div class="pl-seg" role="group" :title="$t('jsonFormatter.indent')">
        <button v-for="n in INDENT_OPTIONS" :key="n" type="button" :class="{ on: indent === n }" @click="indent = n">
          {{ $t('jsonFormatter.indentSpaces', { n }) }}
        </button>
      </div>
      <button type="button" class="pl-btn primary" :title="$t('jsonFormatter.formatShortcut')" @click="run('format')">
        {{ $t('jsonFormatter.format') }}
      </button>
      <button type="button" class="pl-btn" :title="$t('jsonFormatter.minifyShortcut')" @click="run('minify')">
        {{ $t('jsonFormatter.minify') }}
      </button>
      <button type="button" class="pl-btn" :disabled="!output" @click="copyText(output, 'out')">
        <Check v-if="copiedField === 'out'" :size="14" />
        <Copy v-else :size="14" />
        {{ $t('jsonFormatter.copy') }}
      </button>
      <button type="button" class="pl-btn ghost" :disabled="!input" @click="input = ''">
        {{ $t('jsonFormatter.clear') }}
      </button>
      <span class="pl-grow" />
      <span v-if="input && error" class="pl-chip bad">{{ $t('jsonFormatter.invalidJson') }}</span>
      <span v-else-if="hasResult" class="pl-chip ok">{{ $t('jsonFormatter.validJson') }}</span>
    </div>

    <div class="pl-panes">
      <div class="pl-pane">
        <div class="pl-pane-label">
          {{ $t('jsonFormatter.input') }}
        </div>
        <CodeEditor
          v-model="input"
          class="pane-editor"
          language="json"
          :dark="isDark"
          :show-line-numbers="false"
          :placeholder="$t('jsonFormatter.editorPlaceholder')"
        />
      </div>
      <div class="pl-pane">
        <div class="pl-pane-label">
          {{ $t('jsonFormatter.output') }}
        </div>
        <pre v-if="error" class="err json-error">{{ error }}</pre>
        <CodeEditor
          v-else
          :model-value="output"
          class="pane-editor"
          language="json"
          :dark="isDark"
          :show-line-numbers="false"
          readonly
        />
      </div>
    </div>

    <div class="pl-foot">
      <span>
        {{ $t('base64.inputChars', { n: input.length }) }}
        <template v-if="nodeCount > 0"> · {{ $t('jsonFormatter.nodeCount', { n: nodeCount }) }}</template>
      </span>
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
.json-error {
  flex: 1;
  margin: 0;
  padding: var(--space-3) var(--space-6);
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  white-space: pre-wrap;
}
</style>
