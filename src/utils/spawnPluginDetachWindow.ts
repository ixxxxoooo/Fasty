// @author ixxxxoooo
/**
 * 插件分离窗口创建 — 可从 Launcher 或 PluginView 直接拉起独立 WebviewWindow
 * 避免 autoOpen 插件先进入主窗插件页再分离，导致主窗短暂露出空白 Launcher
 */

import type { PluginInfo } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow, WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { currentMonitor, Effect, EffectState } from '@tauri-apps/api/window';
import { logger } from '@/utils/logger';
import { findExistingPluginWindow, isPluginSingleton } from '@/utils/windowSingleton';

/** 主窗标准高度（与 useLauncherLifecycle 保持一致） */
const LAUNCHER_STANDARD_HEIGHT = 560;

/** 分离窗口尺寸记忆 localStorage 键 */
export function detachSizeKey(pluginId: string): string {
  return `fasty-detach-size:${pluginId}`;
}

/** 读取该插件上次保存的分离窗口尺寸（逻辑像素） */
export function readSavedDetachSize(pluginId: string): { width: number, height: number } | null {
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
    logger.debug('spawnDetach', '解析分离窗口尺寸缓存失败', e);
  }
  return null;
}

/** 保存分离窗口尺寸（逻辑像素） */
export function saveDetachSize(pluginId: string, size: { width: number, height: number }): void {
  try {
    localStorage.setItem(detachSizeKey(pluginId), JSON.stringify(size));
  }
  catch (e: unknown) {
    logger.warn('spawnDetach', '保存分离窗口尺寸失败', e);
  }
}

export interface SpawnDetachOptions {
  /** 插件 ID */
  pluginId: string
  /** 窗口标题 */
  title: string
  /** 插件 manifest（含 detach 配置） */
  plugin?: PluginInfo | null
  /** 可选：编码进 URL 的插件数据（新窗可恢复） */
  pluginData?: Record<string, unknown>
  /**
   * 是否隐藏主窗并复位高度
   * Launcher 直拉 autoOpen 时应为 true
   */
  hideLauncher?: boolean
  /**
   * 主窗隐藏后的回调（如清空搜索、切回首页）
   * 必须在 hide 之后执行，避免用户看到空白 Launcher 闪帧
   */
  afterHideLauncher?: () => void | Promise<void>
}

export interface SpawnDetachResult {
  /** 是否成功拉起（含聚焦已有单例窗） */
  ok: boolean
  /** 窗口 label */
  label?: string
  /** 是否复用了已有单例窗 */
  reused?: boolean
}

/**
 * 隐藏 launcher 主窗，并恢复标准高度，避免下次唤醒残留异常高度
 */
async function hideLauncherCleanly(): Promise<void> {
  try {
    const mainWin = getCurrentWebviewWindow();
    if (!mainWin || (mainWin.label !== 'launcher' && mainWin.label !== 'main' && mainWin.label !== 'test')) {
      return;
    }
    // 先复位高度再隐藏，防止失焦保存几何时写入异常尺寸
    try {
      await invoke('set_expend_height', { height: LAUNCHER_STANDARD_HEIGHT });
    }
    catch (e: unknown) {
      logger.debug('spawnDetach', '复位主窗高度失败（非 Tauri 可忽略）', e);
    }
    try {
      await invoke('hide_window');
    }
    catch {
      await mainWin.hide();
    }
  }
  catch (e: unknown) {
    logger.debug('spawnDetach', '隐藏主窗口失败（非 Tauri 环境可忽略）', e);
  }
}

/**
 * 创建或聚焦插件分离窗口
 * @returns 是否成功拉起
 */
export async function spawnPluginDetachWindow(options: SpawnDetachOptions): Promise<SpawnDetachResult> {
  const { pluginId, title, plugin, pluginData, hideLauncher = true, afterHideLauncher } = options;

  if (!pluginId)
    return { ok: false };

  const isSingleton = isPluginSingleton(pluginId);

  // 单例：已有窗口则聚焦
  if (isSingleton) {
    const existingWin = await findExistingPluginWindow(pluginId);
    if (existingWin) {
      logger.info('spawnDetach', `插件 ${pluginId} 单例窗口已存在，直接激活`);
      try {
        if (typeof existingWin.unminimize === 'function')
          await existingWin.unminimize();
        if (typeof existingWin.show === 'function')
          await existingWin.show();
        if (typeof existingWin.setFocus === 'function')
          await existingWin.setFocus();
      }
      catch (e: unknown) {
        logger.warn('spawnDetach', `聚焦已有窗口失败: ${pluginId}`, e);
        return { ok: false };
      }
      // 先隐藏主窗，再清理状态，杜绝空白 Launcher 闪现
      if (hideLauncher)
        await hideLauncherCleanly();
      if (afterHideLauncher)
        await afterHideLauncher();
      return { ok: true, label: existingWin.label, reused: true };
    }
  }

  const label = isSingleton ? `plugin-window-${pluginId}` : `plugin-${pluginId}-${Date.now()}`;
  const dataParam
    = pluginData && Object.keys(pluginData).length > 0 ? `?data=${encodeURIComponent(JSON.stringify(pluginData))}` : '';
  const pluginUrl = `/#/plugin/${encodeURIComponent(pluginId)}${dataParam}`;
  logger.info('spawnDetach', `分离插件到独立窗口: ${label}, url: ${pluginUrl}`);

  // 以当前窗（通常为 launcher）为锚点计算位置
  const anchorWin = getCurrentWebviewWindow();
  const scaleFactor = await anchorWin.scaleFactor();
  const mainPos = await anchorWin.outerPosition();
  const mainSize = await anchorWin.outerSize();
  const logicalW = Math.round(mainSize.width / scaleFactor);
  const logicalH = Math.round(mainSize.height / scaleFactor);
  const logicalX = Math.round(mainPos.x / scaleFactor);
  const logicalY = Math.round(mainPos.y / scaleFactor);

  const cfg = plugin?.pluginSetting?.detach;
  const savedSize = readSavedDetachSize(pluginId);
  const winWidth = savedSize?.width ?? cfg?.width ?? logicalW;
  const winHeight = savedSize?.height ?? cfg?.height ?? logicalH;
  const winMinW = cfg?.minWidth ?? 480;
  const winMinH = cfg?.minHeight ?? 360;
  const winOnTop = cfg?.alwaysOnTop ?? false;
  const chrome = cfg?.chrome ?? 'default';
  // 异形挂件：chrome=none 且未显式声明 resizable
  const isShapeWindow = chrome === 'none' && cfg?.resizable !== true;
  const canResize = cfg?.resizable ?? !isShapeWindow;
  const hasShadow = cfg?.shadow ?? !isShapeWindow;
  const radius = chrome === 'compact' ? 10 : 12;

  let spawnX = logicalX + logicalW + 16;
  let spawnY = logicalY;
  try {
    const monitor = await currentMonitor();
    if (monitor) {
      const monW = Math.round(monitor.size.width / scaleFactor);
      const monX = Math.round(monitor.position.x / scaleFactor);
      if (spawnX + winWidth > monX + monW) {
        const leftX = logicalX - winWidth - 16;
        if (leftX >= monX) {
          spawnX = leftX;
        }
        else {
          spawnX = logicalX + 24;
          spawnY = logicalY + 24;
        }
      }
    }
  }
  catch (e: unknown) {
    logger.debug('spawnDetach', '获取屏幕尺寸失败，使用默认偏移', e);
    spawnX = logicalX + 24;
    spawnY = logicalY + 24;
  }

  // 先隐藏主窗并复位高度，再清理状态与创建子窗，避免空白 Launcher 闪现
  if (hideLauncher)
    await hideLauncherCleanly();
  if (afterHideLauncher)
    await afterHideLauncher();

  const win = new WebviewWindow(label, {
    url: pluginUrl,
    title,
    width: winWidth,
    height: winHeight,
    minWidth: winMinW,
    minHeight: winMinH,
    resizable: canResize,
    x: spawnX,
    y: spawnY,
    decorations: false,
    transparent: true,
    alwaysOnTop: winOnTop,
    shadow: hasShadow,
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
    logger.info('spawnDetach', `独立窗口已创建: ${label}`);
    setTimeout(() => {
      void win.show().then(() => win.setFocus());
    }, 80);
  });
  win.once('tauri://error', (err) => {
    logger.error('spawnDetach', `独立窗口创建失败: ${label}`, err);
  });
  win.onCloseRequested(async () => {
    try {
      const size = await win.innerSize();
      const sf = await win.scaleFactor();
      saveDetachSize(pluginId, {
        width: Math.round(size.width / sf),
        height: Math.round(size.height / sf),
      });
    }
    catch (e: unknown) {
      logger.debug('spawnDetach', '保存分离窗口尺寸失败', e);
    }
  });

  return { ok: true, label, reused: false };
}
