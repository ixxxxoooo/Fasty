<!-- @author ixxxxoooo -->
<!-- Base64 编解码工具 — 验证插件系统的示例插件 -->
<script setup lang="ts">
import { ArrowRightLeft, Binary, Check, Copy, Trash2 } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useKeyboard } from '@/composables/useKeyboard';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const route = useRoute();
const { t } = useI18n();

/** 插件数据共享（分离窗口时携带数据） */
const pluginData = inject<Record<string, string>>('pluginData', {});

const content = ref('');
const mode = ref<'encode' | 'decode'>('encode');

/** 同步到 pluginData */
watch(content, (val) => {
  pluginData.content = val;
});
const error = ref<string | null>(null);
const copied = ref(false);

let copyTimer: ReturnType<typeof setTimeout> | null = null;

/** 内容字节大小 */
const contentSize = computed(() => {
  const bytes = new Blob([content.value]).size;
  if (bytes < 1024)
    return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
});

/** 切换编解码模式 */
function toggleMode() {
  mode.value = mode.value === 'encode' ? 'decode' : 'encode';
  error.value = null;
}

/** 执行 Base64 编码 */
async function handleEncode() {
  error.value = null;
  if (!content.value.trim())
    return;

  try {
    const result = (await fasty.tools.base64Encode(content.value)) as {
      success: boolean
      data: string
      error?: string
    };
    if (result.success) {
      content.value = result.data;
    }
    else {
      error.value = result.error ?? t('base64.encodeFailed');
    }
  }
  catch (e: unknown) {
    logger.warn('base64-codec', 'Base64 编码失败', e);
    error.value = e instanceof Error ? e.message : t('base64.encodeFailed');
  }
}

/** 执行 Base64 解码 */
async function handleDecode() {
  error.value = null;
  if (!content.value.trim())
    return;

  try {
    const result = (await fasty.tools.base64Decode(content.value)) as {
      success: boolean
      data: string
      error?: string
    };
    if (result.success) {
      content.value = result.data;
    }
    else {
      error.value = result.error ?? t('base64.decodeFailed');
    }
  }
  catch (e: unknown) {
    logger.warn('base64-codec', 'Base64 解码失败', e);
    error.value = e instanceof Error ? e.message : t('base64.decodeFailed');
  }
}

/** 执行当前模式操作 */
async function handleTransform() {
  if (mode.value === 'encode') {
    await handleEncode();
  }
  else {
    await handleDecode();
  }
}

/** 复制内容到剪贴板 */
async function handleCopy() {
  if (!content.value)
    return;
  try {
    await fasty.clipboard.write(content.value);
    copied.value = true;
    if (copyTimer)
      clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copied.value = false), 1500);
  }
  catch (e: unknown) {
    logger.warn('base64-codec', '复制到剪贴板失败', e);
  }
}

/** 清空内容 */
function handleClear() {
  content.value = '';
  error.value = null;
}

useKeyboard([
  {
    key: 'Enter',
    meta: true,
    handler: () => {
      void handleTransform();
    },
    fireInInput: true,
  },
  {
    key: 't',
    meta: true,
    shift: true,
    handler: () => toggleMode(),
    fireInInput: true,
  },
]);

onMounted(() => {
  if (pluginData.content) {
    content.value = pluginData.content;
  }
  else {
    const initial
      = (typeof route.query.initialContent === 'string' ? route.query.initialContent : '')
        || (typeof route.query.text === 'string' ? route.query.text : '');
    if (initial) {
      content.value = initial;
    }
  }
});

onUnmounted(() => {
  if (copyTimer)
    clearTimeout(copyTimer);
});
</script>

<template>
  <div class="base64-codec">
    <div class="toolbar">
      <div class="toolbar-left">
        <div class="mode-switch">
          <button class="mode-btn" :class="[{ active: mode === 'encode' }]" @click="mode = 'encode'">
            {{ $t('base64.encode') }}
          </button>
          <button class="mode-btn" :class="[{ active: mode === 'decode' }]" @click="mode = 'decode'">
            {{ $t('base64.decode') }}
          </button>
        </div>
        <button class="tool-btn primary" :title="$t('base64.transformShortcut')" @click="handleTransform">
          <Binary :size="14" />
          <span class="btn-label">{{ mode === 'encode' ? $t('base64.encode') : $t('base64.decode') }}</span>
        </button>
        <button class="tool-btn" :title="$t('base64.switchMode')" @click="toggleMode">
          <ArrowRightLeft :size="14" />
        </button>
        <button class="tool-btn" :disabled="!content" :title="$t('base64.copy')" @click="handleCopy">
          <Check v-if="copied" :size="14" class="copied-icon" />
          <Copy v-else :size="14" />
        </button>
        <button class="tool-btn" :title="$t('base64.clear')" @click="handleClear">
          <Trash2 :size="14" />
        </button>
      </div>
    </div>

    <div class="editor-area">
      <textarea
        v-model="content"
        class="editor-textarea"
        :placeholder="mode === 'encode' ? $t('base64.encodePlaceholder') : $t('base64.decodePlaceholder')"
        spellcheck="false"
      />
    </div>

    <div class="status-bar">
      <span v-if="content" class="status-item">{{ contentSize }}</span>
      <span v-if="error" class="status-error">{{ error }}</span>
      <span v-else-if="content && !error" class="status-ok">
        {{ mode === 'encode' ? $t('base64.readyEncode') : $t('base64.readyDecode') }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.base64-codec {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-bottom: 0.5px solid var(--color-separator);
  gap: 8px;
  flex-shrink: 0;
}

.toolbar-left {
  display: flex;
  gap: 4px;
  align-items: center;
}

.mode-switch {
  display: flex;
  gap: 2px;
  margin-right: 4px;
}

/* 无边框 Tab 切换，对齐剪贴板分类标签风格 */
.mode-btn {
  padding: 4px 10px;
  height: 26px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
  border-radius: var(--radius-sm);
  cursor: pointer;
  white-space: nowrap;
  transition: all var(--duration-fast);
}

.mode-btn:hover {
  color: var(--color-text-primary);
  background: var(--color-bg-tertiary);
}

.mode-btn.active {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  font-weight: 600;
}

/* 纯图标幽灵按钮（26×26，无描边） */
.tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all var(--duration-fast);
  flex-shrink: 0;
}

.tool-btn:hover:not(:disabled) {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.tool-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

/* 主转换按钮保留文字 + 半透明强调色 */
.tool-btn.primary {
  width: auto;
  padding: 0 10px;
  gap: 4px;
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  font-size: var(--text-sm);
  font-weight: 600;
}

.tool-btn.primary:hover:not(:disabled) {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 18%, transparent);
}

.btn-label {
  line-height: 1;
  white-space: nowrap;
}

.copied-icon {
  color: var(--color-success);
}

.editor-area {
  flex: 1;
  overflow: hidden;
  display: flex;
}

.editor-textarea {
  flex: 1;
  border: none;
  outline: none;
  padding: 12px;
  resize: none;
  font-family: var(--font-mono);
  font-size: var(--text-base);
  line-height: 1.6;
  color: var(--color-text-primary);
  background: var(--color-bg-primary);
  user-select: text;
}

.status-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 4px 12px;
  border-top: 0.5px solid var(--color-separator);
  background: var(--color-bg-secondary);
  font-size: var(--text-xs);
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
