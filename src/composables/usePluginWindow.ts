// @author ixxxxoooo
/**
 * 插件 Webview 窗口封装
 *
 * 内置插件应通过本 composable 操作当前窗口或创建子窗口，
 * 避免在业务代码中直接 import `@tauri-apps/api/webviewWindow`。
 */

import type { WebviewOptions } from '@tauri-apps/api/webview';
import type { WindowOptions } from '@tauri-apps/api/window';
import { LogicalSize } from '@tauri-apps/api/dpi';
import { getCurrentWebviewWindow, WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Effect, EffectState } from '@tauri-apps/api/window';

export type PluginWebviewWindow = WebviewWindow;

export type CreatePluginWebviewOptions = WindowOptions & Omit<WebviewOptions, 'x' | 'y' | 'width' | 'height'>;

/** 供插件创建 HUD 风格透明窗时复用（避免插件直连 @tauri-apps/api/window） */
export { Effect, EffectState };

/** 获取当前插件所在的 Webview 窗口实例 */
export function getCurrent(): WebviewWindow {
  return getCurrentWebviewWindow();
}

/** 隐藏当前窗口 */
export async function hide(): Promise<void> {
  await getCurrentWebviewWindow().hide();
}

/** 显示当前窗口 */
export async function show(): Promise<void> {
  await getCurrentWebviewWindow().show();
}

/** 关闭当前窗口 */
export async function close(): Promise<void> {
  await getCurrentWebviewWindow().close();
}

/** 设置当前窗口是否置顶 */
export async function setAlwaysOnTop(alwaysOnTop: boolean): Promise<void> {
  await getCurrentWebviewWindow().setAlwaysOnTop(alwaysOnTop);
}

/** 设置当前窗口尺寸（逻辑像素） */
export async function setSize(width: number, height: number): Promise<void> {
  await getCurrentWebviewWindow().setSize(new LogicalSize(width, height));
}

/**
 * 创建新的 Webview 窗口（独立插件窗或工具窗）
 * @param label 窗口唯一 label
 * @param options Tauri WebviewWindow 构造选项
 */
export function createWebview(label: string, options: CreatePluginWebviewOptions): WebviewWindow {
  return new WebviewWindow(label, options);
}

/** 插件窗口操作集合（便于按需解构） */
export function usePluginWindow() {
  return {
    getCurrent,
    hide,
    show,
    close,
    setAlwaysOnTop,
    setSize,
    createWebview,
  };
}
