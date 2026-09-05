<!-- @author ygw -->
<!-- 插件页面容器 — 根据插件 ID 动态加载对应组件，支持独立窗口 + 钉住 -->
<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, provide, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowLeft, ExternalLink, Pin, PinOff, Search, X } from 'lucide-vue-next';
import { invoke } from '@tauri-apps/api/core';
import { listen, emit } from '@tauri-apps/api/event';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Effect, EffectState } from '@tauri-apps/api/window';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useKeyboard, formatShortcut } from '@/composables/useKeyboard';
import { loadPluginData, usePluginAutoSave } from '@/composables/usePluginStorage';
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

/**
 * 插件数据共享容器 —— 用于分离窗口时携带当前数据
 * 各插件组件通过 inject('pluginData') 获取并读写
 */
const pluginData = reactive<Record<string, any>>({})
provide('pluginData', pluginData)

/**
 * 自动持久化 pluginData 到 SQLite
 * 所有通过 inject('pluginData') 读写数据的插件自动获得持久化能力
 */
usePluginAutoSave(() => pluginId.value, pluginData)

/** 初始命令（通过快捷键唤醒时传入具体 command） */
const initialCommand = computed(() => (route.query.command as string) || '');
provide('initialCommand', initialCommand)

/**
 * 标题栏扩展区域内容 —— 插件通过 inject('headerExtra') 注入自定义内容
 * 用于把搜索框等组件放到标题栏中，节省空间
 */
const headerExtraRef = ref<HTMLElement | null>(null)
provide('headerExtraRef', headerExtraRef)

// ── 子输入框状态 ──
const subInputVisible = ref(false);
const subInputValue = ref('');
const subInputPlaceholder = ref('搜索...');
const subInputRef = ref<HTMLInputElement | null>(null);

/** 向插件提供子输入框引用 */
provide('subInputRef', subInputRef);
provide('subInputValue', subInputValue);

/** 子输入框事件监听器 */
let subInputUnlisteners: (() => void)[] = [];

/** 是否已钉住（置顶） */
const isPinned = ref(false);

/** 正在打开新窗口 */
const isOpeningWindow = ref(false);

/** 插件名称映射（备用，优先从 pluginsStore 获取） */
const pluginNames: Record<string, string> = {
  'json-formatter': 'JSON 格式化',
  'timestamp-converter': '时间戳转换',
  'calc-pad': '计算稿纸',
  'clipboard-history': '剪贴板历史',
  'base64-codec': 'Base64 编解码',
  'text-diff': '文本对比',
  'ip-query': 'IP 查询助手',
  'system-info': '系统信息',
  'port-scanner': '端口查询器',
  'process-manager': '进程管理',
  'url-codec': 'URL 编解码',
  'markdown-preview': 'Markdown 预览',
  'hash-calculator': 'Hash 计算器',
  'uuid-generator': 'UUID 生成器',
  'translator': '翻译助手',
  'batch-rename': '批量重命名',
  'screenshot': '截图工具',
  'theme-switch': '深色与浅色模式切换',
  'hosts-switch': 'Hosts 切换',
  'todo-list': 'ToDo 待办',
  'web-launcher': '网页快开',
};

/** 插件组件映射 — 所有插件前端组件注册 */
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
  'text-diff': defineAsyncComponent(() => import('@/views/tools/TextDiff.vue')),
  'ip-query': defineAsyncComponent(() => import('@/views/tools/IpQuery.vue')),
  'system-info': defineAsyncComponent(() => import('@/views/tools/SystemInfo.vue')),
  'port-scanner': defineAsyncComponent(() => import('@/views/tools/PortScanner.vue')),
  'process-manager': defineAsyncComponent(() => import('@/views/tools/ProcessManager.vue')),
  'url-codec': defineAsyncComponent(() => import('@/views/tools/UrlCodec.vue')),
  'markdown-preview': defineAsyncComponent(() => import('@/views/tools/MarkdownPreview.vue')),
  'hash-calculator': defineAsyncComponent(() => import('@/views/tools/HashCalculator.vue')),
  'uuid-generator': defineAsyncComponent(() => import('@/views/tools/UuidGenerator.vue')),
  'translator': defineAsyncComponent(() => import('@/views/tools/Translator.vue')),
  'batch-rename': defineAsyncComponent(() => import('@/views/tools/BatchRename.vue')),
  'screenshot': defineAsyncComponent(() => import('@/views/tools/Screenshot.vue')),
  'theme-switch': defineAsyncComponent(() => import('@/views/tools/ThemeSwitch.vue')),
  'hosts-switch': defineAsyncComponent(() => import('@/views/tools/HostsSwitch.vue')),
  'todo-list': defineAsyncComponent(() => import('@/views/tools/TodoList.vue')),
  'web-launcher': defineAsyncComponent(() => import('@/views/tools/WebLauncher.vue')),
};

/** 当前插件名称 */
const pluginName = computed(() => {
  const fromStore = pluginsStore.plugins.find((p) => p.id === pluginId.value);
  return fromStore?.name ?? pluginNames[pluginId.value] ?? pluginId.value;
});

/** 当前插件组件 */
const pluginComponent = computed(() => pluginComponents[pluginId.value] ?? null);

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
    // 将插件当前数据编码到 URL query 中，新窗口可恢复
    const dataParam = Object.keys(pluginData).length > 0
      ? `?data=${encodeURIComponent(JSON.stringify(pluginData))}`
      : '';
    const pluginUrl = `/#/plugin/${encodeURIComponent(pluginId.value)}${dataParam}`;
    logger.info('pluginView', `分离插件到独立窗口: ${label}, url: ${pluginUrl}`);

    // 获取主窗口当前位置和大小（物理像素），转换为逻辑像素
    const mainWin = getCurrentWebviewWindow();
    const scaleFactor = await mainWin.scaleFactor();
    const mainPos = await mainWin.outerPosition();
    const mainSize = await mainWin.outerSize();
    const logicalW = Math.round(mainSize.width / scaleFactor);
    const logicalH = Math.round(mainSize.height / scaleFactor);
    const logicalX = Math.round(mainPos.x / scaleFactor);
    const logicalY = Math.round(mainPos.y / scaleFactor);

    const win = new WebviewWindow(label, {
      url: pluginUrl,
      title: pluginName.value,
      width: logicalW,
      height: logicalH,
      minWidth: 480,
      minHeight: 360,
      x: logicalX + 10,
      y: logicalY - 10,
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

    // 主窗口路由回到首页，再隐藏（下次唤醒直接显示 launcher）
    await router.replace('/');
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
    handler: (e) => {
      // 编辑器内 ESC 交给 CodeMirror 处理（关闭搜索等）
      const target = e.target as HTMLElement;
      if (target.closest('.cm-editor')) return;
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

/** 检测当前是否为独立窗口，并恢复携带的数据 */
onMounted(async () => {
  try {
    const win = getCurrentWebviewWindow();
    isStandalone.value = win.label !== 'launcher';
  } catch {
    isStandalone.value = false;
  }

  // 从 URL query 恢复分离窗口携带的数据
  const rawData = route.query.data;
  if (typeof rawData === 'string' && rawData) {
    try {
      const parsed = JSON.parse(rawData) as Record<string, any>;
      Object.assign(pluginData, parsed);
      logger.debug('pluginView', '已恢复插件数据', parsed);
    } catch {
      logger.warn('pluginView', '恢复插件数据失败');
    }
  } else {
    // 非分离窗口：从 DB 加载持久化数据
    await loadPluginData(pluginId.value, pluginData);
  }

  if (pluginsStore.plugins.length === 0 && !pluginsStore.isLoading) {
    void pluginsStore.loadPlugins();
  }

  // 应用 manifest 中声明的 pluginSetting.height
  const plugin = pluginsStore.plugins.find(p => p.id === pluginId.value);
  if (plugin?.pluginSetting?.height && !isStandalone.value) {
    try {
      await invoke('set_expend_height', { height: plugin.pluginSetting.height });
    } catch {
      // set_expend_height 仅在 launcher 窗口生效
    }
  }

  // 发送插件进入生命周期事件
  void emit('plugin-enter', {
    pluginId: pluginId.value,
    command: initialCommand.value,
  });

  // 监听 setSubInput 事件
  const unSet = await listen<{ placeholder?: string; isFocus?: boolean }>('sub-input-set', (event) => {
    subInputVisible.value = true;
    if (event.payload.placeholder) subInputPlaceholder.value = event.payload.placeholder;
    if (event.payload.isFocus !== false) {
      nextTick(() => subInputRef.value?.focus());
    }
  });
  subInputUnlisteners.push(unSet);

  // 监听 removeSubInput 事件
  const unRemove = await listen('sub-input-remove', () => {
    subInputVisible.value = false;
    subInputValue.value = '';
  });
  subInputUnlisteners.push(unRemove);

  // 监听 setSubInputValue 事件
  const unSetVal = await listen<{ text: string }>('sub-input-set-value', (event) => {
    subInputValue.value = event.payload.text;
  });
  subInputUnlisteners.push(unSetVal);

  // 监听 focus / blur / select 事件
  const unFocus = await listen('sub-input-focus', () => subInputRef.value?.focus());
  subInputUnlisteners.push(unFocus);

  const unBlur = await listen('sub-input-blur', () => subInputRef.value?.blur());
  subInputUnlisteners.push(unBlur);

  const unSelect = await listen('sub-input-select', () => {
    subInputRef.value?.focus();
    subInputRef.value?.select();
  });
  subInputUnlisteners.push(unSelect);
});

/** 插件路由变化时清除子输入框、重新加载数据、触发生命周期 */
watch(pluginId, async (newId, oldId) => {
  subInputVisible.value = false;
  subInputValue.value = '';
  subInputPlaceholder.value = '搜索...';

  // 旧插件退出
  if (oldId) void emit('plugin-out', { pluginId: oldId });

  // 清空 pluginData 并加载新插件数据
  Object.keys(pluginData).forEach(key => delete pluginData[key]);
  await loadPluginData(newId, pluginData);

  // 新插件进入
  void emit('plugin-enter', { pluginId: newId, command: initialCommand.value });
});

/** 子输入框值变化时发送事件 */
watch(subInputValue, (text) => {
  void emit('sub-input-change', { text });
});

onUnmounted(() => {
  subInputUnlisteners.forEach((fn) => fn());
  subInputUnlisteners = [];

  // 发送插件退出生命周期事件
  void emit('plugin-out', { pluginId: pluginId.value });
});
</script>

<template>
  <div class="plugin-view">
    <header class="plugin-header" data-tauri-drag-region>
      <!-- 主窗口：返回按钮 -->
      <button v-if="!isStandalone" class="header-btn" @click="goBack" title="返回">
        <ArrowLeft :size="16" />
      </button>

      <h1 class="plugin-title" data-tauri-drag-region>{{ pluginName }}</h1>

      <!-- 标题栏扩展区域：子输入框 + 自定义 Teleport 内容 -->
      <div class="header-extra-container">
        <!-- 子输入框（插件通过 fasty.setSubInput 激活） -->
        <div v-if="subInputVisible" class="sub-input-wrap">
          <Search :size="13" class="sub-input-icon" />
          <input
            ref="subInputRef"
            v-model="subInputValue"
            type="text"
            class="sub-input"
            :placeholder="subInputPlaceholder"
          />
          <button v-if="subInputValue" class="sub-input-clear" @click="subInputValue = ''">
            <X :size="12" />
          </button>
        </div>

        <!-- 自定义扩展区域（向后兼容，插件可通过 Teleport 注入） -->
        <div
          ref="headerExtraRef"
          class="header-extra"
          :class="{ 'header-extra-compact': subInputVisible }"
        />
      </div>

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

.header-extra-container {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.header-extra {
  flex: 1;
  display: flex;
  align-items: center;
  min-width: 0;
}

.header-extra-compact {
  flex: 0 0 auto;
}

.sub-input-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-md);
  min-width: 0;
}

.sub-input-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.sub-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-size: 12px;
  color: var(--color-text-primary);
  min-width: 0;
}

.sub-input::placeholder {
  color: var(--color-text-tertiary);
}

.sub-input-clear {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border: none;
  background: var(--color-text-tertiary);
  color: var(--color-bg-primary);
  border-radius: 50%;
  cursor: pointer;
  flex-shrink: 0;
  opacity: 0.6;
}

.sub-input-clear:hover {
  opacity: 1;
}

.plugin-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-primary);
  user-select: none;
  flex-shrink: 0;
  white-space: nowrap;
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
