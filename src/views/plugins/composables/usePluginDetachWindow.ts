// @author ixxxxoooo
// 分离窗口 — 将插件从主窗口分离到独立 WebviewWindow

import type { ComputedRef } from 'vue';
import type { Router } from 'vue-router';
import type { usePluginsStore } from '@/stores/plugins';
import { getCurrentWebviewWindow, WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Effect, EffectState } from '@tauri-apps/api/window';
import { computed, ref } from 'vue';
import { formatShortcut } from '@/composables/useKeyboard';
import { hideWindow } from '@/services/tauri';
import { logger } from '@/utils/logger';
import { findExistingPluginWindow, isPluginSingleton } from '@/utils/windowSingleton';

type PluginsStore = ReturnType<typeof usePluginsStore>;

interface UsePluginDetachWindowOptions {
  pluginId: ComputedRef<string>
  pluginName: ComputedRef<string>
  // eslint-disable-next-line ts/no-explicit-any -- pluginData 为各插件共享的动态存储容器
  pluginData: Record<string, any>
  router: Router
  pluginsStore: PluginsStore
  t: (key: string, params?: Record<string, string>) => string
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

export function usePluginDetachWindow(options: UsePluginDetachWindowOptions) {
  const { pluginId, pluginName, pluginData, router, pluginsStore, t } = options;

  /** 正在打开新窗口 */
  const isOpeningWindow = ref(false);

  /** 分离窗口按钮提示 */
  const detachTitle = computed(() => t('pluginView.detachWindow', { shortcut: formatShortcut('meta+d') }));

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
        catch (e: unknown) {
          logger.debug('pluginView', '保存分离窗口尺寸失败', e);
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

  return {
    isOpeningWindow,
    detachTitle,
    detachToNewWindow,
    readSavedDetachSize,
    saveDetachSize,
    detachSizeKey,
  };
}
