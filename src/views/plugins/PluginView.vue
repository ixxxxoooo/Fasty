<!-- @author ygw -->
<!-- 插件页面容器 — 根据插件 ID 动态加载对应组件，支持独立窗口 + 钉住 -->
<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowLeft, ExternalLink, Pin, PinOff, X, GripHorizontal } from 'lucide-vue-next';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Effect, EffectState } from '@tauri-apps/api/window';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useKeyboard, formatShortcut } from '@/composables/useKeyboard';
import { usePluginsStore } from '@/stores/plugins';
import { logger } from '@/utils/logger';
import { hideWindow } from '@/services/tauri';

const route = useRoute();
const router = useRouter();
const pluginsStore = usePluginsStore();

/** 插件 ID */
const pluginId = computed(() => String(route.params.pluginId ?? ''));

/** 是否为独立窗口（非 launcher 主窗口） */
const isStandalone = ref(false);

/** 是否已钉住（置顶） */
const isPinned = ref(false);

/** 正在打开新窗口 */
const isOpeningWindow = ref(false);

/** 插件名称映射 */
const pluginNames: Record<string, string> = {
  'json-formatter': 'JSON 格式化',
  'timestamp-converter': '时间戳转换',
  'calc-pad': '计算稿纸',
  'clipboard-history': '剪贴板历史',
  'base64-codec': 'Base64 编解码',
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
  'base64-codec': defineAsyncComponent(() => import('@/views/tools/Base64Codec.vue')),
};

/** 当前插件名称 */
const pluginName = computed(() => {
  const fromStore = pluginsStore.plugins.find((p) => p.id === pluginId.value);
  return fromStore?.name ?? pluginNames[pluginId.value] ?? pluginId.value;
});

/** 当前插件组件 */
const pluginComponent = computed(() => pluginComponents[pluginId.value] ?? null);

/**
 * 标题栏鼠标按下 — 启动窗口拖拽
 * @param e 鼠标事件
 */
async function handleHeaderMouseDown(e: MouseEvent) {
  if (e.button !== 0) return;
  if ((e.target as HTMLElement).closest('button')) return;
  try {
    const win = getCurrentWebviewWindow();
    await win.startDragging();
  } catch {
    // 非 Tauri 环境忽略
  }
}

/** 返回 Launcher（仅主窗口有效） */
function goBack() {
  if (!isStandalone.value) {
    router.push('/');
  }
}

/** 关闭独立窗口 */
async function closeWindow() {
  try {
    const win = getCurrentWebviewWindow();
    await win.destroy();
  } catch {
    // 忽略
  }
}

/** 切换钉住状态（always on top） */
async function togglePin() {
  try {
    const win = getCurrentWebviewWindow();
    isPinned.value = !isPinned.value;
    await win.setAlwaysOnTop(isPinned.value);
  } catch {
    // 忽略
  }
}

/**
 * 将当前插件从主窗口分离到独立窗口（参考 uTools 交互）
 * 1. 获取主窗口当前位置和大小
 * 2. 在稍微偏移的位置创建同样大小的独立窗口
 * 3. 隐藏主窗口
 */
async function detachToNewWindow() {
  if (isOpeningWindow.value) return;
  isOpeningWindow.value = true;
  try {
    const label = `plugin-${pluginId.value}-${Date.now()}`;
    const pluginUrl = `/?plugin=${encodeURIComponent(pluginId.value)}`;
    logger.info('pluginView', `分离插件到独立窗口: ${label}`);

    // 获取主窗口当前位置和大小
    const mainWin = getCurrentWebviewWindow();
    const mainPos = await mainWin.outerPosition();
    const mainSize = await mainWin.outerSize();

    // 偏移 30px 弹出，让用户看到是新窗口
    const offsetX = mainPos.x + 30;
    const offsetY = mainPos.y + 30;

    const win = new WebviewWindow(label, {
      url: pluginUrl,
      title: pluginName.value,
      width: mainSize.width,
      height: mainSize.height,
      minWidth: 480,
      minHeight: 360,
      x: offsetX,
      y: offsetY,
      decorations: false,
      transparent: true,
      alwaysOnTop: false,
      shadow: true,
      visible: true,
      windowEffects: {
        effects: [Effect.HudWindow],
        radius: 16,
        state: EffectState.Active,
      },
    });
    win.once('tauri://created', () => {
      logger.info('pluginView', `独立窗口已创建: ${label}`);
    });
    win.once('tauri://error', (err) => {
      logger.error('pluginView', `独立窗口创建失败: ${label}`, err);
    });

    // 隐藏主窗口
    await hideWindow();
  } catch (e) {
    logger.error('pluginView', '分离插件窗口异常', e);
  } finally {
    isOpeningWindow.value = false;
  }
}

/** ESC 返回/关闭，Cmd+D 独立窗口 */
useKeyboard([
  {
    key: 'Escape',
    handler: () => {
      if (isStandalone.value) {
        void closeWindow();
      } else {
        goBack();
      }
    },
    fireInInput: true,
  },
  {
    key: 'd',
    meta: true,
    handler: () => {
      if (!isStandalone.value) {
        void detachToNewWindow();
      }
    },
    fireInInput: true,
  },
]);

/** 检测当前是否为独立窗口 */
onMounted(async () => {
  try {
    const win = getCurrentWebviewWindow();
    isStandalone.value = win.label !== 'launcher';
  } catch {
    isStandalone.value = false;
  }

  if (pluginsStore.plugins.length === 0 && !pluginsStore.isLoading) {
    void pluginsStore.loadPlugins();
  }
});
</script>

<template>
  <div class="plugin-view">
    <header class="plugin-header" @mousedown="handleHeaderMouseDown">
      <!-- 主窗口：返回按钮 -->
      <button v-if="!isStandalone" class="header-btn" @click="goBack" title="返回">
        <ArrowLeft :size="16" />
      </button>
      <!-- 独立窗口：拖拽图标提示 -->
      <GripHorizontal v-if="isStandalone" :size="14" class="drag-grip" />

      <h1 class="plugin-title">{{ pluginName }}</h1>

      <div class="header-actions">
        <!-- 钉住按钮（独立窗口显示） -->
        <button
          v-if="isStandalone"
          class="header-btn"
          :class="{ active: isPinned }"
          :title="isPinned ? '取消置顶' : '置顶窗口'"
          @click="togglePin"
        >
          <PinOff v-if="isPinned" :size="14" />
          <Pin v-else :size="14" />
        </button>

        <!-- 分离到独立窗口按钮（主窗口显示） -->
        <button
          v-if="!isStandalone"
          class="header-btn"
          :title="`分离窗口 (${formatShortcut('meta+d')})`"
          :disabled="isOpeningWindow"
          @click="detachToNewWindow"
        >
          <ExternalLink :size="14" />
        </button>

        <!-- 关闭按钮（独立窗口显示） -->
        <button
          v-if="isStandalone"
          class="header-btn close-btn"
          title="关闭窗口"
          @click="closeWindow"
        >
          <X :size="14" />
        </button>
      </div>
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
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
  cursor: grab;
  user-select: none;
}

.plugin-header:active {
  cursor: grabbing;
}

.drag-grip {
  color: var(--color-text-tertiary);
  opacity: 0.4;
  flex-shrink: 0;
}

.header-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.1s ease;
  flex-shrink: 0;
}

.header-btn:hover:not(:disabled) {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.header-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

/* 钉住激活状态 */
.header-btn.active {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
}

/* 关闭按钮悬停为红色 */
.close-btn:hover {
  color: var(--color-error) !important;
  background: color-mix(in srgb, var(--color-error) 12%, transparent) !important;
}

.plugin-title {
  flex: 1;
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-primary);
  user-select: none;
}

.header-actions {
  display: flex;
  gap: 2px;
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
