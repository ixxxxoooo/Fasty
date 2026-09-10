// @author ixxxxoooo
// 插件生命周期 — 挂载引导、插件切换与 UI 就绪信号

import type { ComputedRef, Ref } from 'vue';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import type { usePluginRuntimeSettings } from '@/composables/usePluginRuntimeSettings';
import type { usePluginsStore } from '@/stores/plugins';
import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { nextTick, onMounted, onUnmounted, watch } from 'vue';
import { loadPluginData } from '@/composables/usePluginStorage';
import { clearPermissionCache, getCurrentPluginId, setCurrentPluginId } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { preloadPluginComponent } from '@/utils/pluginRegistry';
import { hideRouteCover } from '@/utils/routeCover';
import { findExistingPluginWindow, isPluginSingleton } from '@/utils/windowSingleton';

type PluginsStore = ReturnType<typeof usePluginsStore>;
type RtSettings = ReturnType<typeof usePluginRuntimeSettings>;

interface UsePluginLifecycleOptions {
  route: RouteLocationNormalizedLoaded
  router: Router
  pluginsStore: PluginsStore
  pluginId: ComputedRef<string>
  detachCfg: ComputedRef<
    NonNullable<NonNullable<ReturnType<PluginsStore['plugins']['find']>>['pluginSetting']>['detach'] | undefined
  >
  isStandalone: Ref<boolean>
  isPinned: Ref<boolean>
  // eslint-disable-next-line ts/no-explicit-any -- pluginData 为各插件共享的动态存储容器
  pluginData: Record<string, any>
  handledEnterText: Ref<string>
  viewReady: Ref<boolean>
  isExternalPlugin: ComputedRef<boolean>
  externalPluginHtml: Ref<string | null>
  applyEnterTextToPluginData: () => void
  buildPluginEnterPayload: () => Record<string, unknown>
  setupSubInputListeners: () => Promise<void>
  resetSubInputUi: () => void
  cleanupSubInputListeners: () => void
  loadExternalPlugin: () => Promise<void>
  resetBridge: () => void
  cleanupBridge: () => void
  detachToNewWindow: () => Promise<void>
  rtSettings: RtSettings
}

/** 通知后端：当前路由 UI 已绘制就绪，可以安全 show 窗口（避免白闪） */
async function signalUiReady(routePath: string, reason: string, isCurrent: () => boolean = () => true) {
  await nextTick();
  // 双 rAF：确保浏览器已完成至少一帧绘制
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
  if (!isCurrent())
    return;
  try {
    await invoke('notify_launcher_ui_ready');
    await emit('launcher-ui-ready', { reason, path: routePath });
  }
  catch (e: unknown) {
    logger.debug('pluginView', '通知 UI 就绪失败（非 Tauri 环境可忽略）', e);
  }
}

export function usePluginLifecycle(options: UsePluginLifecycleOptions) {
  const {
    route,
    router,
    pluginsStore,
    pluginId,
    detachCfg,
    isStandalone,
    isPinned,
    pluginData,
    handledEnterText,
    viewReady,
    isExternalPlugin,
    externalPluginHtml,
    applyEnterTextToPluginData,
    buildPluginEnterPayload,
    setupSubInputListeners,
    resetSubInputUi,
    cleanupSubInputListeners,
    loadExternalPlugin,
    resetBridge,
    cleanupBridge,
    detachToNewWindow,
    rtSettings,
  } = options;

  let disposed = false;
  let generation = 0;
  const mountedPluginId = pluginId.value;
  async function loadCurrentData(id: string, request: number): Promise<boolean> {
    const loaded: Record<string, unknown> = {};
    await loadPluginData(id, loaded);
    if (disposed || request !== generation)
      return false;
    Object.assign(pluginData, loaded);
    return true;
  }

  /** 检测当前是否为独立窗口，并恢复携带的数据 */
  onMounted(async () => {
    const request = ++generation;
    const isCurrent = () => !disposed && request === generation;
    // 设置权限上下文 —— 让 fasty-api 知道当前活跃的插件 ID
    setCurrentPluginId(pluginId.value);

    // 尽早触发 chunk 预加载，与后续 await 并行，减少白屏等待
    void preloadPluginComponent(pluginId.value);

    // 壳层已有实色底：立刻放行 show，不要等监听注册 / DB 加载（剪贴板快捷键体感延迟主因）
    void signalUiReady(route.path, `plugin-boot:${pluginId.value}`, isCurrent);

    try {
      const win = getCurrentWebviewWindow();
      isStandalone.value = win.label !== 'launcher';
    }
    catch (e: unknown) {
      logger.debug('pluginView', '检测独立窗口状态失败', e);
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
      catch (e: unknown) {
        logger.warn('pluginView', '恢复插件数据失败', e);
      }
      await listenersPromise;
    }
    else {
      // 非分离窗口：监听与 DB 加载并行
      await Promise.all([listenersPromise, loadCurrentData(mountedPluginId, request)]);
    }

    if (!isCurrent())
      return;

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

    if (!isCurrent())
      return;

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
        if (!isCurrent())
          return;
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
      if (isCurrent())
        await detachToNewWindow();
    }
  });

  /** 插件路由变化时清除子输入框、重新加载数据、触发生命周期 */
  watch(pluginId, async (newId, oldId) => {
    const request = ++generation;
    resetSubInputUi();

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
    if (!(await loadCurrentData(newId, request)))
      return;

    // DB 历史数据已并入 pluginData，需以本次进入文本（若有）回写 content，防止覆盖新选区文本
    applyEnterTextToPluginData();

    // 数据就绪后再挂载新插件组件
    viewReady.value = true;
    void preloadPluginComponent(newId);
    void signalUiReady(route.path, `plugin-switch:${newId}`);
    hideRouteCover();

    // 清理旧桥接器 + 重置外部插件 URL
    resetBridge();
    externalPluginHtml.value = null;

    // 如果新插件是外部插件，加载 iframe
    if (isExternalPlugin.value) {
      await loadExternalPlugin();
    }

    // 主窗口高度保持不变（不按插件 height 伸缩）

    if (disposed || request !== generation)
      return;

    // 新插件进入
    void emit('plugin-enter', buildPluginEnterPayload());

    // 重置进入文本基线，等待初次 iframe 装载完成
    handledEnterText.value = '';
  });

  onUnmounted(() => {
    disposed = true;
    generation++;
    cleanupSubInputListeners();
    cleanupBridge();

    // 清除权限上下文
    if (getCurrentPluginId() === mountedPluginId)
      setCurrentPluginId(null);
    clearPermissionCache(mountedPluginId);

    // 发送插件退出生命周期事件
    void emit('plugin-out', { pluginId: mountedPluginId });

    // 不重置窗口高度，避免进出插件时主窗跳动
  });

  return {
    signalUiReady: (reason: string) => signalUiReady(route.path, reason),
  };
}
