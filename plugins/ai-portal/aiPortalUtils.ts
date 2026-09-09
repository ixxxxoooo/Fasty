// @author ixxxxoooo
// ! AI 聚合入口：多窗口生命周期、登录态保活与悬浮胶囊注入

import type { UnlistenFn } from '@tauri-apps/api/event';
import type { AiPortalSettings, AiProviderDef, AiProviderId, BrowserResizedPayload } from './types';
import { listen } from '@tauri-apps/api/event';
import { fasty } from '@/services/fasty-api';
import {
  AI_PROVIDERS,
  DEFAULT_SETTINGS,
  getProvider,
  PLUGIN_ID,
  resolveWindowSize,
  SETTINGS_STORAGE_KEY,
} from './providers';

/** 窗口尺寸变更监听（模块单例，避免重复订阅） */
let resizeUnlisten: UnlistenFn | null = null;
/** 尺寸写入防抖定时器 */
let resizeSaveTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * 读取本地持久化配置（localStorage + fasty.db 双写）
 */
export async function loadSettings(): Promise<AiPortalSettings> {
  try {
    const local = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (local) {
      return mergeSettings(JSON.parse(local));
    }
  }
  catch {
    // 忽略解析异常
  }

  try {
    const dbVal = await fasty.db.get(PLUGIN_ID, 'settings_v1');
    if (dbVal && typeof dbVal === 'string') {
      return mergeSettings(JSON.parse(dbVal));
    }
  }
  catch {
    // 忽略异常
  }

  return {
    ...DEFAULT_SETTINGS,
    enabledProviders: { ...DEFAULT_SETTINGS.enabledProviders },
    windowSizes: {},
  };
}

/**
 * 合并默认配置，保证 enabledProviders / windowSizes 完整
 */
function mergeSettings(partial: Partial<AiPortalSettings>): AiPortalSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...partial,
    enabledProviders: {
      ...DEFAULT_SETTINGS.enabledProviders,
      ...(partial.enabledProviders || {}),
    },
    windowSizes: {
      ...(partial.windowSizes || {}),
    },
  };
}

/**
 * 保存本地持久化配置
 */
export async function saveSettings(settings: AiPortalSettings): Promise<void> {
  const serialized = JSON.stringify(settings);
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
  }
  catch {
    // 忽略
  }
  try {
    await fasty.db.put(PLUGIN_ID, 'settings_v1', serialized);
  }
  catch {
    // 忽略
  }
}

/**
 * 订阅 browser 窗口尺寸变更，按 windowId 回写到对应 Provider 记忆
 * 插件未挂载时也可在打开窗口时确保已订阅
 */
export async function ensureWindowSizeListener(): Promise<void> {
  if (resizeUnlisten)
    return;

  try {
    resizeUnlisten = await listen<BrowserResizedPayload>('browser-resized', (event) => {
      const payload = event.payload;
      if (!payload?.id || !payload.width || !payload.height)
        return;

      const provider = AI_PROVIDERS.find(p => p.windowId === payload.id);
      if (!provider)
        return;

      const width = Math.round(payload.width);
      const height = Math.round(payload.height);
      if (width < 320 || height < 240)
        return;

      if (resizeSaveTimer)
        clearTimeout(resizeSaveTimer);

      resizeSaveTimer = setTimeout(() => {
        void (async () => {
          const settings = await loadSettings();
          const prev = settings.windowSizes[provider.id];
          if (prev && prev.width === width && prev.height === height)
            return;
          settings.windowSizes = {
            ...settings.windowSizes,
            [provider.id]: { width, height },
          };
          await saveSettings(settings);
        })();
      }, 280);
    });
  }
  catch {
    // 非 Tauri 环境（单测）忽略
  }
}

/**
 * 生成注入到各 AI 官网的悬浮胶囊脚本
 *
 * 特性：
 * 1. 适配系统明/暗主题色（prefers-color-scheme）
 * 2. 尺寸更小，默认收起；可展开
 * 3. 可拖动定位，位置写入站点 localStorage 持久化
 * 4. 置顶 / 刷新 / 设置（跳转 ai-portal）
 */
export function generateCapsuleInjectionScript(providerId: AiProviderId, initialPinned: boolean = false): string {
  return `
(function() {
  if (window.__fasty_capsule_injected) return;
  window.__fasty_capsule_injected = true;

  var PROVIDER = ${JSON.stringify(providerId)};
  var INITIAL_PINNED = ${initialPinned ? 'true' : 'false'};
  var POS_KEY = 'fasty-ai-capsule-pos:' + PROVIDER;

  function injectCapsule() {
    if (document.getElementById('fasty-ai-capsule')) return;

    var style = document.createElement('style');
    style.id = 'fasty-ai-capsule-style';
    style.textContent = \`
      #fasty-ai-capsule {
        --fc-bg: rgba(255, 255, 255, 0.82);
        --fc-border: rgba(0, 0, 0, 0.08);
        --fc-fg: rgba(0, 0, 0, 0.55);
        --fc-fg-strong: rgba(0, 0, 0, 0.88);
        --fc-hover: rgba(0, 0, 0, 0.06);
        --fc-active-bg: color-mix(in srgb, #3b82f6 18%, transparent);
        --fc-active-fg: #2563eb;
        --fc-active-border: color-mix(in srgb, #3b82f6 40%, transparent);
        --fc-divider: rgba(0, 0, 0, 0.1);
        --fc-shadow: 0 2px 10px rgba(0, 0, 0, 0.1), 0 0 0 0.5px rgba(0, 0, 0, 0.04);
        position: fixed;
        top: 10px;
        right: 14px;
        left: auto;
        bottom: auto;
        z-index: 2147483647;
        display: inline-flex;
        align-items: center;
        gap: 2px;
        padding: 2px;
        background: var(--fc-bg);
        backdrop-filter: blur(16px) saturate(160%);
        -webkit-backdrop-filter: blur(16px) saturate(160%);
        border: 1px solid var(--fc-border);
        border-radius: 9999px;
        box-shadow: var(--fc-shadow);
        user-select: none;
        -webkit-user-select: none;
        pointer-events: auto;
        cursor: grab;
        transition: opacity 0.18s ease, box-shadow 0.18s ease;
      }
      #fasty-ai-capsule.dragging {
        cursor: grabbing;
        opacity: 0.92;
        transition: none;
      }
      @media (prefers-color-scheme: dark) {
        #fasty-ai-capsule {
          --fc-bg: rgba(28, 28, 32, 0.78);
          --fc-border: rgba(255, 255, 255, 0.12);
          --fc-fg: rgba(255, 255, 255, 0.62);
          --fc-fg-strong: #ffffff;
          --fc-hover: rgba(255, 255, 255, 0.12);
          --fc-active-bg: rgba(59, 130, 246, 0.28);
          --fc-active-fg: #60a5fa;
          --fc-active-border: rgba(59, 130, 246, 0.45);
          --fc-divider: rgba(255, 255, 255, 0.12);
          --fc-shadow: 0 3px 14px rgba(0, 0, 0, 0.35), 0 0 0 0.5px rgba(255, 255, 255, 0.06);
        }
      }
      #fasty-ai-capsule.collapsed .fasty-capsule-actions {
        display: none;
      }
      .fasty-capsule-actions {
        display: inline-flex;
        align-items: center;
        gap: 2px;
      }
      .fasty-capsule-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 22px;
        height: 22px;
        border-radius: 9999px;
        border: 1px solid transparent;
        background: transparent;
        color: var(--fc-fg);
        cursor: pointer;
        padding: 0;
        margin: 0;
        transition: all 0.14s ease;
        outline: none;
      }
      .fasty-capsule-btn:hover {
        background: var(--fc-hover);
        color: var(--fc-fg-strong);
      }
      .fasty-capsule-btn:active {
        transform: scale(0.92);
      }
      .fasty-capsule-btn.active {
        background: var(--fc-active-bg);
        border-color: var(--fc-active-border);
        color: var(--fc-active-fg);
      }
      .fasty-capsule-btn-close:hover {
        background: rgba(239, 68, 68, 0.18);
        color: #ef4444;
      }
      @media (prefers-color-scheme: dark) {
        #fasty-ai-capsule .fasty-capsule-btn-close:hover {
          background: rgba(239, 68, 68, 0.28);
          color: #f87171;
        }
      }
      .fasty-capsule-divider {
        width: 1px;
        height: 12px;
        background: var(--fc-divider);
        margin: 0 1px;
      }
      #fasty-ai-capsule.collapsed .fasty-capsule-toggle svg {
        transform: rotate(180deg);
      }
      .fasty-capsule-grip {
        width: 14px;
        height: 22px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: grab;
        color: var(--fc-fg);
        flex-shrink: 0;
      }
    \`;
    (document.head || document.documentElement).appendChild(style);

    var capsule = document.createElement('div');
    capsule.id = 'fasty-ai-capsule';
    capsule.className = 'collapsed';
    capsule.title = '拖动手柄可移动；点击箭头展开';

    try {
      var saved = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
      if (saved && typeof saved.left === 'number' && typeof saved.top === 'number') {
        capsule.style.left = Math.max(0, saved.left) + 'px';
        capsule.style.top = Math.max(0, saved.top) + 'px';
        capsule.style.right = 'auto';
      }
    } catch (e) { console.warn('[Fasty] 胶囊位置恢复失败', e); }

    var grip = document.createElement('div');
    grip.className = 'fasty-capsule-grip';
    grip.title = '拖动移动位置';
    grip.innerHTML = '<svg width="8" height="12" viewBox="0 0 8 12" fill="currentColor"><circle cx="2" cy="2" r="1"/><circle cx="6" cy="2" r="1"/><circle cx="2" cy="6" r="1"/><circle cx="6" cy="6" r="1"/><circle cx="2" cy="10" r="1"/><circle cx="6" cy="10" r="1"/></svg>';

    var actions = document.createElement('div');
    actions.className = 'fasty-capsule-actions';

    var pinBtn = document.createElement('button');
    pinBtn.className = 'fasty-capsule-btn' + (INITIAL_PINNED ? ' active' : '');
    pinBtn.title = INITIAL_PINNED ? '取消窗口置顶' : '窗口置顶显示';
    pinBtn.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="17" x2="12" y2="22"></line><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"></path></svg>';
    pinBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      e.preventDefault();
      window.location.href = 'fasty://action/pin';
    });

    var reloadBtn = document.createElement('button');
    reloadBtn.className = 'fasty-capsule-btn';
    reloadBtn.title = '刷新网页会话';
    reloadBtn.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M8 16H3v5"></path></svg>';
    reloadBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      e.preventDefault();
      window.location.reload();
    });

    var externalBtn = document.createElement('button');
    externalBtn.className = 'fasty-capsule-btn';
    externalBtn.title = '用系统浏览器打开（适合谷歌登录授权）';
    externalBtn.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>';
    externalBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      e.preventDefault();
      window.location.href = 'fasty://action/open-external?url=' + encodeURIComponent(location.href);
    });

    var divider = document.createElement('div');
    divider.className = 'fasty-capsule-divider';

    var settingsBtn = document.createElement('button');
    settingsBtn.className = 'fasty-capsule-btn';
    settingsBtn.title = '打开 AI 聚合中文设置';
    settingsBtn.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>';
    settingsBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      e.preventDefault();
      window.location.href = 'fasty://action/settings?plugin=ai-portal';
    });

    var closeBtn = document.createElement('button');
    closeBtn.className = 'fasty-capsule-btn fasty-capsule-btn-close';
    closeBtn.title = '彻底关闭窗口';
    closeBtn.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      e.preventDefault();
      window.location.href = 'fasty://action/close';
    });

    actions.appendChild(pinBtn);
    actions.appendChild(reloadBtn);
    actions.appendChild(externalBtn);
    actions.appendChild(divider);
    actions.appendChild(settingsBtn);
    actions.appendChild(closeBtn);

    var toggleBtn = document.createElement('button');
    toggleBtn.className = 'fasty-capsule-btn fasty-capsule-toggle';
    toggleBtn.title = '展开工具栏';
    toggleBtn.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>';
    toggleBtn.addEventListener('click', function(e) {
      if (capsule.__fasty_did_drag) return;
      e.stopPropagation();
      e.preventDefault();
      var collapsed = capsule.classList.toggle('collapsed');
      toggleBtn.title = collapsed ? '展开工具栏' : '收起工具栏';
    });

    capsule.appendChild(grip);
    capsule.appendChild(actions);
    capsule.appendChild(toggleBtn);

    // 仅从握把 / 收起态胶囊本体启动拖动，避免挡住按钮点击
    var dragState = null;
    function onDragStart(e, clientX, clientY) {
      var rect = capsule.getBoundingClientRect();
      dragState = {
        startX: clientX,
        startY: clientY,
        origLeft: rect.left,
        origTop: rect.top,
        moved: false,
      };
      capsule.__fasty_did_drag = false;
    }
    function onDragMove(clientX, clientY) {
      if (!dragState) return;
      var dx = clientX - dragState.startX;
      var dy = clientY - dragState.startY;
      if (!dragState.moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
        dragState.moved = true;
        capsule.__fasty_did_drag = true;
        capsule.classList.add('dragging');
      }
      if (!dragState.moved) return;
      var left = Math.min(window.innerWidth - capsule.offsetWidth - 4, Math.max(4, dragState.origLeft + dx));
      var top = Math.min(window.innerHeight - capsule.offsetHeight - 4, Math.max(4, dragState.origTop + dy));
      capsule.style.left = left + 'px';
      capsule.style.top = top + 'px';
      capsule.style.right = 'auto';
    }
    function onDragEnd() {
      if (!dragState) return;
      if (dragState.moved) {
        try {
          localStorage.setItem(POS_KEY, JSON.stringify({
            left: parseFloat(capsule.style.left) || 0,
            top: parseFloat(capsule.style.top) || 0,
          }));
        } catch (err) { console.warn('[Fasty] 胶囊位置保存失败', err); }
      }
      capsule.classList.remove('dragging');
      dragState = null;
      setTimeout(function() { capsule.__fasty_did_drag = false; }, 40);
    }

    function bindDrag(el) {
      el.addEventListener('mousedown', function(e) {
        if (e.button !== 0) return;
        e.preventDefault();
        onDragStart(e, e.clientX, e.clientY);
        function move(ev) { onDragMove(ev.clientX, ev.clientY); }
        function up() {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
          onDragEnd();
        }
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
      });
    }
    bindDrag(grip);
    // 收起态：整颗胶囊可拖（点按仍由 toggle 处理展开）
    capsule.addEventListener('mousedown', function(e) {
      if (!capsule.classList.contains('collapsed')) return;
      if (e.button !== 0) return;
      if (e.target.closest && e.target.closest('.fasty-capsule-btn')) return;
      onDragStart(e, e.clientX, e.clientY);
      function move(ev) { onDragMove(ev.clientX, ev.clientY); }
      function up() {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        onDragEnd();
      }
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });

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
 * 唤起或创建指定 Provider 的独立会话窗口
 *
 * 固定 windowId + hide_on_close 保证登录态与会话保活；各 Provider 窗口彼此独立；
 * 尺寸优先使用该 Provider 记忆值。
 */
export async function openProviderWindow(
  providerId: AiProviderId,
  settings?: Partial<AiPortalSettings>,
): Promise<string> {
  const provider = getProvider(providerId);
  if (!provider) {
    throw new Error(`未知 AI Provider: ${providerId}`);
  }

  await ensureWindowSizeListener();

  const currentSettings = await loadSettings();
  const merged: AiPortalSettings = {
    ...currentSettings,
    ...settings,
    enabledProviders: {
      ...currentSettings.enabledProviders,
      ...(settings?.enabledProviders || {}),
    },
    windowSizes: {
      ...currentSettings.windowSizes,
      ...(settings?.windowSizes || {}),
    },
  };

  const { width, height } = resolveWindowSize(merged, providerId);
  const initScript = generateCapsuleInjectionScript(providerId, merged.alwaysOnTop);

  return await fasty.browser.open(provider.url, {
    id: provider.windowId,
    title: provider.name,
    width,
    height,
    always_on_top: merged.alwaysOnTop,
    resizable: true,
    center: true,
    hide_on_close: true,
    initialization_script: initScript,
  });
}

/** 聚焦已有窗口，不存在则重新打开 */
export async function focusProviderWindow(providerId: AiProviderId): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  try {
    await ensureWindowSizeListener();
    await fasty.browser.show(provider.windowId);
  }
  catch {
    await openProviderWindow(providerId);
  }
}

/** 隐藏指定窗口 */
export async function hideProviderWindow(providerId: AiProviderId): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  try {
    await fasty.browser.hide(provider.windowId);
  }
  catch {
    // 忽略
  }
}

/** 关闭并销毁指定窗口 */
export async function closeProviderWindow(providerId: AiProviderId): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  try {
    await fasty.browser.close(provider.windowId);
  }
  catch {
    // 忽略
  }
}

/** 重新加载会话网页 */
export async function reloadProviderSession(providerId: AiProviderId): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  try {
    await fasty.browser.navigate(provider.windowId, provider.url);
  }
  catch {
    await openProviderWindow(providerId);
  }
}

/** 设置窗口置顶 */
export async function setProviderAlwaysOnTop(providerId: AiProviderId, flag: boolean): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  try {
    await fasty.browser.setAlwaysOnTop(provider.windowId, flag);
  }
  catch {
    // 忽略
  }
}

/** 检查窗口是否在活跃列表中 */
export async function checkProviderWindowActive(providerId: AiProviderId): Promise<boolean> {
  const provider = getProvider(providerId);
  if (!provider)
    return false;
  try {
    const list = await fasty.browser.list();
    if (Array.isArray(list)) {
      return list.some(item => item.id === provider.windowId);
    }
  }
  catch {
    // 忽略
  }
  return false;
}

/** 批量查询所有 Provider 窗口活跃状态 */
export async function checkAllWindowsActive(): Promise<Record<AiProviderId, boolean>> {
  const result = Object.fromEntries(AI_PROVIDERS.map(p => [p.id, false])) as Record<AiProviderId, boolean>;

  try {
    const list = await fasty.browser.list();
    if (Array.isArray(list)) {
      const ids = new Set(list.map(item => item.id));
      for (const p of AI_PROVIDERS) {
        result[p.id] = ids.has(p.windowId);
      }
    }
  }
  catch {
    // 忽略
  }
  return result;
}

/**
 * 清除指定官网本地会话（登出并重置）
 * 保留胶囊位置键，避免清缓存后布局丢失
 */
export async function clearProviderSession(providerId: AiProviderId): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  const safeUrl = JSON.stringify(provider.url);
  const posKey = JSON.stringify(`fasty-ai-capsule-pos:${providerId}`);
  const clearScript = `
try {
  var __pos = localStorage.getItem(${posKey});
  localStorage.clear();
  sessionStorage.clear();
  if (__pos) localStorage.setItem(${posKey}, __pos);
  location.href = ${safeUrl};
} catch(e) { console.warn('[Fasty] 清理存储失败', e); }
`.trim();

  try {
    await fasty.browser.eval(provider.windowId, clearScript);
  }
  catch {
    await openProviderWindow(providerId);
    try {
      await fasty.browser.eval(provider.windowId, clearScript);
    }
    catch {
      // 忽略
    }
  }
}

/** 导出 Provider 列表供组件使用 */
export function listProviders(): AiProviderDef[] {
  return AI_PROVIDERS;
}
