<!-- @author ygw -->
<!-- 插件页面容器 — 根据插件 ID 动态加载对应组件 -->
<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowLeft, ExternalLink } from 'lucide-vue-next';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useKeyboard, formatShortcut } from '@/composables/useKeyboard';
import { usePluginsStore } from '@/stores/plugins';

const route = useRoute();
const router = useRouter();
const pluginsStore = usePluginsStore();

/** 插件 ID */
const pluginId = computed(() => route.params.pluginId as string);

/** 插件名称映射 */
const pluginNames: Record<string, string> = {
  'json-formatter': 'JSON 格式化',
  'timestamp-converter': '时间戳转换',
  'calc-pad': '计算稿纸',
  'clipboard-history': '剪贴板历史',
};

/** 插件组件映射 */
const pluginComponents: Record<string, ReturnType<typeof defineAsyncComponent>> = {
  'json-formatter': defineAsyncComponent(() => import('@/views/tools/JsonFormatter.vue')),
  'timestamp-converter': defineAsyncComponent(
    () => import('@/views/tools/TimestampConverter.vue'),
  ),
  'calc-pad': defineAsyncComponent(() => import('@/views/tools/Calculator.vue')),
  'clipboard-history': defineAsyncComponent(
    () => import('@/views/tools/ClipboardHistory.vue'),
  ),
};

/** 当前插件名称 */
const pluginName = computed(() => {
  const fromStore = pluginsStore.plugins.find((p) => p.id === pluginId.value);
  return fromStore?.name ?? pluginNames[pluginId.value] ?? pluginId.value;
});

/** 当前插件组件 */
const pluginComponent = computed(() => pluginComponents[pluginId.value] ?? null);

const isOpeningWindow = ref(false);

/** 返回 Launcher */
function goBack() {
  router.push('/');
}

/**
 * 在新窗口中打开当前插件
 */
async function openInNewWindow() {
  if (isOpeningWindow.value) return;
  isOpeningWindow.value = true;
  try {
    const label = `plugin-${pluginId.value}-${Date.now()}`;
    new WebviewWindow(label, {
      url: `/plugin/${pluginId.value}`,
      title: pluginName.value,
      width: 800,
      height: 600,
      center: true,
    });
  } catch (e) {
    console.error('打开独立窗口失败:', e);
  } finally {
    isOpeningWindow.value = false;
  }
}

/** Esc 返回 Launcher */
useKeyboard([
  {
    key: 'Escape',
    handler: () => goBack(),
    fireInInput: true,
  },
  {
    key: 'd',
    meta: true,
    handler: () => {
      void openInNewWindow();
    },
    fireInInput: true,
  },
]);

onMounted(() => {
  if (pluginsStore.plugins.length === 0) {
    void pluginsStore.loadPlugins();
  }
});
</script>

<template>
  <div class="plugin-view">
    <header class="plugin-header">
      <button class="back-btn" @click="goBack">
        <ArrowLeft :size="16" />
        <span>返回</span>
      </button>
      <h1 class="plugin-title">{{ pluginName }}</h1>
      <button
        class="window-btn"
        :title="`独立窗口 (${formatShortcut('meta+d')})`"
        :disabled="isOpeningWindow"
        @click="openInNewWindow"
      >
        <ExternalLink :size="16" />
      </button>
    </header>

    <div class="plugin-content">
      <component :is="pluginComponent" v-if="pluginComponent" />
      <div v-else class="plugin-not-found">
        <p>未找到插件: {{ pluginId }}</p>
        <button class="back-link" @click="goBack">返回 Launcher</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.plugin-view {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.plugin-header {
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

.plugin-title {
  flex: 1;
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.window-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.1s ease;
}

.window-btn:hover:not(:disabled) {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.window-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.plugin-content {
  flex: 1;
  overflow: hidden;
}

.plugin-not-found {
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
