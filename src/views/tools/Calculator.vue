<!-- @author ygw -->
<!-- 计算器工具 — 支持 +, -, *, /, ^, () 运算 -->
<script setup lang="ts">
import { ref } from 'vue';
import { Calculator as CalcIcon, Trash2, Copy } from 'lucide-vue-next';
import { calculate } from '@/services/tauri';

const expression = ref('');
const result = ref('');
const error = ref<string | null>(null);
const isCalculating = ref(false);
const copied = ref(false);
const history = ref<Array<{ expression: string; result: string }>>([]);

/** 执行计算 */
async function handleCalculate() {
  const expr = expression.value.trim();
  if (!expr) return;

  error.value = null;
  result.value = '';
  isCalculating.value = true;

  try {
    const res = await calculate(expr);
    if (res.success) {
      result.value = res.data;
      history.value.unshift({ expression: expr, result: res.data });
      if (history.value.length > 20) {
        history.value.pop();
      }
    } else {
      error.value = res.error ?? '计算失败';
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '计算失败';
  } finally {
    isCalculating.value = false;
  }
}

/** 复制结果 */
async function handleCopy() {
  if (!result.value) return;
  await navigator.clipboard.writeText(result.value);
  copied.value = true;
  setTimeout(() => (copied.value = false), 1500);
}

/** 清空 */
function handleClear() {
  expression.value = '';
  result.value = '';
  error.value = null;
}

/**
 * 使用历史记录
 * @param item 历史条目
 */
function useHistory(item: { expression: string; result: string }) {
  expression.value = item.expression;
  result.value = item.result;
}
</script>

<template>
  <div class="calculator">
    <div class="calc-main">
      <div class="input-section">
        <label class="input-label">表达式</label>
        <input
          v-model="expression"
          type="text"
          class="calc-input"
          placeholder="输入数学表达式，如 2 + 3 * 4"
          spellcheck="false"
          @keyup.enter="handleCalculate"
        />
        <div class="input-hint">
          支持 +, -, *, /, ^, () 运算
        </div>
      </div>

      <div class="action-row">
        <button
          class="calc-btn primary"
          :disabled="isCalculating || !expression.trim()"
          @click="handleCalculate"
        >
          <CalcIcon :size="14" />
          {{ isCalculating ? '计算中...' : '计算' }}
        </button>
        <button
          class="calc-btn"
          :disabled="!result"
          @click="handleCopy"
        >
          <Copy :size="14" />
          {{ copied ? '已复制' : '复制结果' }}
        </button>
        <button class="calc-btn" @click="handleClear">
          <Trash2 :size="14" />
          清空
        </button>
      </div>

      <div v-if="result" class="result-section">
        <label class="input-label">结果</label>
        <div class="result-value">{{ result }}</div>
      </div>

      <div v-if="error" class="error-bar">{{ error }}</div>
    </div>

    <div v-if="history.length > 0" class="history-section">
      <div class="history-header">历史记录</div>
      <ul class="history-list">
        <li
          v-for="(item, index) in history"
          :key="index"
          class="history-item"
          @click="useHistory(item)"
        >
          <span class="history-expr">{{ item.expression }}</span>
          <span class="history-eq">=</span>
          <span class="history-result">{{ item.result }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.calculator {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.calc-main {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.input-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.input-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-secondary);
}

.calc-input {
  padding: 12px 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 18px;
  font-family: var(--font-mono);
  user-select: text;
}

.calc-input:focus {
  outline: none;
  border-color: var(--color-accent);
}

.input-hint {
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.action-row {
  display: flex;
  gap: 8px;
}

.calc-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 13px;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.calc-btn:hover:not(:disabled) {
  background: var(--color-bg-secondary);
}

.calc-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.calc-btn.primary {
  background: var(--color-accent);
  color: #ffffff;
  border-color: var(--color-accent);
}

.calc-btn.primary:hover:not(:disabled) {
  background: var(--color-accent-hover);
}

.result-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.result-value {
  padding: 12px 14px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  font-size: 24px;
  font-family: var(--font-mono);
  color: var(--color-accent);
  user-select: text;
}

.error-bar {
  padding: 8px 12px;
  background: color-mix(in srgb, var(--color-error) 10%, transparent);
  color: var(--color-error);
  font-size: 12px;
  border-radius: var(--radius-md);
}

.history-section {
  flex: 1;
  border-top: 1px solid var(--color-border-light);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.history-header {
  padding: 8px 16px;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-tertiary);
  background: var(--color-bg-secondary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.history-list {
  list-style: none;
  overflow-y: auto;
  flex: 1;
}

.history-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  font-family: var(--font-mono);
  font-size: 13px;
  cursor: pointer;
  border-bottom: 1px solid var(--color-border-light);
  transition: background 0.1s ease;
}

.history-item:hover {
  background: var(--color-bg-secondary);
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
