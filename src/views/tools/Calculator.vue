<!-- @author ygw -->
<!-- 计算稿纸 — 多行输入实时计算，支持变量赋值 -->
<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { Copy, Trash2, ChevronDown, ChevronUp, Check } from 'lucide-vue-next';
import { calculate } from '@/services/tauri';

interface LineResult {
  lineIndex: number;
  expression: string;
  result: string | null;
  error: string | null;
}

const input = ref('');
const lineResults = ref<LineResult[]>([]);
const variables = ref<Record<string, number>>({});
const historyExpanded = ref(false);
const history = ref<Array<{ expression: string; result: string }>>([]);
const copiedIndex = ref<number | null>(null);

/** 输入行列表 */
const lines = computed(() => input.value.split('\n'));

/** 是否为变量赋值行 */
function isAssignment(line: string): boolean {
  return /^\s*[a-zA-Z_]\w*\s*=/.test(line);
}

/**
 * 替换表达式中的变量引用
 * @param expr 原始表达式
 * @returns 替换后的表达式
 */
function substituteVariables(expr: string): string {
  return expr.replace(/\b([a-zA-Z_]\w*)\b/g, (match) => {
    if (match in variables.value) {
      return String(variables.value[match]);
    }
    return match;
  });
}

/**
 * 计算单行表达式
 * @param line 行内容
 * @param index 行索引
 */
async function evaluateLine(line: string, index: number) {
  const trimmed = line.trim();
  if (!trimmed) {
    updateLineResult(index, trimmed, null, null);
    return;
  }

  // 变量赋值
  const assignMatch = trimmed.match(/^([a-zA-Z_]\w*)\s*=\s*(.+)$/);
  if (assignMatch) {
    const varName = assignMatch[1];
    const expr = substituteVariables(assignMatch[2]);
    try {
      const res = await calculate(expr);
      if (res.success) {
        variables.value[varName] = parseFloat(res.data);
        updateLineResult(index, trimmed, res.data, null);
        addToHistory(trimmed, res.data);
      } else {
        updateLineResult(index, trimmed, null, res.error ?? '计算失败');
      }
    } catch (e) {
      updateLineResult(index, trimmed, null, e instanceof Error ? e.message : '计算失败');
    }
    return;
  }

  // 普通表达式
  const expr = substituteVariables(trimmed);
  try {
    const res = await calculate(expr);
    if (res.success) {
      updateLineResult(index, trimmed, res.data, null);
      addToHistory(trimmed, res.data);
    } else {
      updateLineResult(index, trimmed, null, res.error ?? '计算失败');
    }
  } catch (e) {
    updateLineResult(index, trimmed, null, e instanceof Error ? e.message : '计算失败');
  }
}

/**
 * 更新行计算结果
 */
function updateLineResult(
  index: number,
  expression: string,
  result: string | null,
  error: string | null,
) {
  const existing = lineResults.value.findIndex((r) => r.lineIndex === index);
  const entry: LineResult = { lineIndex: index, expression, result, error };
  if (existing >= 0) {
    lineResults.value[existing] = entry;
  } else {
    lineResults.value.push(entry);
  }
}

/**
 * 添加到历史记录
 */
function addToHistory(expression: string, result: string) {
  const last = history.value[0];
  if (last && last.expression === expression && last.result === result) return;
  history.value.unshift({ expression, result });
  if (history.value.length > 50) history.value.pop();
}

/**
 * 获取行结果
 * @param index 行索引
 */
function getLineResult(index: number): LineResult | undefined {
  return lineResults.value.find((r) => r.lineIndex === index);
}

/**
 * 复制结果
 * @param result 结果文本
 * @param index 行索引
 */
async function copyResult(result: string, index: number) {
  await navigator.clipboard.writeText(result);
  copiedIndex.value = index;
  setTimeout(() => (copiedIndex.value = null), 1500);
}

/** 清空输入和状态 */
function handleClear() {
  input.value = '';
  lineResults.value = [];
  variables.value = {};
}

/** 防抖计算所有行 */
let evalTimer: ReturnType<typeof setTimeout> | null = null;
watch(input, () => {
  if (evalTimer) clearTimeout(evalTimer);
  evalTimer = setTimeout(async () => {
    variables.value = {};
    lineResults.value = [];
    for (let i = 0; i < lines.value.length; i++) {
      await evaluateLine(lines.value[i], i);
    }
  }, 200);
});
</script>

<template>
  <div class="calc-pad">
    <div class="calc-header">
      <span class="calc-title">计算稿纸</span>
      <button class="clear-btn" @click="handleClear">
        <Trash2 :size="14" />
        清空
      </button>
    </div>

    <div class="calc-body">
      <!-- 左侧输入 -->
      <div class="input-panel">
        <textarea
          v-model="input"
          class="calc-textarea"
          placeholder="输入表达式，每行一个&#10;a = 10&#10;b = a * 2&#10;a + b"
          spellcheck="false"
        />
      </div>

      <!-- 右侧结果 -->
      <div class="result-panel">
        <div
          v-for="(line, index) in lines"
          :key="index"
          class="result-line"
          :class="{ empty: !line.trim() }"
        >
          <template v-if="line.trim()">
            <span
              v-if="getLineResult(index)?.result"
              class="result-value"
              @click="copyResult(getLineResult(index)!.result!, index)"
            >
              {{ getLineResult(index)?.result }}
              <Check v-if="copiedIndex === index" :size="12" class="copied-icon" />
              <Copy v-else :size="12" class="copy-icon" />
            </span>
            <span v-else-if="getLineResult(index)?.error" class="result-error">
              {{ getLineResult(index)?.error }}
            </span>
            <span v-else class="result-pending">...</span>
          </template>
        </div>
      </div>
    </div>

    <!-- 历史记录 -->
    <div v-if="history.length > 0" class="history-section">
      <button class="history-toggle" @click="historyExpanded = !historyExpanded">
        <component :is="historyExpanded ? ChevronUp : ChevronDown" :size="14" />
        历史记录 ({{ history.length }})
      </button>
      <ul v-if="historyExpanded" class="history-list">
        <li v-for="(item, index) in history" :key="index" class="history-item">
          <span class="history-expr">{{ item.expression }}</span>
          <span class="history-eq">=</span>
          <span class="history-result">{{ item.result }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.calc-pad {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.calc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}

.calc-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.clear-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.clear-btn:hover {
  background: var(--color-bg-secondary);
}

.calc-body {
  flex: 1;
  display: grid;
  grid-template-columns: 1fr 160px;
  overflow: hidden;
}

.input-panel {
  overflow: hidden;
  border-right: 1px solid var(--color-border-light);
}

.calc-textarea {
  width: 100%;
  height: 100%;
  border: none;
  outline: none;
  padding: 16px;
  resize: none;
  font-family: var(--font-mono);
  font-size: 14px;
  line-height: 1.8;
  color: var(--color-text-primary);
  background: var(--color-bg-primary);
  user-select: text;
}

.result-panel {
  overflow-y: auto;
  padding: 16px 12px;
  background: var(--color-bg-secondary);
}

.result-line {
  height: 25.2px;
  line-height: 25.2px;
  margin-bottom: 0;
  font-family: var(--font-mono);
  font-size: 14px;
}

.result-line.empty {
  height: 25.2px;
}

.result-value {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--color-accent);
  font-weight: 500;
  cursor: pointer;
  padding: 0 4px;
  border-radius: var(--radius-sm);
  transition: background 0.1s ease;
}

.result-value:hover {
  background: var(--color-bg-tertiary);
}

.copy-icon {
  opacity: 0;
  color: var(--color-text-tertiary);
  transition: opacity 0.1s ease;
}

.result-value:hover .copy-icon {
  opacity: 1;
}

.copied-icon {
  color: var(--color-success);
}

.result-error {
  color: var(--color-error);
  font-size: 12px;
}

.result-pending {
  color: var(--color-text-tertiary);
}

.history-section {
  border-top: 1px solid var(--color-border-light);
  flex-shrink: 0;
}

.history-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 8px 16px;
  border: none;
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  font-size: 12px;
  cursor: pointer;
  text-align: left;
}

.history-toggle:hover {
  background: var(--color-bg-tertiary);
}

.history-list {
  list-style: none;
  max-height: 160px;
  overflow-y: auto;
}

.history-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 16px;
  font-family: var(--font-mono);
  font-size: 12px;
  border-bottom: 1px solid var(--color-border-light);
}

.history-expr {
  color: var(--color-text-secondary);
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-eq {
  color: var(--color-text-tertiary);
}

.history-result {
  color: var(--color-accent);
  font-weight: 500;
}
</style>
