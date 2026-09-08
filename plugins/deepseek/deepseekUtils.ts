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
 * 生成注入到 DeepSeek 网页端中的 macOS 原生质感悬浮胶囊工具栏脚本
 *
 * 功能：
 * 1. 置顶 / 取消置顶按钮（📌），点击触发 fasty://action/pin
 * 2. 刷新网页会话按钮（🔄）
 * 3. 插件设置按钮（⚙️），点击触发 fasty://action/settings?plugin=deepseek，唤出主启动器设置页面
 * 4. 挂载 window.__fasty_set_pinned(bool) 实时双向联动置顶视觉高亮
 */
export function generateDeepSeekInjectionScript(initialPinned: boolean = false): string {
  return `
(function() {
  if (window.__fasty_capsule_injected) return;
  window.__fasty_capsule_injected = true;

  function injectCapsule() {
    if (document.getElementById('fasty-ds-capsule')) return;

    var style = document.createElement('style');
    style.id = 'fasty-ds-capsule-style';
    style.textContent = \`
      #fasty-ds-capsule {
        position: fixed !important;
        top: 12px !important;
        right: 18px !important;
        z-index: 2147483647 !important;
        display: inline-flex !important;
        align-items: center !important;
        gap: 4px !important;
        padding: 3px 6px !important;
        background: rgba(24, 24, 28, 0.78) !important;
        backdrop-filter: blur(20px) saturate(180%) !important;
        -webkit-backdrop-filter: blur(20px) saturate(180%) !important;
        border: 1px solid rgba(255, 255, 255, 0.14) !important;
        border-radius: 9999px !important;
        box-shadow: 0 4px 18px rgba(0, 0, 0, 0.32), 0 0 0 0.5px rgba(255, 255, 255, 0.08) !important;
        user-select: none !important;
        -webkit-user-select: none !important;
        pointer-events: auto !important;
        transition: opacity 0.2s ease, transform 0.2s ease !important;
      }
      .fasty-capsule-btn {
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        width: 26px !important;
        height: 26px !important;
        border-radius: 9999px !important;
        border: 1px solid transparent !important;
        background: transparent !important;
        color: rgba(255, 255, 255, 0.72) !important;
        cursor: pointer !important;
        padding: 0 !important;
        margin: 0 !important;
        transition: all 0.15s ease !important;
        outline: none !important;
      }
      .fasty-capsule-btn:hover {
        background: rgba(255, 255, 255, 0.14) !important;
        color: #ffffff !important;
      }
      .fasty-capsule-btn:active {
        transform: scale(0.92) !important;
      }
      .fasty-capsule-btn.active {
        background: rgba(59, 130, 246, 0.28) !important;
        border-color: rgba(59, 130, 246, 0.45) !important;
        color: #60a5fa !important;
      }
      .fasty-capsule-divider {
        width: 1px !important;
        height: 14px !important;
        background: rgba(255, 255, 255, 0.14) !important;
        margin: 0 1px !important;
      }
    \`;
    (document.head || document.documentElement).appendChild(style);

    var capsule = document.createElement('div');
    capsule.id = 'fasty-ds-capsule';

    var pinBtn = document.createElement('button');
    pinBtn.className = 'fasty-capsule-btn' + (${initialPinned} ? ' active' : '');
    pinBtn.title = ${initialPinned} ? '取消窗口置顶' : '窗口置顶显示';
    pinBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="17" x2="12" y2="22"></line><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"></path></svg>';
    pinBtn.onclick = function(e) {
      e.stopPropagation();
      e.preventDefault();
      window.location.href = 'fasty://action/pin';
    };

    var reloadBtn = document.createElement('button');
    reloadBtn.className = 'fasty-capsule-btn';
    reloadBtn.title = '刷新网页会话';
    reloadBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M8 16H3v5"></path></svg>';
    reloadBtn.onclick = function(e) {
      e.stopPropagation();
      e.preventDefault();
      window.location.reload();
    };

    var divider = document.createElement('div');
    divider.className = 'fasty-capsule-divider';

    var settingsBtn = document.createElement('button');
    settingsBtn.className = 'fasty-capsule-btn';
    settingsBtn.title = '返回插件设置';
    settingsBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>';
    settingsBtn.onclick = function(e) {
      e.stopPropagation();
      e.preventDefault();
      window.location.href = 'fasty://action/settings?plugin=deepseek';
    };

    capsule.appendChild(pinBtn);
    capsule.appendChild(reloadBtn);
    capsule.appendChild(divider);
    capsule.appendChild(settingsBtn);

    window.__fasty_set_pinned = function(isPinned) {
      if (isPinned) {
        pinBtn.classList.add('active');
        pinBtn.title = '取消窗口置顶';
      } else {
        pinBtn.classList.remove('active');
        pinBtn.title = '窗口置顶显示';
      }
    };

    (document.body || document.documentElement).appendChild(capsule);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectCapsule);
  } else {
    injectCapsule();
  }
})();
  `.trim();
}

/**
 * 唤起或创建 DeepSeek 独立会话窗口
 *
 * 1. 若窗口已创建，直接激活置顶并聚焦（0ms 毫秒级无感唤醒，不重新白屏加载）
 * 2. 若窗口尚未创建，创建原生 top-level webview，数据自动持久化到本地 WKWebsiteDataStore
 * 3. 自动注入悬浮胶囊工具栏（置顶开关、刷新、返回设置）
 */
export async function openDeepSeekWindow(settings?: Partial<DeepSeekSettings>): Promise<string> {
  const currentSettings = await loadSettings();
  const merged: DeepSeekSettings = { ...currentSettings, ...settings };
  const initScript = generateDeepSeekInjectionScript(merged.alwaysOnTop);

  return await fasty.ubrowser.open(DEEPSEEK_URL, {
    id: DEEPSEEK_WINDOW_ID,
    title: 'DeepSeek',
    width: merged.width,
    height: merged.height,
    always_on_top: merged.alwaysOnTop,
    resizable: true,
    center: true,
    hide_on_close: true,
    initialization_script: initScript,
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
