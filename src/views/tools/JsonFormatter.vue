<!-- @author ygw -->
<script setup lang="ts">
import { ref } from 'vue';
import { Copy, Trash2, AlignLeft, Minimize2 } from 'lucide-vue-next';
import { formatJson, minifyJson } from '@/services/tauri';

const input = ref('');
const output = ref('');
const error = ref<string | null>(null);
const indent = ref(2);
const copied = ref(false);

/** JSON 格式化 */
async function handleFormat() {
  error.value = null;
  output.value = '';
  try {
    const result = await formatJson(input.value, indent.value);
    if (result.success) {
      output.value = result.data;
    } else {
      error.value = result.error ?? '格式化失败';
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '格式化失败';
  }
}

/** JSON 压缩 */
async function handleMinify() {
  error.value = null;
  output.value = '';
  try {
    const result = await minifyJson(input.value);
    if (result.success) {
      output.value = result.data;
    } else {
      error.value = result.error ?? '压缩失败';
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '压缩失败';
  }
}

/** 复制结果到剪贴板 */
async function handleCopy() {
  if (!output.value) return;
  await navigator.clipboard.writeText(output.value);
  copied.value = true;
  setTimeout(() => (copied.value = false), 1500);
}

/** 清空输入输出 */
function handleClear() {
  input.value = '';
  output.value = '';
  error.value = null;
}
</script>

<template>
  <div class="json-formatter">
    <div class="toolbar">
      <div class="toolbar-left">
        <button class="tool-btn primary" @click="handleFormat">
          <AlignLeft :size="14" />
          格式化
        </button>
        <button class="tool-btn" @click="handleMinify">
          <Minimize2 :size="14" />
          压缩
        </button>
        <button class="tool-btn" :disabled="!output" @click="handleCopy">
          <Copy :size="14" />
          {{ copied ? '已复制' : '复制' }}
        </button>
        <button class="tool-btn" @click="handleClear">
          <Trash2 :size="14" />
          清空
        </button>
      </div>
      <div class="toolbar-right">
        <label class="indent-label">
          缩进
          <select v-model.number="indent" class="indent-select">
            <option :value="2">2 空格</option>
            <option :value="4">4 空格</option>
          </select>
        </label>
      </div>
    </div>

    <div class="editor-panels">
      <div class="panel">
        <div class="panel-header">输入</div>
        <textarea
          v-model="input"
          class="panel-textarea"
          placeholder='粘贴 JSON，如 {"name": "Fasty"}'
          spellcheck="false"
        />
      </div>
      <div class="panel">
        <div class="panel-header">输出</div>
        <textarea
          :value="output"
          class="panel-textarea output"
          readonly
          placeholder="格式化结果将显示在这里"
        />
      </div>
    </div>

    <div v-if="error" class="error-bar">
      {{ error }}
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
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border-light);
  gap: 8px;
}

.toolbar-left {
  display: flex;
  gap: 6px;
}

.tool-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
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

.indent-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--color-text-secondary);
}

.indent-select {
  padding: 4px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
}

.editor-panels {
  flex: 1;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  background: var(--color-border-light);
  overflow: hidden;
}

.panel {
  display: flex;
  flex-direction: column;
  background: var(--color-bg-primary);
  overflow: hidden;
}

.panel-header {
  padding: 6px 12px;
  font-size: 11px;
  font-weight: 500;
  color: var(--color-text-tertiary);
  background: var(--color-bg-secondary);
  border-bottom: 1px solid var(--color-border-light);
}

.panel-textarea {
  flex: 1;
  border: none;
  outline: none;
  padding: 12px;
  resize: none;
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.5;
  color: var(--color-text-primary);
  background: transparent;
  user-select: text;
}

.panel-textarea.output {
  color: var(--color-text-secondary);
}

.error-bar {
  padding: 8px 12px;
  background: color-mix(in srgb, var(--color-error) 10%, transparent);
  color: var(--color-error);
  font-size: 12px;
  font-family: var(--font-mono);
  border-top: 1px solid var(--color-error);
}
</style>
