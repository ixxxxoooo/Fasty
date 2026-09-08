// @author ixxxxoooo
// ! DeepSeek 核心窗口生命周期与数据管理工具

import type { DeepSeekSettings } from './types';
import { fasty } from '@/services/fasty-api';

export const DEEPSEEK_URL = 'https://chat.deepseek.com';
export const DEEPSEEK_WINDOW_ID = 'ubrowser_deepseek';
export const SETTINGS_STORAGE_KEY = 'fasty-deepseek-settings-v1';

export const DEFAULT_SETTINGS: DeepSeekSettings = {
  autoSummon: true,
  alwaysOnTop: false,
  width: 1100,
  height: 780,
};

/**
 * 读取 DeepSeek 本地持久化配置
 */
export async function loadSettings(): Promise<DeepSeekSettings> {
  try {
    const local = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (local) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(local) };
    }
  }
  catch {
    // 忽略解析异常
  }

  try {
    const dbVal = await fasty.db.get('deepseek', 'settings_v1');
    if (dbVal && typeof dbVal === 'string') {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(dbVal) };
    }
  }
  catch {
    // 忽略异常
  }

  return { ...DEFAULT_SETTINGS };
}

/**
 * 保存 DeepSeek 本地持久化配置
 */
export async function saveSettings(settings: DeepSeekSettings): Promise<void> {
  const serialized = JSON.stringify(settings);
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
  }
  catch {
    // 忽略异常
  }
  try {
    await fasty.db.put('deepseek', 'settings_v1', serialized);
  }
  catch {
    // 忽略异常
  }
}

/**
 * 唤起或创建 DeepSeek 独立会话窗口
 *
 * 1. 若窗口已创建，直接激活置顶并聚焦（0ms 毫秒级无感唤醒，不重新白屏加载）
 * 2. 若窗口尚未创建，创建原生 top-level webview，数据自动持久化到本地 WKWebsiteDataStore
 */
export async function openDeepSeekWindow(settings?: Partial<DeepSeekSettings>): Promise<string> {
  const merged: DeepSeekSettings = { ...DEFAULT_SETTINGS, ...settings };

  return await fasty.ubrowser.open(DEEPSEEK_URL, {
    id: DEEPSEEK_WINDOW_ID,
    title: 'DeepSeek',
    width: merged.width,
    height: merged.height,
    always_on_top: merged.alwaysOnTop,
    resizable: true,
    center: true,
    hide_on_close: true,
  });
}

/**
 * 聚焦激活 DeepSeek 窗口
 */
export async function focusDeepSeekWindow(): Promise<void> {
  try {
    await fasty.ubrowser.show(DEEPSEEK_WINDOW_ID);
  }
  catch {
    // 窗口可能尚未创建，尝试重新打开
    await openDeepSeekWindow();
  }
}

/**
 * 隐藏 DeepSeek 窗口
 */
export async function hideDeepSeekWindow(): Promise<void> {
  try {
    await fasty.ubrowser.hide(DEEPSEEK_WINDOW_ID);
  }
  catch {
    // 忽略
  }
}

/**
 * 彻底销毁关闭 DeepSeek 窗口
 */
export async function closeDeepSeekWindow(): Promise<void> {
  try {
    await fasty.ubrowser.close(DEEPSEEK_WINDOW_ID);
  }
  catch {
    // 忽略
  }
}

/**
 * 重新加载会话网页
 */
export async function reloadDeepSeekSession(): Promise<void> {
  try {
    await fasty.ubrowser.navigate(DEEPSEEK_WINDOW_ID, DEEPSEEK_URL);
  }
  catch {
    await openDeepSeekWindow();
  }
}

/**
 * 切换窗口置顶状态
 */
export async function setDeepSeekAlwaysOnTop(flag: boolean): Promise<void> {
  try {
    await fasty.ubrowser.setAlwaysOnTop(DEEPSEEK_WINDOW_ID, flag);
  }
  catch {
    // 忽略
  }
}

/**
 * 检查 DeepSeek 窗口当前是否处于活跃列表中
 */
export async function checkDeepSeekWindowActive(): Promise<boolean> {
  try {
    const list = await fasty.ubrowser.list();
    if (Array.isArray(list)) {
      return list.some(item => item.id === DEEPSEEK_WINDOW_ID);
    }
  }
  catch {
    // 忽略
  }
  return false;
}

/**
 * 清除 DeepSeek 网页端本地会话（登出并重置）
 */
export async function clearDeepSeekSession(): Promise<void> {
  try {
    await fasty.ubrowser.eval(
      DEEPSEEK_WINDOW_ID,
      'try { localStorage.clear(); sessionStorage.clear(); location.href = "https://chat.deepseek.com"; } catch(e) {}',
    );
  }
  catch {
    // 忽略
  }
}
