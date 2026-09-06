<!-- @author ixxxxoooo -->
<!-- JSON 格式化 — CodeMirror 语法高亮编辑器 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, inject } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty } from '@/services/fasty-api';
import { Copy, Trash2, AlignLeft, Minimize2, Check } from 'lucide-vue-next';
import { formatJson, minifyJson } from '@/services/tauri';
import { useKeyboard } from '@/composables/useKeyboard';
import CodeEditor from '@/components/editor/CodeEditor.vue';

const route = useRoute();
const { t } = useI18n();

/** 插件数据共享（分离窗口时携带数据） */
const pluginData = inject<Record<string, string>>('pluginData', {});

const content = ref('');
const error = ref<string | null>(null);
const indent = ref(2);
const copied = ref(false);
const nodeCount = ref(0);

/** 检测当前是否深色主题 */
const isDark = ref(document.documentElement.classList.contains('dark'));
let themeObserver: MutationObserver | null = null;

let copyTimer: ReturnType<typeof setTimeout> | null = null;

/** 同步 content 到 pluginData 供分离窗口携带 */
watch(content, (val) => { pluginData.content = val; });

/** 内容字节大小 */
const contentSize = computed(() => {
  const bytes = new Blob([content.value]).size;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
});

/**
 * 统计 JSON 节点数
 * @param obj 解析后的 JSON 对象
 * @returns 节点数量
 */
function countNodes(obj: unknown): number {
  if (obj === null || typeof obj !== 'object') return 1;
  if (Array.isArray(obj)) {
    return 1 + obj.reduce<number>((sum, item) => sum + countNodes(item), 0);
  }
  return (
    1 +
    Object.values(obj as Record<string, unknown>).reduce<number>(
      (sum, val) => sum + countNodes(val),
      0,
    )
  );
}

/**
 * JSON 格式化
 */
async function handleFormat() {
  error.value = null;
  if (!content.value.trim()) return;

  try {
    const result = await formatJson(content.value, indent.value);
    if (result.success) {
      content.value = result.data;
      try {
        nodeCount.value = countNodes(JSON.parse(result.data));
      } catch {
        nodeCount.value = 0;
      }
    } else {
      error.value = result.error ?? t('jsonFormatter.formatFailed');
      nodeCount.value = 0;
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('jsonFormatter.formatFailed');
    nodeCount.value = 0;
  }
}

/**
 * JSON 压缩
 */
async function handleMinify() {
  error.value = null;
  if (!content.value.trim()) return;

  try {
    const result = await minifyJson(content.value);
    if (result.success) {
      content.value = result.data;
      try {
        nodeCount.value = countNodes(JSON.parse(result.data));
      } catch {
        nodeCount.value = 0;
      }
    } else {
      error.value = result.error ?? t('jsonFormatter.minifyFailed');
      nodeCount.value = 0;
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('jsonFormatter.minifyFailed');
    nodeCount.value = 0;
  }
}

/**
 * 复制内容到剪贴板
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

/**
 * 清空内容
 */
function handleClear() {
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
    handler: () => { void handleFormat(); },
    fireInInput: true,
  },
  {
    key: 'm',
    meta: true,
    shift: true,
    handler: () => { void handleMinify(); },
    fireInInput: true,
  },
]);

/** 加载初始内容：优先从 pluginData 恢复，有外部传入内容时自动格式化 */
onMounted(() => {
  const fromQuery =
    (typeof route.query.initialContent === 'string' ? route.query.initialContent : '') ||
    (typeof route.query.text === 'string' ? route.query.text : '');
  const init = (pluginData.content || fromQuery) as string;
  if (init) {
    content.value = init;
    // 外部传入（超级面板 / 内容识别直达）时直接格式化选中文本
    void handleFormat();
  }
  // 监听主题变化
  themeObserver = new MutationObserver(() => {
    isDark.value = document.documentElement.classList.contains('dark');
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
});

onUnmounted(() => {
  if (copyTimer) clearTimeout(copyTimer);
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
        <button
          class="tool-btn primary"
          :title="$t('jsonFormatter.formatShortcut')"
          @click="handleFormat"
        >
          <AlignLeft :size="14" />
          <span class="btn-label">{{ $t('jsonFormatter.format') }}</span>
        </button>
        <button class="tool-btn" :title="$t('jsonFormatter.minifyShortcut')" @click="handleMinify">
          <Minimize2 :size="14" />
          <span class="btn-label">{{ $t('jsonFormatter.minify') }}</span>
        </button>
        <button
          class="tool-btn"
          :disabled="!content"
          :title="$t('jsonFormatter.copy')"
          @click="handleCopy"
        >
          <Check v-if="copied" :size="14" class="copied-icon" />
          <Copy v-else :size="14" />
        </button>
        <button class="tool-btn" :title="$t('jsonFormatter.clear')" @click="handleClear">
          <Trash2 :size="14" />
        </button>
      </div>
      <div class="toolbar-right">
        <label class="indent-label">
          {{ $t('jsonFormatter.indent') }}
          <AppSelect
            :model-value="indent"
            :options="[
              { value: 2, label: $t('jsonFormatter.indentSpaces', { n: 2 }) },
              { value: 4, label: $t('jsonFormatter.indentSpaces', { n: 4 }) },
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
  padding: 6px 10px;
  border-bottom: 1px solid var(--color-border-light);
  gap: 8px;
  flex-shrink: 0;
}

.toolbar-left {
  display: flex;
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
  background: var(--color-bg-secondary);
}

.tool-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.tool-btn.primary {
  background: var(--color-accent);
  color: #ffffff;
  border-color: var(--color-accent);
}

.tool-btn.primary:hover {
  background: var(--color-accent-hover);
}

.btn-label {
  line-height: 1;
}

.copied-icon {
  color: var(--color-success);
}

.tool-btn.primary .copied-icon {
  color: #ffffff;
}

.indent-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--color-text-secondary);
}

.indent-select {
  padding: 3px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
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
