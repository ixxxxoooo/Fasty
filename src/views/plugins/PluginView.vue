<!-- @author ixxxxoooo -->
<!-- 插件页面容器 — 根据插件 ID 动态加载对应组件，支持独立窗口 + 钉住 -->
<script setup lang="ts">
import type { MenuItem } from '@/components/plugin/PluginContextMenu.vue';
import { invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow, WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Effect, EffectState } from '@tauri-apps/api/window';
import { ArrowLeft, ExternalLink, MoreVertical, Pin, PinOff, Search, X } from 'lucide-vue-next';
import { computed, nextTick, onMounted, onUnmounted, provide, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import PluginAboutDialog from '@/components/plugin/PluginAboutDialog.vue';
import PluginContextMenu from '@/components/plugin/PluginContextMenu.vue';
import { formatShortcut, useKeyboard } from '@/composables/useKeyboard';
import { usePluginRuntimeSettings } from '@/composables/usePluginRuntimeSettings';
import { loadPluginData, usePluginAutoSave } from '@/composables/usePluginStorage';
import { clearPermissionCache, setCurrentPluginId } from '@/services/fasty-api';
import { createPluginBridge } from '@/services/plugin-bridge';
import { getPluginBasePath, hideWindow, stopBackgroundTasks } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { logger } from '@/utils/logger';
import { getPluginComponent, preloadPluginComponent } from '@/utils/pluginRegistry';
import { hideRouteCover } from '@/utils/routeCover';
import { findExistingPluginWindow, isPluginSingleton } from '@/utils/windowSingleton';

/** 通知后端：当前路由 UI 已绘制就绪，可以安全 show 窗口（避免白闪） */
async function signalUiReady(reason: string) {
  await nextTick();
  // 双 rAF：确保浏览器已完成至少一帧绘制
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
  try {
    await invoke('notify_launcher_ui_ready');
    await emit('launcher-ui-ready', { reason, path: route.path });
  }
  catch {
    // 非 Tauri 忽略
  }
}

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const pluginsStore = usePluginsStore();

/** 插件 ID */
const pluginId = computed(() => String(route.params.pluginId ?? ''));

/** 是否为独立窗口（非 launcher 主窗口） */
const isStandalone = ref(false);

/** 当前插件 manifest 信息 */
const currentPlugin = computed(() => pluginsStore.plugins.find(p => p.id === pluginId.value));

/** 分离窗配置 */
const detachCfg = computed(() => currentPlugin.value?.pluginSetting?.detach);

/**
 * 窗口外壳模式（仅分离窗生效）
 * - default：标准标题栏（默认，恢复正常高度）
 * - compact：迷你标题栏（需插件显式声明）
 * - none：无标题栏，插件完全自定义外观
 */
const chromeMode = computed<'default' | 'compact' | 'none'>(() => {
  if (!isStandalone.value)
    return 'default';
  const mode = detachCfg.value?.chrome;
  if (mode === 'compact' || mode === 'none')
    return mode;
  return 'default';
});

/** 是否隐藏整条标题栏 */
const hideChrome = computed(() => chromeMode.value === 'none');

/** 是否使用迷你标题栏 */
const compactChrome = computed(() => chromeMode.value === 'compact');

provide('isStandalone', isStandalone);
provide('chromeMode', chromeMode);

/**
 * 插件数据共享容器 —— 用于分离窗口时携带当前数据
 * 各插件组件通过 inject('pluginData') 获取并读写
 */
// eslint-disable-next-line ts/no-explicit-any -- pluginData 为各插件共享的动态存储容器，字段由插件自行定义
const pluginData = reactive<Record<string, any>>({});
provide('pluginData', pluginData);

/**
 * 自动持久化 pluginData 到 SQLite
 * 所有通过 inject('pluginData') 读写数据的插件自动获得持久化能力
 */
usePluginAutoSave(() => pluginId.value, pluginData);

/** 初始命令（通过快捷键唤醒时传入具体 command） */
const initialCommand = computed(() => (route.query.command as string) || '');
provide('initialCommand', initialCommand);

/** 初始内容（通过超级面板或外部跳转传入） */
const initialContent = computed(() => (route.query.initialContent as string) || (route.query.text as string) || '');
provide('initialContent', initialContent);

// 监听 route.query 中的文本传参，同步给 pluginData.content
watch(
  () => (route.query.initialContent as string) || (route.query.text as string) || '',
  (content) => {
    if (content) {
      pluginData.content = content;
    }
  },
  { immediate: true },
);

/**
 * 标题栏扩展区域内容 —— 插件通过 inject('headerExtra') 注入自定义内容
 * 用于把搜索框等组件放到标题栏中，节省空间
 */
const headerExtraRef = ref<HTMLElement | null>(null);
provide('headerExtraRef', headerExtraRef);

// ── 子输入框状态 ──
const subInputVisible = ref(false);
const subInputValue = ref('');
const subInputPlaceholder = ref(t('pluginView.subInputPlaceholder'));
const subInputRef = ref<HTMLInputElement | null>(null);

/** 向插件提供子输入框引用 */
provide('subInputRef', subInputRef);
provide('subInputValue', subInputValue);

/** 子输入框事件监听器 */
let subInputUnlisteners: (() => void)[] = [];

/** 子输入框监听是否就绪 —— 就绪后才挂载插件组件，避免提前 emit 事件丢失 */
const viewReady = ref(false);

/**
 * 注册子输入框事件监听（必须在插件组件挂载前完成）
 *
 * 背景：插件组件 onMounted 会通过 emit('sub-input-set') 通知显示子输入框，
 * Tauri 事件为「先监听后接收」，组件若在监听注册前 emit 事件会被丢弃，
 * 导致子输入框时有时无。此处集中注册并作为 viewReady 门控。
 */
async function setupSubInputListeners(): Promise<void> {
  const [unSet, unRemove, unSetVal, unFocus, unBlur, unSelect] = await Promise.all([
    listen<{ placeholder?: string, isFocus?: boolean }>('sub-input-set', (event) => {
      subInputVisible.value = true;
      if (event.payload.placeholder)
        subInputPlaceholder.value = event.payload.placeholder;
      if (event.payload.isFocus !== false) {
        nextTick(() => subInputRef.value?.focus());
      }
    }),
    listen('sub-input-remove', () => {
      subInputVisible.value = false;
      subInputValue.value = '';
    }),
    listen<{ text: string }>('sub-input-set-value', (event) => {
      subInputValue.value = event.payload.text;
    }),
    listen('sub-input-focus', () => subInputRef.value?.focus()),
    listen('sub-input-blur', () => subInputRef.value?.blur()),
    listen('sub-input-select', () => {
      subInputRef.value?.focus();
      subInputRef.value?.select();
    }),
  ]);
  subInputUnlisteners.push(unSet, unRemove, unSetVal, unFocus, unBlur, unSelect);
}

/** 是否已钉住（置顶） */
const isPinned = ref(false);

/** 最近一次已处理（带入 iframe / 广播）的进入文本 */
const handledEnterText = ref('');

/**
 * 进入文本（route.query.initialContent / text）
 * 同一插件页可能被多次进入并携带不同选区文本，需响应变化重载。
 */
const enterText = computed(() => (route.query.initialContent as string) || (route.query.text as string) || '');

/**
 * 同插件二次进入携带新文本：组件实例被复用，onMounted / watch(pluginId)
 * 均不会触发。这里监听进入文本变化：
 * - HTML 插件：销毁旧桥接并重建 iframe，让 onIframeLoad 用新载荷重建桥接；
 * - Vue 插件：广播新 plugin-enter，并保持 pluginData.content 同步。
 */
watch(enterText, async (text) => {
  if (!text || text === handledEnterText.value)
    return;
  handledEnterText.value = text;

  // 仍为插件内部手工编辑/初次装载未完成时不重复重建
  if (!isExternalPlugin.value) {
    void emit('plugin-enter', buildPluginEnterPayload());
    return;
  }

  // HTML 插件：桥接尚不存在说明初次 iframe 未装载完成，交由 onIframeLoad 处理
  if (!bridgeCleanup && !pluginIframeRef.value)
    return;

  logger.info('pluginView', `带入文本变化，重建外部插件 iframe: ${pluginId.value}`);
  if (bridgeCleanup) {
    bridgeCleanup();
    bridgeCleanup = null;
  }
  externalPluginHtml.value = null;
  await nextTick();
  await loadExternalPlugin();
  void emit('plugin-enter', buildPluginEnterPayload());
});

/** 正在打开新窗口 */
const isOpeningWindow = ref(false);

/** 分离窗口按钮提示 */
const detachTitle = computed(() => t('pluginView.detachWindow', { shortcut: formatShortcut('meta+d') }));

// ── 插件上下文菜单 ──

/** 插件运行时设置 */
const rtSettings = usePluginRuntimeSettings(pluginId);

/** 菜单按钮引用（定位锚点） */
const menuBtnRef = ref<HTMLButtonElement | null>(null);
/** 菜单是否可见 */
const menuVisible = ref(false);
/** 关于弹窗是否可见 */
const aboutVisible = ref(false);

/** 切换菜单显示 */
function toggleMenu() {
  menuVisible.value = !menuVisible.value;
}

/** 构建菜单项列表 */
const menuItems = computed<MenuItem[]>(() => [
  {
    id: 'detach',
    label: t('pluginMenu.detachWindow'),
    shortcut: '⌘D',
    disabled: isStandalone.value,
  },
  {
    id: 'about',
    label: t('pluginMenu.aboutPlugin'),
  },
  {
    id: 'plugin-settings',
    label: t('pluginMenu.pluginSettings'),
    children: [
      {
        id: 'auto_detach',
        label: t('pluginMenu.autoDetach'),
        checked: rtSettings.autoDetach.value,
      },
      {
        id: 'exit_kill',
        label: t('pluginMenu.exitKill'),
        checked: rtSettings.exitKill.value,
      },
      {
        id: 'auto_start',
        label: t('pluginMenu.autoStart'),
        checked: rtSettings.autoStart.value,
      },
      {
        id: 'allow_push',
        label: t('pluginMenu.allowPush'),
        checked: rtSettings.allowPush.value,
      },
    ],
  },
  { id: 'sep1', label: '', separator: true },
  {
    id: 'exit-bg',
    label: t('pluginMenu.exitToBackground'),
  },
  {
    id: 'stop',
    label: t('pluginMenu.stopRunning'),
  },
]);

/**
 * 退出到后台 — 隐藏插件但保持后台任务运行
 * 如果 exitKill 设置为 true，同时停止后台任务
 */
async function exitToBackground() {
  const id = pluginId.value;
  logger.info('pluginView', `退出到后台: ${id}, exitKill=${rtSettings.exitKill.value}`);

  // 触发退出事件
  void emit('plugin-out', { pluginId: id });

  // 根据设置决定是否停止后台任务
  if (rtSettings.exitKill.value) {
    try {
      await stopBackgroundTasks(id);
    }
    catch (e) {
      logger.warn('pluginView', `停止后台任务失败: ${id}`, e);
    }
  }

  // 独立窗口：隐藏窗口；主窗口：返回首页 + 隐藏
  if (isStandalone.value) {
    try {
      const win = getCurrentWebviewWindow();
      await win.hide();
    }
    catch (e: unknown) {
      logger.debug('pluginView', '隐藏窗口失败（非 Tauri 环境可忽略）', e);
    }
  }
  else {
    await router.replace('/');
    await hideWindow();
  }
}

/**
 * 结束运行 — 彻底停止插件运行并清理资源
 */
async function stopRunning() {
  const id = pluginId.value;
  logger.info('pluginView', `结束运行: ${id}`);

  // 1. 停止后台任务
  try {
    await stopBackgroundTasks(id);
  }
  catch (e) {
    logger.warn('pluginView', `停止后台任务失败: ${id}`, e);
  }

  // 2. 清理 pluginData
  Object.keys(pluginData).forEach(key => delete pluginData[key]);

  // 3. 触发退出事件
  void emit('plugin-out', { pluginId: id });
  clearPermissionCache(id);

  // 4. 关闭/返回
  if (isStandalone.value) {
    try {
      const win = getCurrentWebviewWindow();
      await win.destroy();
    }
    catch (e: unknown) {
      logger.debug('pluginView', '销毁窗口失败', e);
    }
  }
  else {
    await router.replace('/');
    await hideWindow();
  }
}

/** 处理菜单项选择 */
async function onMenuSelect(id: string) {
  switch (id) {
    case 'detach':
      if (!isStandalone.value)
        void detachToNewWindow();
      break;
    case 'about':
      menuVisible.value = false;
      aboutVisible.value = true;
      break;
    case 'exit-bg':
      void exitToBackground();
      break;
    case 'stop':
      void stopRunning();
      break;
    // 子菜单切换项
    case 'auto_detach':
    case 'exit_kill':
    case 'auto_start':
    case 'allow_push':
      void rtSettings.toggle(id);
      break;
    default:
      break;
  }
}

/**
 * 插件名称：优先从 pluginsStore 获取（manifest.name），
 * 回退到插件 ID 本身
 */

/** 当前插件名称（从 pluginsStore manifest 获取，回退到插件 ID） */
const pluginName = computed(() => {
  const fromStore = pluginsStore.plugins.find(p => p.id === pluginId.value);
  return fromStore?.name ?? pluginId.value;
});

/**
 * 当前插件组件（通过 pluginRegistry 动态加载）
 * 基于 import.meta.glob 扫描 views/tools/，无需手动注册
 */
const pluginComponent = computed(() => getPluginComponent(pluginId.value));

// ── 第三方插件（iframe 加载）状态 ──

/** 是否为第三方外部插件（main 不以 .vue 结尾，如 .html） */
const isExternalPlugin = computed(() => {
  const plugin = currentPlugin.value;
  return plugin && !!plugin.main && !plugin.main.endsWith('.vue');
});

/** 外部插件 iframe 的 srcdoc HTML（注入 base 后） */
const externalPluginHtml = ref<string | null>(null);

/** 外部插件 iframe 引用 */
const pluginIframeRef = ref<HTMLIFrameElement | null>(null);

/** 外部插件桥接器清理函数 */
let bridgeCleanup: (() => void) | null = null;

/**
 * 加载外部插件：将相对路径 CSS/JS 内联进 HTML，再用 srcdoc 渲染
 *
 * 根因：Tauri asset / srcdoc 场景下，相对路径资源经常无法正确解析，
 * 导致样式丢失（如字数统计巨型图标、指标区变成裸文本列表）。
 * 方案：宿主侧读取 CSS/JS，替换为 inline `<style>` / `<script>`，零外部依赖。
 */
async function loadExternalPlugin(): Promise<void> {
  if (!isExternalPlugin.value || !currentPlugin.value?.main)
    return;

  try {
    const basePath = await getPluginBasePath(pluginId.value);
    const entryPath = `${basePath}/${currentPlugin.value.main}`;

    let html = await invoke<string>('read_file', { path: entryPath, pluginId: null });

    // 将 <link rel="stylesheet" href="xxx.css"> 替换为内联 style
    const linkRe = /<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi;
    const linkMatches = [...html.matchAll(linkRe)];
    for (const m of linkMatches) {
      const tag = m[0];
      const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
      if (!hrefMatch)
        continue;
      const rel = hrefMatch[1];
      if (/^(https?:|data:|asset:|blob:)/i.test(rel))
        continue;
      try {
        const cssPath = `${basePath}/${rel.replace(/^\.\//, '')}`;
        const css = await invoke<string>('read_file', { path: cssPath, pluginId: null });
        html = html.replace(tag, `<style data-fasty-inlined="${rel}">\n${css}\n</style>`);
      }
      catch (err) {
        logger.warn('pluginView', `内联 CSS 失败: ${rel}`, err);
      }
    }

    // 将相对路径 script[src] 替换为内联脚本
    // 用 RegExp 构造，避免字面量 script 结束标签截断 Vue SFC
    const scriptRe = new RegExp('<script\\b([^>]*)\\bsrc=["\']([^"\']+)["\']([^>]*)>\\s*<\\/script>', 'gi');
    const scriptMatches = [...html.matchAll(scriptRe)];
    // 从后往前替换，避免索引错位
    for (let i = scriptMatches.length - 1; i >= 0; i -= 1) {
      const m = scriptMatches[i];
      const full = m[0];
      const rel = m[2];
      if (/^(https?:|data:|asset:|blob:)/i.test(rel))
        continue;
      try {
        const jsPath = `${basePath}/${rel.replace(/^\.\//, '')}`;
        const js = await invoke<string>('read_file', { path: jsPath, pluginId: null });
        const attrs = `${m[1] || ''}${m[3] || ''}`.replace(/\s*src=["'][^"']+["']/i, '');
        const closeTag = '<' + '/script>';
        const openTag = '<' + `script data-fasty-inlined="${rel}"${attrs}>`;
        html = `${html.slice(0, m.index!)}${openTag}\n${js}\n${closeTag}${html.slice(m.index! + full.length)}`;
      }
      catch (err) {
        logger.warn('pluginView', `内联 JS 失败: ${rel}`, err);
      }
    }

    // SVG 尺寸兜底
    if (!html.includes('data-fasty-svg-fallback')) {
      html = html.replace(
        /<\/head>/i,
        `<style data-fasty-svg-fallback>svg{width:16px;height:16px;flex-shrink:0}.wc-btn svg,.wc-header-actions svg{width:13px;height:13px}</style></head>`,
      );
    }

    externalPluginHtml.value = html;
    logger.info('pluginView', `加载外部插件: ${pluginId.value} → srcdoc(inlined assets)`);
  }
  catch (e) {
    logger.error('pluginView', `加载外部插件失败: ${pluginId.value}`, e);
    externalPluginHtml.value = null;
  }
}

/**
 * 将路由带入的本次进入文本重新写回 pluginData.content
 *
 * 背景：onMounted / watch(pluginId) 中的 loadPluginData 会用 SQLite 持久化数据
 * 整体覆盖 pluginData（Object.assign），可能冲掉 route.query 携带的本次选中文本
 * （超级面板/内容识别直达）。因此在数据加载完成后、插件组件挂载前，
 * 以本次进入文本为准回写 content，确保新选区文本不被历史旧值顶替。
 */
function applyEnterTextToPluginData(): void {
  const text = (route.query.initialContent as string) || (route.query.text as string) || '';
  if (text) {
    pluginData.content = text;
  }
}

/**
 * 构建插件进入事件载荷（对齐 PluginEnterAction，并兼容旧版 command.data）
 */
function buildPluginEnterPayload() {
  const text = initialContent.value || '';
  const code = initialCommand.value || '';
  const matchType = (route.query.matchType as string) || (text ? 'over' : 'text');
  const fromRaw = (route.query.from as string) || 'main';
  const from = fromRaw === 'hotkey' || fromRaw === 'redirect' ? fromRaw : 'main';

  return {
    pluginId: pluginId.value,
    code,
    type: matchType,
    payload: text || null,
    from,
    // 兼容 HTML 插件 / 旧 SDK 期望的 command.data 结构
    command: {
      code,
      type: matchType,
      data: text || null,
    },
    // 额外平铺字段，便于插件直接读取
    text: text || undefined,
    initialContent: text || undefined,
  };
}

/** iframe 加载完成后初始化桥接器 */
function onIframeLoad(): void {
  if (!pluginIframeRef.value || !isExternalPlugin.value)
    return;

  // 清理之前的桥接器
  if (bridgeCleanup) {
    bridgeCleanup();
    bridgeCleanup = null;
  }

  bridgeCleanup = createPluginBridge(pluginIframeRef.value, pluginId.value, buildPluginEnterPayload());
  // 记录本次已带入的文本，后续同插件再次带入新文本时据此重建
  handledEnterText.value = enterText.value;
  logger.info('pluginView', `桥接器已建立: ${pluginId.value}`);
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
  }
  catch (e: unknown) {
    logger.debug('pluginView', '关闭独立窗口失败', e);
  }
}

/** 切换钉住状态（always on top） */
async function togglePin() {
  try {
    const win = getCurrentWebviewWindow();
    isPinned.value = !isPinned.value;
    await win.setAlwaysOnTop(isPinned.value);
  }
  catch (e: unknown) {
    logger.debug('pluginView', '切换钉住状态失败', e);
  }
}

/** 分离窗口尺寸记忆 localStorage 键 */
function detachSizeKey(pluginId: string): string {
  return `fasty-detach-size:${pluginId}`;
}

/** 读取该插件上次保存的分离窗口尺寸（逻辑像素） */
function readSavedDetachSize(pluginId: string): { width: number, height: number } | null {
  try {
    const raw = localStorage.getItem(detachSizeKey(pluginId));
    if (!raw)
      return null;
    const parsed = JSON.parse(raw) as { width?: number, height?: number };
    if (
      typeof parsed.width === 'number'
      && parsed.width > 0
      && typeof parsed.height === 'number'
      && parsed.height > 0
    ) {
      return { width: parsed.width, height: parsed.height };
    }
  }
  catch (e: unknown) {
    logger.debug('pluginView', '解析分离窗口尺寸缓存失败', e);
  }
  return null;
}

/** 保存分离窗口尺寸（逻辑像素） */
function saveDetachSize(pluginId: string, size: { width: number, height: number }) {
  try {
    localStorage.setItem(detachSizeKey(pluginId), JSON.stringify(size));
  }
  catch (e: unknown) {
    logger.warn('pluginView', '保存分离窗口尺寸失败', e);
  }
}

/**
 * 将当前插件从主窗口分离到独立窗口（参考 uTools 交互）
 * 1. 获取主窗口当前位置和大小
 * 2. 在稍微偏移的位置创建同样大小的独立窗口
 * 3. 隐藏主窗口
 */
async function detachToNewWindow() {
  if (isOpeningWindow.value)
    return;
  isOpeningWindow.value = true;
  try {
    const isSingleton = isPluginSingleton(pluginId.value);
    if (isSingleton) {
      const existingWin = await findExistingPluginWindow(pluginId.value);
      if (existingWin) {
        logger.info('pluginView', `插件 ${pluginId.value} 单例窗口已存在，直接激活聚焦点`);
        if (typeof existingWin.unminimize === 'function')
          await existingWin.unminimize();
        if (typeof existingWin.show === 'function')
          await existingWin.show();
        if (typeof existingWin.setFocus === 'function')
          await existingWin.setFocus();
        const mainWin = getCurrentWebviewWindow();
        if (mainWin && (mainWin.label === 'launcher' || mainWin.label === 'main')) {
          await mainWin.hide();
        }
        router.push('/');
        return;
      }
    }

    const label = isSingleton ? `plugin-window-${pluginId.value}` : `plugin-${pluginId.value}-${Date.now()}`;
    // 将插件当前数据编码到 URL query 中，新窗口可恢复
    const dataParam
      = Object.keys(pluginData).length > 0 ? `?data=${encodeURIComponent(JSON.stringify(pluginData))}` : '';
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

    // 读取插件 manifest 中的 detach 配置（自定义分离窗口尺寸）
    const plugin = pluginsStore.plugins.find(p => p.id === pluginId.value);
    const cfg = plugin?.pluginSetting?.detach;
    // 优先使用用户上次调整后记住的尺寸
    const savedSize = readSavedDetachSize(pluginId.value);
    const winWidth = savedSize?.width ?? cfg?.width ?? logicalW;
    const winHeight = savedSize?.height ?? cfg?.height ?? logicalH;
    const winMinW = cfg?.minWidth ?? 480;
    const winMinH = cfg?.minHeight ?? 360;
    const winOnTop = cfg?.alwaysOnTop ?? false;
    const chrome = cfg?.chrome ?? 'default';
    // 异形挂件（如纯透明桌宠）：chrome 为 none 且未显式指定 resizable/shadow
    // 若声明了 resizable/shadow（如便签自绘矩形窗），则保留系统窗口阴影与调整大小
    const isShapeWindow = chrome === 'none' && cfg?.resizable !== true;
    const canResize = cfg?.resizable ?? !isShapeWindow;
    const hasShadow = cfg?.shadow ?? !isShapeWindow;
    const radius = chrome === 'compact' ? 10 : 12;

    const win = new WebviewWindow(label, {
      url: pluginUrl,
      title: pluginName.value,
      width: winWidth,
      height: winHeight,
      minWidth: winMinW,
      minHeight: winMinH,
      resizable: canResize,
      x: logicalX + 10,
      y: logicalY - 10,
      decorations: false,
      transparent: true,
      alwaysOnTop: winOnTop,
      // 异形窗关闭系统阴影，否则仍是方形投影
      shadow: hasShadow,
      // 先隐藏，等 WebView 创建完成再 show，避免新建窗白闪
      visible: false,
      ...(isShapeWindow
        ? {}
        : {
            windowEffects: {
              effects: [Effect.HudWindow],
              radius,
              state: EffectState.Active,
            },
          }),
    });
    win.once('tauri://created', () => {
      logger.info('pluginView', `独立窗口已创建: ${label}`);
      // 稍等首帧再显示，减少透明窗白闪
      setTimeout(() => {
        void win.show().then(() => win.setFocus());
      }, 80);
    });
    win.once('tauri://error', (err) => {
      logger.error('pluginView', `独立窗口创建失败: ${label}`, err);
    });
    // 关闭分离窗口时记住当前尺寸（逻辑像素），下次打开复用
    win.onCloseRequested(async () => {
      try {
        const size = await win.innerSize();
        const sf = await win.scaleFactor();
        saveDetachSize(pluginId.value, {
          width: Math.round(size.width / sf),
          height: Math.round(size.height / sf),
        });
      }
      catch {
        // 忽略
      }
    });

    // 主窗口路由回到首页，再隐藏（下次唤醒直接显示 launcher）
    await router.replace('/');
    await hideWindow();
  }
  catch (e) {
    logger.error('pluginView', '分离插件窗口异常', e);
  }
  finally {
    isOpeningWindow.value = false;
  }
}

/** ESC 返回/关闭，Cmd+W 独立窗口关闭，Cmd+D 独立窗口 */
useKeyboard([
  {
    key: 'Escape',
    handler: (e) => {
      // 编辑器内 ESC 交给 CodeMirror 处理（关闭搜索等）
      const target = e.target as HTMLElement;
      if (target.closest('.cm-editor'))
        return;
      if (isStandalone.value) {
        void closeWindow();
      }
      else {
        goBack();
      }
    },
    fireInInput: true,
  },
  {
    key: 'w',
    meta: true,
    handler: (e) => {
      if (isStandalone.value) {
        e?.preventDefault?.();
        void closeWindow();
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
  // 设置权限上下文 —— 让 fasty-api 知道当前活跃的插件 ID
  setCurrentPluginId(pluginId.value);

  // 尽早触发 chunk 预加载，与后续 await 并行，减少白屏等待
  void preloadPluginComponent(pluginId.value);

  // 壳层已有实色底：立刻放行 show，不要等监听注册 / DB 加载（剪贴板快捷键体感延迟主因）
  void signalUiReady(`plugin-boot:${pluginId.value}`);

  try {
    const win = getCurrentWebviewWindow();
    isStandalone.value = win.label !== 'launcher';
  }
  catch {
    isStandalone.value = false;
  }

  // 独立小窗置顶状态同步
  if (isStandalone.value && detachCfg.value?.alwaysOnTop) {
    isPinned.value = true;
  }

  // 子输入监听与数据加载并行，缩短到插件内容可见的时间
  const listenersPromise = setupSubInputListeners();

  const rawData = route.query.data;
  if (typeof rawData === 'string' && rawData) {
    try {
      // eslint-disable-next-line ts/no-explicit-any -- JSON.parse 返回值为动态插件数据
      const parsed = JSON.parse(rawData) as Record<string, any>;
      Object.assign(pluginData, parsed);
      logger.debug('pluginView', '已恢复插件数据', parsed);
    }
    catch {
      logger.warn('pluginView', '恢复插件数据失败');
    }
    await listenersPromise;
  }
  else {
    // 非分离窗口：监听与 DB 加载并行
    await Promise.all([listenersPromise, loadPluginData(pluginId.value, pluginData)]);
  }

  // DB 历史数据已并入 pluginData，需以本次进入文本（若有）回写 content，防止覆盖新选区文本
  applyEnterTextToPluginData();

  // 数据就绪后再挂载插件组件，避免插件在 pluginData 为空时以默认值初始化并回写
  viewReady.value = true;
  void preloadPluginComponent(pluginId.value);
  // 插件壳 + 内容已就绪，揭开路由遮罩
  hideRouteCover();

  if (pluginsStore.plugins.length === 0 && !pluginsStore.isLoading) {
    await pluginsStore.loadPlugins();
  }

  // 如果是外部插件，加载 iframe URL
  if (isExternalPlugin.value) {
    await loadExternalPlugin();
  }

  // 发送插件进入生命周期事件（含划词文本，供 Vue 插件 onPluginEnter 使用）
  void emit('plugin-enter', buildPluginEnterPayload());

  // 注意：不再调用 set_expend_height。
  // 主窗口高度由用户拖拽/几何记忆保持一致，进插件不应改外框高度。

  // 声明了 autoOpen 的插件：从 Launcher 进入时自动分离为悬浮窗
  // 优先级：pluginData.miniWindow > 用户运行时设置 auto_detach > 开发者 autoOpen 配置
  // ?manage=1 表示用户从迷你窗「返回完整界面」，不再自动分离
  const detachAutoOpen
    = typeof pluginData.miniWindow === 'boolean'
      ? pluginData.miniWindow
      : rtSettings.autoDetach.value || (detachCfg.value?.autoOpen ?? false);
  if (!isStandalone.value && detachAutoOpen && route.query.manage !== '1') {
    if (isPluginSingleton(pluginId.value)) {
      const existingWin = await findExistingPluginWindow(pluginId.value);
      if (existingWin) {
        if (typeof existingWin.unminimize === 'function')
          await existingWin.unminimize();
        if (typeof existingWin.show === 'function')
          await existingWin.show();
        if (typeof existingWin.setFocus === 'function')
          await existingWin.setFocus();
        const mainWin = getCurrentWebviewWindow();
        if (mainWin && (mainWin.label === 'launcher' || mainWin.label === 'main')) {
          await mainWin.hide();
        }
        router.push('/');
        return;
      }
    }
    await nextTick();
    await detachToNewWindow();
  }
});

/** 插件路由变化时清除子输入框、重新加载数据、触发生命周期 */
watch(pluginId, async (newId, oldId) => {
  subInputVisible.value = false;
  subInputValue.value = '';
  subInputPlaceholder.value = t('pluginView.subInputPlaceholder');

  // 切换期间挂起插件渲染，防止组件以空 pluginData 初始化后回写默认值
  viewReady.value = false;

  // 旧插件退出 + 清除旧权限缓存
  if (oldId) {
    void emit('plugin-out', { pluginId: oldId });
    clearPermissionCache(oldId);
  }

  // 切换权限上下文到新插件
  setCurrentPluginId(newId);

  // 清空 pluginData 并加载新插件数据
  Object.keys(pluginData).forEach(key => delete pluginData[key]);
  await loadPluginData(newId, pluginData);

  // DB 历史数据已并入 pluginData，需以本次进入文本（若有）回写 content，防止覆盖新选区文本
  applyEnterTextToPluginData();

  // 数据就绪后再挂载新插件组件
  viewReady.value = true;
  void preloadPluginComponent(newId);
  void signalUiReady(`plugin-switch:${newId}`);
  hideRouteCover();

  // 清理旧桥接器 + 重置外部插件 URL
  if (bridgeCleanup) {
    bridgeCleanup();
    bridgeCleanup = null;
  }
  externalPluginHtml.value = null;

  // 如果新插件是外部插件，加载 iframe
  if (isExternalPlugin.value) {
    await loadExternalPlugin();
  }

  // 主窗口高度保持不变（不按插件 height 伸缩）

  // 新插件进入
  void emit('plugin-enter', buildPluginEnterPayload());

  // 重置进入文本基线，等待初次 iframe 装载完成
  handledEnterText.value = '';
});

/** 子输入框值变化时发送事件 */
watch(subInputValue, (text) => {
  void emit('sub-input-change', { text });
});

onUnmounted(() => {
  subInputUnlisteners.forEach(fn => fn());
  subInputUnlisteners = [];

  // 清理外部插件桥接器
  if (bridgeCleanup) {
    bridgeCleanup();
    bridgeCleanup = null;
  }

  // 清除权限上下文
  setCurrentPluginId(null);
  clearPermissionCache(pluginId.value);

  // 发送插件退出生命周期事件
  void emit('plugin-out', { pluginId: pluginId.value });

  // 不重置窗口高度，避免进出插件时主窗跳动
});
</script>

<template>
  <div
    class="plugin-view"
    :class="[
      {
        'is-standalone': isStandalone,
        'chrome-compact': compactChrome,
        'chrome-none': hideChrome,
      },
    ]"
  >
    <header v-if="!hideChrome" class="plugin-header" data-tauri-drag-region>
      <!-- 主窗口：返回按钮 -->
      <button v-if="!isStandalone" class="header-btn" :title="$t('pluginView.back')" @click="goBack">
        <ArrowLeft :size="16" />
      </button>

      <h1 class="plugin-title" data-tauri-drag-region>
        {{ pluginName }}
      </h1>

      <!-- 标题栏扩展区域：子输入框 + 自定义 Teleport 内容 -->
      <div class="header-extra-container">
        <div v-if="subInputVisible" class="sub-input-wrap">
          <Search :size="13" class="sub-input-icon" />
          <input
            ref="subInputRef"
            v-model="subInputValue"
            type="text"
            class="sub-input"
            :placeholder="subInputPlaceholder"
          >
          <button v-if="subInputValue" class="sub-input-clear" @click="subInputValue = ''">
            <X :size="12" />
          </button>
        </div>

        <div
          id="plugin-header-extra"
          ref="headerExtraRef"
          class="header-extra"
          :class="{ 'header-extra-compact': subInputVisible }"
        />
      </div>

      <div class="header-actions">
        <button
          v-if="isStandalone"
          class="header-btn"
          :class="{ active: isPinned }"
          :title="isPinned ? $t('pluginView.unpinWindow') : $t('pluginView.pinWindow')"
          @click="togglePin"
        >
          <PinOff v-if="isPinned" :size="compactChrome ? 12 : 14" />
          <Pin v-else :size="compactChrome ? 12 : 14" />
        </button>

        <button
          v-if="!isStandalone"
          class="header-btn"
          :title="detachTitle"
          :disabled="isOpeningWindow"
          @click="detachToNewWindow"
        >
          <ExternalLink :size="14" />
        </button>

        <!-- 更多操作菜单按钮 -->
        <button ref="menuBtnRef" class="header-btn" :title="$t('pluginMenu.moreActions')" @click="toggleMenu">
          <MoreVertical :size="compactChrome ? 12 : 14" />
        </button>

        <button
          v-if="isStandalone"
          class="header-btn close-btn"
          :title="$t('pluginView.closeWindow')"
          @click="closeWindow"
        >
          <X :size="compactChrome ? 12 : 14" />
        </button>
      </div>

      <!-- 插件上下文菜单 -->
      <PluginContextMenu
        :visible="menuVisible"
        :items="menuItems"
        :anchor-el="menuBtnRef"
        @close="menuVisible = false"
        @select="onMenuSelect"
      />

      <!-- 插件关于弹窗 -->
      <PluginAboutDialog :visible="aboutVisible" :plugin="currentPlugin ?? null" @close="aboutVisible = false" />
    </header>

    <!-- chrome=none 时保留 Teleport 挂载点，供插件自绘顶栏 -->
    <div v-else id="plugin-header-extra" ref="headerExtraRef" class="chrome-none-slot" />

    <div class="plugin-content" :class="{ 'content-frameless': hideChrome }">
      <!-- 就绪前铺底，避免异步加载期间白闪 -->
      <div v-if="!viewReady" class="plugin-boot-placeholder" aria-hidden="true" />

      <!-- 内置插件：编译进应用的 Vue 组件（viewReady 门控，确保子输入框监听已就绪） -->
      <!-- key 含带入文本：同插件二次带入新文本时强制重挂，让 onMounted 重新读取 query -->
      <component :is="pluginComponent" v-if="pluginComponent && viewReady" :key="`${pluginId}|${enterText}`" />

      <!-- 第三方外部插件：srcdoc + base，确保相对 CSS/JS 走 asset 协议 -->
      <iframe
        v-else-if="isExternalPlugin && externalPluginHtml && viewReady"
        ref="pluginIframeRef"
        :srcdoc="externalPluginHtml"
        class="plugin-iframe"
        sandbox="allow-scripts allow-popups allow-forms"
        @load="onIframeLoad"
      />

      <!-- 外部插件加载中 -->
      <div v-else-if="isExternalPlugin && !externalPluginHtml && viewReady" class="plugin-loading">
        <p>{{ $t('pluginView.loading', '加载中...') }}</p>
      </div>

      <!-- 未找到对应组件（仅监听就绪后判断，避免初始化瞬间误闪提示） -->
      <div v-else-if="viewReady" class="plugin-not-found">
        <p>{{ $t('pluginView.notFoundWithId', { id: pluginId }) }}</p>
        <button class="back-link" @click="goBack">
          {{ $t('pluginView.backToLauncher') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.plugin-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  /* 立即铺底色，避免 viewReady / 异步组件加载前内容区透出白闪 */
  background: var(--color-bg-primary);
}

.plugin-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border-light);
  /* 与 Launcher 搜索栏同色，避免进入插件时顶栏突然换色闪一下 */
  background: var(--color-bg-primary);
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
  -webkit-app-region: no-drag;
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
  -webkit-app-region: no-drag;
}

.header-extra {
  flex: 1;
  display: flex;
  align-items: center;
  min-width: 0;
  -webkit-app-region: no-drag;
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
  -webkit-app-region: no-drag;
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

/* ──────── 仅 chrome=compact 的迷你标题栏（不影响其他插件） ──────── */
.plugin-view.chrome-compact .plugin-header {
  padding: 3px 8px;
  min-height: 26px;
  height: 26px;
  gap: 4px;
}

.plugin-view.chrome-compact .plugin-title {
  font-size: 11px;
  font-weight: 600;
  line-height: 20px;
}

.plugin-view.chrome-compact .header-btn {
  width: 20px;
  height: 20px;
  border-radius: var(--radius-sm);
}

.plugin-view.chrome-compact .header-actions {
  gap: 2px;
}

.plugin-view.chrome-compact .sub-input-wrap {
  padding: 1px 6px;
}

.plugin-view.chrome-compact .sub-input {
  font-size: 11px;
}

.plugin-view.chrome-compact :deep(.header-settings-btn) {
  width: 20px;
  height: 20px;
}

/* chrome=none：无系统标题栏，内容铺满，插件自绘 */
.plugin-view.chrome-none {
  background: transparent;
}
.plugin-view.chrome-none .chrome-none-slot {
  display: none;
}

/* 独立小窗圆角：与窗口 HudWindow radius 一致，避免四角显示为直角 */
.plugin-view.is-standalone.chrome-compact {
  border-radius: 10px;
  overflow: hidden;
}
.plugin-view.is-standalone.chrome-none {
  border-radius: 12px;
  overflow: hidden;
}
.plugin-view.is-standalone:not(.chrome-none):not(.chrome-compact) {
  border-radius: 16px;
  overflow: hidden;
}

.plugin-content {
  flex: 1;
  overflow: hidden;
  background: var(--color-bg-primary);
  position: relative;
}

.plugin-content.content-frameless {
  border-radius: 0;
  background: transparent;
}

/* 插件就绪前的占位层 — 与主题同色，避免白屏闪一下 */
.plugin-boot-placeholder {
  position: absolute;
  inset: 0;
  background: var(--color-bg-primary);
  z-index: 1;
  pointer-events: none;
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

/* ──────── 第三方插件 iframe ──────── */
.plugin-iframe {
  width: 100%;
  height: 100%;
  border: none;
  background: var(--color-bg-primary);
}

.plugin-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--color-text-secondary);
  font-size: 13px;
}
</style>
