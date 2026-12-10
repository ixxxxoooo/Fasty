// @author ixxxxoooo
import type { DesignDirection, IconStyle, MotionMode } from '@/utils/appearance';
import { invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { getAllSettings, setLauncherShortcut, setSetting } from '@/services/tauri';
import {
  DEFAULT_DESIGN,
  DEFAULT_ICON_STYLE,
  DEFAULT_MOTION,
  isDesignDirection,
  isIconStyle,
  isMotionMode,
} from '@/utils/appearance';
import { logger } from '@/utils/logger';

/** 是否已订阅 setting-changed（避免重复 listen） */
let settingChangedBound = false;
/** setting-changed 事件的取消订阅函数 */
let unlistenSettingChanged: (() => void) | null = null;

export type ThemeMode = 'light' | 'dark' | 'system';

export interface CustomAiProvider {
  id: string
  name: string
  baseUrl: string
  apiKey?: string
  defaultModel?: string
  models?: string[]
}

/** 合法的主题值，防止脏数据写入 */
const THEME_VALUES: ThemeMode[] = ['light', 'dark', 'system'];

export const useSettingsStore = defineStore('settings', () => {
  const theme = ref<ThemeMode>('system');
  /** 设计方向（默认原生质感） */
  const design = ref<DesignDirection>(DEFAULT_DESIGN);
  /** 插件图标风格（默认极简扁平） */
  const iconStyle = ref<IconStyle>(DEFAULT_ICON_STYLE);
  /** 动画档位（默认丰富） */
  const motion = ref<MotionMode>(DEFAULT_MOTION);
  /** 托盘样式：menu=经典菜单 / panel=信息面板（左键弹出浮层，右键仍为菜单） */
  const trayStyle = ref<'menu' | 'panel'>('menu');
  const language = ref('zh-CN');
  /** 强制键盘输入源 ID；空字符串 = 不切换 */
  const forceKeyboard = ref('');
  const compactMode = ref(false);
  const clipboardEnabled = ref(true);
  /** 发现新版本后自动下载 */
  const autoUpdate = ref(true);
  const clipboardLimit = ref(50);
  /** 清理策略：count=按数量 / days=保留近30天 */
  const clipboardRetention = ref<'count' | 'days'>('count');
  const fileSearchEnabled = ref(false);
  /** 空搜索时是否显示「最近使用」前 5 条 */
  const showRecentUsage = ref(false);
  /** 自动粘贴搜索框：off | 毫秒数字符串（复制后多久内呼出则粘贴） */
  const autoPasteSearch = ref('5000');
  /** 自动清空搜索框：off | 0（立即）| 毫秒数字符串（隐藏后多久清空） */
  const autoClearSearch = ref('180000');
  const globalShortcut = ref('Option+Space');
  // ── 超级面板 ──
  const superPanelShortcut = ref('Option+C');
  const superPanelOpacity = ref(85);
  const superPanelBlur = ref(28);
  const superPanelShowRecents = ref(true);
  const superPanelShowClipboard = ref(true);
  const superPanelQuickTools = ref<string[]>([
    'screenshot',
    'clipboard-history',
    'translator',
    'ai-chat',
    'memo',
    'calc-pad',
    'system-info',
    'json-formatter',
  ]);
  // ── AI 配置 ──
  const aiEnabled = ref(false);
  const aiProvider = ref('openai');
  const aiApiKey = ref('');
  const aiBaseUrl = ref('');
  const aiModel = ref('');
  const aiMaxTokens = ref(8192);
  const aiTemperature = ref(0.7);
  const aiReasoningEnabled = ref(true);
  const aiCustomProviders = ref<CustomAiProvider[]>([]);
  const isLoading = ref(false);
  const isLoaded = ref(false);

  /** 订阅插件/其他窗口写入的设置变更，保持宿主 Store 同步 */
  function bindSettingChangedListener(): void {
    if (settingChangedBound)
      return;
    settingChangedBound = true;
    void listen<{ key: string, value: string }>('setting-changed', (event) => {
      applySetting(event.payload.key, event.payload.value);
    })
      .then((unlisten) => {
        unlistenSettingChanged = unlisten;
      })
      .catch((e: unknown) => {
        settingChangedBound = false;
        logger.warn('settings', '订阅 setting-changed 失败', e);
      });
  }

  /** 取消 setting-changed 订阅（Store 销毁 / 测试清理时调用） */
  function disposeSettingChangedListener(): void {
    unlistenSettingChanged?.();
    unlistenSettingChanged = null;
    settingChangedBound = false;
  }

  /** 从后端加载所有设置 */
  async function loadSettings() {
    if (isLoaded.value)
      return;
    isLoading.value = true;
    try {
      const settings = await getAllSettings();
      for (const item of settings) {
        applySetting(item.key, item.value);
      }
      isLoaded.value = true;
      bindSettingChangedListener();
    }
    catch (e) {
      logger.error('settings', '加载设置失败', e);
    }
    finally {
      isLoading.value = false;
    }
  }

  /**
   * 应用单个设置值到本地状态
   * @param key 设置键
   * @param value 设置值
   */
  function applySetting(key: string, value: string) {
    switch (key) {
      case 'theme':
        if (THEME_VALUES.includes(value as ThemeMode)) {
          theme.value = value as ThemeMode;
        }
        break;
      case 'design':
        if (isDesignDirection(value)) {
          design.value = value;
        }
        break;
      case 'icon_style':
        if (isIconStyle(value)) {
          iconStyle.value = value;
        }
        break;
      case 'motion':
        if (isMotionMode(value)) {
          motion.value = value;
        }
        break;
      case 'tray_style':
        if (value === 'menu' || value === 'panel') {
          trayStyle.value = value;
        }
        break;
      case 'language':
        language.value = value;
        break;
      case 'force_keyboard':
        forceKeyboard.value = value;
        break;
      case 'compact_mode':
        compactMode.value = value === 'true';
        break;
      case 'clipboard_enabled':
        clipboardEnabled.value = value === 'true';
        break;
      case 'auto_update':
        autoUpdate.value = value !== 'false';
        break;
      case 'clipboard_limit': {
        const parsed = parseInt(value, 10);
        clipboardLimit.value = Number.isFinite(parsed) && parsed > 0 ? parsed : 50;
        break;
      }
      case 'clipboard_retention':
        clipboardRetention.value = value === 'days' ? 'days' : 'count';
        break;
      case 'file_search_enabled':
        fileSearchEnabled.value = value === 'true';
        break;
      case 'show_recent_usage':
        showRecentUsage.value = value === 'true';
        break;
      case 'auto_paste_search':
        if (value === 'off' || (/^\d+$/.test(value) && Number.parseInt(value, 10) > 0)) {
          autoPasteSearch.value = value;
        }
        break;
      case 'auto_clear_search':
        if (value === 'off' || (/^\d+$/.test(value) && Number.parseInt(value, 10) >= 0)) {
          autoClearSearch.value = value;
        }
        break;
      case 'shortcut':
        if (value) {
          globalShortcut.value = value;
        }
        break;
      case 'super_panel_shortcut':
        if (value) {
          superPanelShortcut.value = value;
        }
        break;
      case 'super_panel_opacity': {
        const parsed = parseInt(value, 10);
        superPanelOpacity.value = Number.isFinite(parsed) && parsed >= 30 && parsed <= 100 ? parsed : 85;
        break;
      }
      case 'super_panel_blur': {
        const parsed = parseInt(value, 10);
        superPanelBlur.value = Number.isFinite(parsed) && parsed >= 0 && parsed <= 60 ? parsed : 28;
        break;
      }
      case 'super_panel_show_recents':
        superPanelShowRecents.value = value !== 'false';
        break;
      case 'super_panel_show_clipboard':
        superPanelShowClipboard.value = value !== 'false';
        break;
      case 'super_panel_quick_tools':
        try {
          const parsed = JSON.parse(value);
          if (Array.isArray(parsed) && parsed.length > 0) {
            superPanelQuickTools.value = parsed.map(String);
          }
        }
        catch (e: unknown) {
          logger.debug('settings', '解析 super_panel_quick_tools 失败，保持默认', e);
        }
        break;
      // ── AI 配置 ──
      case 'ai_enabled':
        aiEnabled.value = value === 'true';
        break;
      case 'ai_provider':
        aiProvider.value = value || 'openai';
        break;
      case 'ai_api_key':
        aiApiKey.value = value;
        break;
      case 'ai_base_url':
        aiBaseUrl.value = value;
        break;
      case 'ai_model':
        aiModel.value = value;
        break;
      case 'ai_max_tokens': {
        const tokens = parseInt(value, 10);
        aiMaxTokens.value = Number.isFinite(tokens) && tokens > 0 ? tokens : 8192;
        break;
      }
      case 'ai_temperature': {
        const temp = Number.parseFloat(value);
        aiTemperature.value = Number.isFinite(temp) ? temp : 0.7;
        break;
      }
      case 'ai_reasoning_enabled':
        aiReasoningEnabled.value = value !== 'false';
        break;
      case 'ai_custom_providers':
        try {
          const parsed = JSON.parse(value);
          if (Array.isArray(parsed)) {
            aiCustomProviders.value = parsed;
          }
        }
        catch (e: unknown) {
          logger.warn('settings', '解析 ai_custom_providers 失败', e);
          aiCustomProviders.value = [];
        }
        break;
    }
  }

  /**
   * 更新设置并持久化
   * @param key 设置键
   * @param value 设置值
   */
  async function updateSetting(key: string, value: string) {
    await setSetting(key, value);
    applySetting(key, value);
    try {
      await emit('setting-changed', { key, value });
    }
    catch (e) {
      logger.warn('settings', '广播设置变更事件失败', e);
    }
    // 剪贴板开关立即生效
    if (key === 'clipboard_enabled') {
      await invoke('set_clipboard_monitor', { enabled: value === 'true' });
    }
  }

  /** 保存自定义服务商列表并持久化 */
  async function saveCustomProviders(providers: CustomAiProvider[]) {
    aiCustomProviders.value = [...providers];
    await updateSetting('ai_custom_providers', JSON.stringify(providers));
  }

  /** 添加或更新单个自定义服务商 */
  async function saveCustomProvider(provider: CustomAiProvider) {
    const list = [...aiCustomProviders.value];
    const index = list.findIndex(p => p.id === provider.id);
    if (index >= 0) {
      list[index] = { ...provider };
    }
    else {
      list.push({ ...provider });
    }
    await saveCustomProviders(list);
  }

  /** 删除自定义服务商 */
  async function deleteCustomProvider(providerId: string) {
    const list = aiCustomProviders.value.filter(p => p.id !== providerId);
    await saveCustomProviders(list);
    if (aiProvider.value === providerId) {
      await updateSetting('ai_provider', 'openai');
      await updateSetting('ai_base_url', '');
      await updateSetting('ai_model', 'gpt-4o');
    }
  }

  /**
   * 更新全局唤起快捷键（后端注册 + 持久化）
   * @param shortcut 新快捷键，如 "Option+Space"
   */
  async function updateGlobalShortcut(shortcut: string) {
    const canonical = await setLauncherShortcut(shortcut);
    globalShortcut.value = canonical;
  }

  /**
   * 更新超级面板快捷键（后端注册 + 持久化）
   * @param shortcut 新快捷键，空字符串表示禁用
   */
  async function updateSuperPanelShortcut(shortcut: string) {
    const canonical = await invoke<string>('set_super_panel_shortcut', { shortcut });
    superPanelShortcut.value = canonical;
  }

  return {
    disposeSettingChangedListener,
    theme,
    design,
    iconStyle,
    motion,
    trayStyle,
    language,
    forceKeyboard,
    compactMode,
    clipboardEnabled,
    autoUpdate,
    clipboardLimit,
    clipboardRetention,
    fileSearchEnabled,
    showRecentUsage,
    autoPasteSearch,
    autoClearSearch,
    globalShortcut,
    // 超级面板
    superPanelShortcut,
    superPanelOpacity,
    superPanelBlur,
    superPanelShowRecents,
    superPanelShowClipboard,
    superPanelQuickTools,
    updateSuperPanelShortcut,
    // AI 配置
    aiEnabled,
    aiProvider,
    aiApiKey,
    aiBaseUrl,
    aiModel,
    aiMaxTokens,
    aiTemperature,
    aiReasoningEnabled,
    aiCustomProviders,
    saveCustomProviders,
    saveCustomProvider,
    deleteCustomProvider,
    isLoading,
    isLoaded,
    loadSettings,
    updateSetting,
    updateGlobalShortcut,
  };
});
