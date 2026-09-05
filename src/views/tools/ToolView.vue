<!-- @author ygw -->
<!-- 工具页面容器 — 根据路由参数加载对应工具 -->
<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowLeft } from 'lucide-vue-next';
import { useKeyboard } from '@/composables/useKeyboard';
import { useToolsStore } from '@/stores/tools';
import JsonFormatter from './JsonFormatter.vue';
import TimestampConverter from './TimestampConverter.vue';
import Calculator from './Calculator.vue';
import ClipboardHistory from './ClipboardHistory.vue';

const route = useRoute();
const router = useRouter();
const toolsStore = useToolsStore();

/** 工具 ID */
const toolId = computed(() => route.params.toolId as string);

/** 工具名称映射 */
const toolNames: Record<string, string> = {
  'json-formatter': 'JSON Formatter',
  'timestamp-converter': 'Timestamp Converter',
  calculator: 'Calculator',
  'clipboard-history': 'Clipboard History',
};

/** 当前工具名称 */
const toolName = computed(() => toolNames[toolId.value] ?? toolId.value);

/** 当前工具组件 */
const toolComponent = computed(() => {
  switch (toolId.value) {
    case 'json-formatter':
      return JsonFormatter;
    case 'timestamp-converter':
      return TimestampConverter;
    case 'calculator':
      return Calculator;
    case 'clipboard-history':
      return ClipboardHistory;
    default:
      return null;
  }
});

/** 返回 Launcher */
function goBack() {
  toolsStore.reset();
  router.push('/');
}

/** Esc 返回 Launcher — 即使在输入框中也生效 */
useKeyboard([
  {
    key: 'Escape',
    handler: () => goBack(),
    fireInInput: true,
  },
]);
</script>

<template>
  <div class="tool-view">
    <header class="tool-header">
      <button class="back-btn" @click="goBack">
        <ArrowLeft :size="16" />
        <span>返回</span>
      </button>
      <h1 class="tool-title">{{ toolName }}</h1>
    </header>

    <div class="tool-content">
      <component :is="toolComponent" v-if="toolComponent" />
      <div v-else class="tool-not-found">
        <p>未找到工具: {{ toolId }}</p>
        <button class="back-link" @click="goBack">返回 Launcher</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tool-view {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.tool-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
}

.back-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  border: none;
  background: transparent;
  color: var(--color-accent);
  font-size: 13px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background 0.1s ease;
}

.back-btn:hover {
  background: var(--color-bg-tertiary);
}

.tool-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.tool-content {
  flex: 1;
  overflow: hidden;
}

.tool-not-found {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  height: 100%;
  color: var(--color-text-secondary);
}

.back-link {
  padding: 8px 16px;
  border: none;
  background: var(--color-accent);
  color: #ffffff;
  border-radius: var(--radius-md);
  cursor: pointer;
  font-size: 13px;
}

.back-link:hover {
  background: var(--color-accent-hover);
}
</style>
