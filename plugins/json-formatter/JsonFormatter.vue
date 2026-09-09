<!-- @author ixxxxoooo -->
<!-- JSON 格式化 — CodeMirror 语法高亮编辑器 -->
<script setup lang="ts">
import { AlignLeft, Check, Copy, Minimize2, Trash2 } from 'lucide-vue-next';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import AppSelect from '@/components/common/AppSelect.vue';
import CodeEditor from '@/components/editor/CodeEditor.vue';
import { useKeyboard } from '@/composables/useKeyboard';
import { fasty } from '@/services/fasty-api';
import { formatJson, minifyJson } from '@/services/tauri';
import { logger } from '@/utils/logger';

const route = useRoute();
const { t } = useI18n();

/** 插件数据共享（分离窗口时携带数据） */
const pluginData = inject<Record<string, string>>('pluginData', {});

const content = ref('');
const error = ref<string | null>(null);
const indent = ref(2);
const copied = ref(false);
const nodeCount = ref(0);

/** 内部格式化标志，防止 watch(content) 循环触发 */
let isFormatting = false;
/** 自动格式化防抖定时器 */
let autoFormatTimer: ReturnType<typeof setTimeout> | null = null;

/** 检测当前是否深色主题 */
const isDark = ref(document.documentElement.classList.contains('dark'));
let themeObserver: MutationObserver | null = null;

let copyTimer: ReturnType<typeof setTimeout> | null = null;

/** 同步 content 到 pluginData，并在用户输入后自动触发格式化 */
watch(content, (newVal, oldVal) => {
  pluginData.content = newVal;
  if (isFormatting)
    return;
  if (autoFormatTimer) {
    clearTimeout(autoFormatTimer);
    autoFormatTimer = null;
  }

  if (!newVal.trim()) {
    error.value = null;
    nodeCount.value = 0;
    return;
  }

  // 粘贴/从空到有内容 100ms 快速响应；连续输入 300ms 防抖
  const delay = !oldVal?.trim() && newVal.trim() ? 100 : 300;
  autoFormatTimer = setTimeout(() => {
    void handleFormat();
  }, delay);
});

/** 内容字节大小 */
const contentSize = computed(() => {
  const bytes = new Blob([content.value]).size;
  if (bytes < 1024)
    return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
});

/**
 * 统计 JSON 节点数
 * @param obj 解析后的 JSON 对象
 * @returns 节点数量
 */
function countNodes(obj: unknown): number {
  if (obj === null || typeof obj !== 'object')
    return 1;
  if (Array.isArray(obj)) {
    return 1 + obj.reduce<number>((sum, item) => sum + countNodes(item), 0);
  }
  return 1 + Object.values(obj as Record<string, unknown>).reduce<number>((sum, val) => sum + countNodes(val), 0);
}

/**
 * JSON 格式化
 */
async function handleFormat() {
  if (autoFormatTimer) {
    clearTimeout(autoFormatTimer);
    autoFormatTimer = null;
  }
  error.value = null;
  if (!content.value.trim())
    return;

  try {
    const result = await formatJson(content.value, indent.value);
    if (result.success) {
      if (content.value !== result.data) {
        isFormatting = true;
        content.value = result.data;
        await nextTick();
        isFormatting = false;
      }
      try {
        nodeCount.value = countNodes(JSON.parse(result.data));
      }
      catch (e: unknown) {
        logger.debug('json-formatter', '统计 JSON 节点数失败', e);
        nodeCount.value = 0;
      }
    }
    else {
      error.value = result.error ?? t('jsonFormatter.formatFailed');
      nodeCount.value = 0;
    }
  }
  catch (e: unknown) {
    logger.warn('json-formatter', 'JSON 格式化失败', e);
    error.value = e instanceof Error ? e.message : t('jsonFormatter.formatFailed');
    nodeCount.value = 0;
  }
}

/**
 * JSON 压缩
 */
async function handleMinify() {
  if (autoFormatTimer) {
    clearTimeout(autoFormatTimer);
    autoFormatTimer = null;
  }
  error.value = null;
  if (!content.value.trim())
    return;

  try {
    const result = await minifyJson(content.value);
    if (result.success) {
      if (content.value !== result.data) {
        isFormatting = true;
        content.value = result.data;
        await nextTick();
        isFormatting = false;
      }
      try {
        nodeCount.value = countNodes(JSON.parse(result.data));
      }
      catch (e: unknown) {
        logger.debug('json-formatter', '统计 JSON 节点数失败', e);
        nodeCount.value = 0;
      }
    }
    else {
      error.value = result.error ?? t('jsonFormatter.minifyFailed');
      nodeCount.value = 0;
    }
  }
  catch (e: unknown) {
    logger.warn('json-formatter', 'JSON 压缩失败', e);
    error.value = e instanceof Error ? e.message : t('jsonFormatter.minifyFailed');
    nodeCount.value = 0;
  }
}

/**
 * 复制内容到剪贴板
 */
async function handleCopy() {
  if (!content.value)
    return;
  try {
    await fasty.clipboard.write(content.value);
  }
  catch (e: unknown) {
    logger.warn('json-formatter', '复制到剪贴板失败', e);
    return;
  }
  copied.value = true;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copied.value = false), 1500);
}

/**
 * 清空内容
 */
function handleClear() {
  if (autoFormatTimer) {
    clearTimeout(autoFormatTimer);
    autoFormatTimer = null;
  }
  content.value = '';
  error.value = null;
  nodeCount.value = 0;
}

/** 注册快捷键 */
useKeyboard([
  {
    key: 'f',
    meta: true,
    shift: true,
    handler: () => {
      void handleFormat();
    },
    fireInInput: true,
  },
  {
    key: 'm',
    meta: true,
    shift: true,
    handler: () => {
      void handleMinify();
    },
    fireInInput: true,
  },
]);

/** 加载初始内容：优先从 pluginData 恢复，有外部传入内容时自动格式化 */
onMounted(() => {
  const fromQuery
    = (typeof route.query.initialContent === 'string' ? route.query.initialContent : '')
      || (typeof route.query.text === 'string' ? route.query.text : '');
  const init = (pluginData.content || fromQuery) as string;
  if (init) {
    isFormatting = true;
    content.value = init;
    // 外部传入（超级面板 / 内容识别直达）时直接格式化选中文本
    void handleFormat().finally(() => {
      isFormatting = false;
    });
  }
  // 监听主题变化
  themeObserver = new MutationObserver(() => {
    isDark.value = document.documentElement.classList.contains('dark');
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
});

onUnmounted(() => {
  if (copyTimer)
    clearTimeout(copyTimer);
  if (autoFormatTimer)
    clearTimeout(autoFormatTimer);
  themeObserver?.disconnect();
});

watch(indent, () => {
  if (content.value.trim() && !error.value) {
    void handleFormat();
  }
});
</script>

<template>
  <div class="json-formatter">
    <div class="toolbar">
      <div class="toolbar-left">
        <button class="tool-btn primary" :title="$t('jsonFormatter.formatShortcut')" @click="handleFormat">
          <AlignLeft :size="13" />
          <span>{{ $t('jsonFormatter.format') }}</span>
        </button>
        <button class="tool-btn" :title="$t('jsonFormatter.minifyShortcut')" @click="handleMinify">
          <Minimize2 :size="13" />
          <span>{{ $t('jsonFormatter.minify') }}</span>
        </button>
        <button class="tool-btn" :disabled="!content" :title="$t('jsonFormatter.copy')" @click="handleCopy">
          <Check v-if="copied" :size="13" class="copied-icon" />
          <Copy v-else :size="13" />
          <span>{{ copied ? $t('common.copied') : $t('jsonFormatter.copy') }}</span>
        </button>
        <button class="tool-btn" :title="$t('jsonFormatter.clear')" @click="handleClear">
          <Trash2 :size="13" />
          <span>{{ $t('jsonFormatter.clear') }}</span>
        </button>
      </div>
      <div class="toolbar-right">
        <AppSelect
          :model-value="indent"
          :options="[
            { value: 2, label: $t('jsonFormatter.indentSpaces', { n: 2 }) },
            { value: 4, label: $t('jsonFormatter.indentSpaces', { n: 4 }) },
          ]"
          size="sm"
          :title="$t('jsonFormatter.indent')"
          @change="indent = Number($event)"
        />
      </div>
    </div>

    <div class="editor-area">
      <CodeEditor
        v-model="content"
        language="json"
        :dark="isDark"
        :placeholder="$t('jsonFormatter.editorPlaceholder')"
      />
    </div>

    <div class="status-bar">
      <span v-if="nodeCount > 0" class="status-item">{{ $t('jsonFormatter.nodeCount', { n: nodeCount }) }}</span>
      <span v-if="content" class="status-item">{{ contentSize }}</span>
      <span v-if="error" class="status-error">{{ error }}</span>
      <span v-else-if="content && !error" class="status-ok">{{ $t('jsonFormatter.validJson') }}</span>
    </div>
  </div>
</template>

<style scoped>
.json-formatter {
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
  overflow: hidden;
}

.status-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 4px 12px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  font-size: 11px;
  flex-shrink: 0;
}

.status-item {
  color: var(--color-text-tertiary);
}

.status-ok {
  color: var(--color-success);
  margin-left: auto;
}

.status-error {
  color: var(--color-error);
  font-family: var(--font-mono);
  margin-left: auto;
  max-width: 60%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
