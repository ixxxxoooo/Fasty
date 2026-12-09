<!-- @author ixxxxoooo -->
<!-- 计算稿纸 — 多行输入实时计算，支持变量赋值 -->
<script setup lang="ts">
import { Check, ChevronDown, ChevronUp, Copy, Trash2 } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();

/** 插件数据共享（分离窗口时携带数据） */
const pluginData = inject<Record<string, string>>('pluginData', {});

interface LineResult {
  lineIndex: number
  expression: string
  result: string | null
  error: string | null
}

const route = useRoute();

const input = ref('');
const lineResults = ref<LineResult[]>([]);
const variables = ref<Record<string, number>>({});
const historyExpanded = ref(false);
const history = ref<Array<{ expression: string, result: string }>>([]);
const copiedIndex = ref<number | null>(null);

/** 计算版本号，用于丢弃过期计算 */
let computeVersion = 0;
let evalTimer: ReturnType<typeof setTimeout> | null = null;
let copyTimer: ReturnType<typeof setTimeout> | null = null;

/** 输入行列表 */
const lines = computed(() => input.value.split('\n'));

/** 行索引 → 结果 映射，避免模板 O(n²) 查找 */
const resultMap = computed(() => {
  const map = new Map<number, LineResult>();
  for (const r of lineResults.value) map.set(r.lineIndex, r);
  return map;
});

/** 对齐行与结果，供模板一次遍历 */
const alignedLines = computed(() => lines.value.map((line, index) => ({ line, index, ...resultMap.value.get(index) })));

/**
 * 替换表达式中的变量引用
 * @param expr 原始表达式
 * @returns 替换后的表达式
 */
function substituteVariables(expr: string): string {
  return expr.replace(/\b([a-z_]\w*)\b/gi, (match) => {
    if (Object.hasOwn(variables.value, match)) {
      return String(variables.value[match]);
    }
    return match;
  });
}

/**
 * 计算单行表达式
 * @param line 行内容
 * @param index 行索引
 * @param version 本次计算版本号
 */
async function evaluateLine(line: string, index: number, version: number) {
  const trimmed = line.trim();
  if (!trimmed) {
    updateLineResult(index, trimmed, null, null, version);
    return;
  }

  // 变量赋值
  // eslint-disable-next-line regexp/no-super-linear-backtracking -- 变量赋值格式匹配，输入为单行计算表达式，不存在超线性回溯风险
  const assignMatch = trimmed.match(/^([a-z_]\w*)\s*=\s*(.+)$/i);
  if (assignMatch) {
    const varName = assignMatch[1];
    const expr = substituteVariables(assignMatch[2]);
    try {
      const res = (await fasty.tools.calculate(expr)) as { success: boolean, data: string, error?: string };
      // 过期计算不写入变量，避免污染最新计算
      if (version !== computeVersion)
        return;
      if (res.success) {
        variables.value[varName] = parseFloat(res.data);
        updateLineResult(index, trimmed, res.data, null, version);
        addToHistory(trimmed, res.data);
      }
      else {
        updateLineResult(index, trimmed, null, res.error ?? t('calculator.calcFailed'), version);
      }
    }
    catch (e: unknown) {
      logger.warn('calculator', '变量赋值计算失败', e);
      updateLineResult(index, trimmed, null, e instanceof Error ? e.message : t('calculator.calcFailed'), version);
    }
    return;
  }

  // 普通表达式
  const expr = substituteVariables(trimmed);
  try {
    const res = (await fasty.tools.calculate(expr)) as { success: boolean, data: string, error?: string };
    if (res.success) {
      updateLineResult(index, trimmed, res.data, null, version);
      addToHistory(trimmed, res.data);
    }
    else {
      updateLineResult(index, trimmed, null, res.error ?? t('calculator.calcFailed'), version);
    }
  }
  catch (e: unknown) {
    logger.warn('calculator', '表达式计算失败', e);
    updateLineResult(index, trimmed, null, e instanceof Error ? e.message : t('calculator.calcFailed'), version);
  }
}

/**
 * 更新行计算结果（仅当版本仍最新时生效）
 */
function updateLineResult(
  index: number,
  expression: string,
  result: string | null,
  error: string | null,
  version: number,
) {
  if (version !== computeVersion)
    return;
  const existing = lineResults.value.findIndex(r => r.lineIndex === index);
  const entry: LineResult = { lineIndex: index, expression, result, error };
  if (existing >= 0) {
    lineResults.value[existing] = entry;
  }
  else {
    lineResults.value.push(entry);
  }
}

/**
 * 添加到历史记录
 */
function addToHistory(expression: string, result: string) {
  const last = history.value[0];
  if (last && last.expression === expression && last.result === result)
    return;
  history.value.unshift({ expression, result });
  if (history.value.length > 50)
    history.value.pop();
}

/**
 * 复制结果
 * @param result 结果文本
 * @param index 行索引
 */
async function copyResult(result: string, index: number) {
  try {
    await fasty.clipboard.write(result);
  }
  catch (e: unknown) {
    logger.warn('calculator', '复制结果失败', e);
    return;
  }
  copiedIndex.value = index;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedIndex.value = null), 1500);
}

/** 清空输入和状态 */
function handleClear() {
  computeVersion++;
  input.value = '';
  lineResults.value = [];
  variables.value = {};
}

/** 加载初始内容：优先从 pluginData 恢复，其次 query.initialContent / text */
function loadInitialContent() {
  if (pluginData.content) {
    input.value = pluginData.content;
  }
  else {
    const initial
      = (typeof route.query.initialContent === 'string' ? route.query.initialContent : '')
        || (typeof route.query.text === 'string' ? route.query.text : '');
    if (initial) {
      input.value = initial;
    }
  }
}

/** 防抖计算所有行；同步到 pluginData */
watch(input, () => {
  pluginData.content = input.value;
  if (evalTimer)
    clearTimeout(evalTimer);
  const version = ++computeVersion;
  evalTimer = setTimeout(async () => {
    variables.value = {};
    lineResults.value = [];
    const currentLines = input.value.split('\n');
    for (let i = 0; i < currentLines.length; i++) {
      if (version !== computeVersion)
        return;
      await evaluateLine(currentLines[i], i, version);
    }
  }, 200);
});

onMounted(() => {
  loadInitialContent();
});

onUnmounted(() => {
  if (evalTimer)
    clearTimeout(evalTimer);
  if (copyTimer)
    clearTimeout(copyTimer);
});
</script>

<template>
  <div class="calc-pad">
    <div class="calc-header">
      <span class="calc-title">{{ $t('calculator.title') }}</span>
      <button class="clear-btn" :title="$t('calculator.clear')" @click="handleClear">
        <Trash2 :size="14" />
      </button>
    </div>

    <div class="calc-body">
      <!-- 左侧输入 -->
      <div class="input-panel">
        <textarea
          v-model="input"
          class="calc-textarea"
          :placeholder="$t('calculator.inputPlaceholder')"
          spellcheck="false"
        />
      </div>

      <!-- 右侧结果 -->
      <div class="result-panel">
        <div
          v-for="{ line, index, result, error } in alignedLines"
          :key="`line-${index}-${line}`"
          class="result-line"
          :class="{ empty: !line.trim() }"
        >
          <template v-if="line.trim()">
            <span
              v-if="result"
              class="result-value"
              :title="$t('calculator.clickToCopy')"
              @click="copyResult(result, index)"
            >
              {{ result }}
              <Check v-if="copiedIndex === index" :size="12" class="copied-icon" />
              <Copy v-else :size="12" class="copy-icon" />
            </span>
            <span v-else-if="error" class="result-error">
              {{ error }}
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
        {{ $t('calculator.historyCount', { n: history.length }) }}
      </button>
      <ul v-if="historyExpanded" class="history-list">
        <li v-for="item in history" :key="`${item.expression}=${item.result}`" class="history-item">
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
  padding: 6px 12px;
  border-bottom: 0.5px solid var(--color-separator);
  flex-shrink: 0;
}

.calc-title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
}

/* 纯图标幽灵清空按钮，对齐剪贴板 */
.clear-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all var(--duration-fast);
  flex-shrink: 0;
}

.clear-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-error);
}

.calc-body {
  flex: 1;
  display: grid;
  grid-template-columns: 1fr 160px;
  overflow: hidden;
}

.input-panel {
  overflow: hidden;
  border-right: 0.5px solid var(--color-separator);
}

.calc-textarea {
  width: 100%;
  height: 100%;
  border: none;
  outline: none;
  padding: 12px;
  resize: none;
  font-family: var(--font-mono);
  font-size: var(--text-base);
  line-height: 1.8;
  color: var(--color-text-primary);
  background: var(--color-bg-primary);
  user-select: text;
}

.result-panel {
  overflow-y: auto;
  padding: 12px 10px;
  background: var(--color-bg-secondary);
}

.result-line {
  height: 23.4px;
  line-height: 23.4px;
  margin-bottom: 0;
  font-family: var(--font-mono);
  font-size: var(--text-base);
}

.result-line.empty {
  height: 23.4px;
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
  transition: background var(--duration-fast) ease;
}

.result-value:hover {
  background: var(--color-bg-tertiary);
}

.copy-icon {
  opacity: 0;
  color: var(--color-text-tertiary);
  transition: opacity var(--duration-fast) ease;
}

.result-value:hover .copy-icon {
  opacity: 1;
}

.copied-icon {
  color: var(--color-success);
}

.result-error {
  color: var(--color-error);
  font-size: var(--text-xs);
}

.result-pending {
  color: var(--color-text-tertiary);
}

.history-section {
  border-top: 0.5px solid var(--color-separator);
  flex-shrink: 0;
}

.history-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 16px;
  border: none;
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  cursor: pointer;
  text-align: left;
}

.history-toggle:hover {
  background: var(--color-bg-tertiary);
}

.history-list {
  list-style: none;
  max-height: 140px;
  overflow-y: auto;
}

.history-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 16px;
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  border-bottom: 0.5px solid var(--color-separator);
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
