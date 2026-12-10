// @author ixxxxoooo
// 超级面板设置 — 触发方式、外观、常用工具管理

import type { Component, ComputedRef, Ref } from 'vue';
import type { AccessibilityStatus } from '@/services/tauri';
import { computed, onMounted, ref } from 'vue';
import {
  getAccessibilityStatus,
  getSuperPanelEnabled,
  getSuperPanelMiddleClickEnabled,
  getSuperPanelMouseEnabled,
  getSuperPanelMouseThreshold,
  openAccessibilitySettings,
  requestAccessibilityPermission,
  setSuperPanelEnabled,
  setSuperPanelMiddleClickEnabled,
  setSuperPanelMouseEnabled,
  setSuperPanelMouseThreshold,
} from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';
import { getPluginIconComponent } from '@/utils/pluginIcons';

export interface UseSuperPanelSettingsReturn {
  settingsStore: ReturnType<typeof useSettingsStore>
  superPanelEnabled: Ref<boolean>
  superPanelMouseEnabled: Ref<boolean>
  superPanelMouseThreshold: Ref<number>
  superPanelMiddleClickEnabled: Ref<boolean>
  accessibilityGranted: Ref<boolean>
  accessibilityStatus: Ref<AccessibilityStatus | null>
  clearRecentSuccess: Ref<boolean>
  selectedToolToAdd: Ref<string>
  resetQuickToolsSuccess: Ref<boolean>
  activeQuickTools: ComputedRef<Array<{ id: string, name: string, icon: string }>>
  availableToolsToAdd: ComputedRef<ReturnType<typeof usePluginsStore>['plugins']>
  availableToolSelectOptions: ComputedRef<Array<{ value: string, label: string }>>
  toggleSuperPanel: (enabled: boolean) => Promise<void>
  toggleSuperPanelMouse: (enabled: boolean) => Promise<void>
  toggleSuperPanelMiddleClick: (enabled: boolean) => Promise<void>
  updateMouseThreshold: (value: number) => Promise<void>
  handleRequestAccessibility: () => Promise<void>
  refreshAccessibilityStatus: () => Promise<void>
  handleOpenAccessibilitySettings: () => Promise<void>
  handleClearRecentUsage: () => Promise<void>
  updateSuperPanelOpacity: (val: number) => Promise<void>
  updateSuperPanelBlur: (val: number) => Promise<void>
  toggleSuperPanelShowRecents: (enabled: boolean) => Promise<void>
  toggleSuperPanelShowClipboard: (enabled: boolean) => Promise<void>
  moveQuickToolUp: (index: number) => Promise<void>
  moveQuickToolDown: (index: number) => Promise<void>
  removeQuickTool: (id: string) => Promise<void>
  addQuickTool: () => Promise<void>
  resetDefaultQuickTools: () => Promise<void>
  handleSetSuperPanelShortcut: (shortcut: string) => Promise<void>
  getPluginIcon: (iconName: string) => Component
}

export function useSuperPanelSettings(): UseSuperPanelSettingsReturn {
  const settingsStore = useSettingsStore();
  const pluginsStore = usePluginsStore();

  // ─── 超级面板配置状态 ───
  const superPanelEnabled = ref(true);
  const superPanelMouseEnabled = ref(true);
  const superPanelMouseThreshold = ref(450);
  const superPanelMiddleClickEnabled = ref(false);
  const accessibilityGranted = ref(true);
  /** 辅助功能诊断详情（路径不一致时用于提示） */
  const accessibilityStatus = ref<AccessibilityStatus | null>(null);

  /** 加载超级面板配置 */
  async function loadSuperPanelConfig(): Promise<void> {
    try {
      superPanelEnabled.value = await getSuperPanelEnabled();
      superPanelMouseEnabled.value = await getSuperPanelMouseEnabled();
      superPanelMouseThreshold.value = await getSuperPanelMouseThreshold();
      superPanelMiddleClickEnabled.value = await getSuperPanelMiddleClickEnabled();
      await refreshAccessibilityStatus();
    }
    catch (e) {
      logger.error('super-panel-settings', '加载超级面板配置失败', e);
    }
  }

  /** 切换超级面板总开关（失败时回滚界面状态） */
  async function toggleSuperPanel(enabled: boolean): Promise<void> {
    const previous = superPanelEnabled.value;
    superPanelEnabled.value = enabled;
    try {
      await setSuperPanelEnabled(enabled);
    }
    catch (e) {
      superPanelEnabled.value = previous;
      logger.error('super-panel-settings', '设置超级面板总开关失败', e);
    }
  }

  /** 切换鼠标长按触发开关 */
  async function toggleSuperPanelMouse(enabled: boolean): Promise<void> {
    superPanelMouseEnabled.value = enabled;
    try {
      await setSuperPanelMouseEnabled(enabled);
    }
    catch (e) {
      logger.error('super-panel-settings', '设置超级面板鼠标触发失败', e);
    }
  }

  /** 切换鼠标中键触发开关 */
  async function toggleSuperPanelMiddleClick(enabled: boolean): Promise<void> {
    superPanelMiddleClickEnabled.value = enabled;
    try {
      await setSuperPanelMiddleClickEnabled(enabled);
    }
    catch (e) {
      logger.error('super-panel-settings', '设置超级面板中键触发失败', e);
    }
  }

  /** 更新鼠标长按阈值 */
  async function updateMouseThreshold(value: number): Promise<void> {
    superPanelMouseThreshold.value = value;
    try {
      await setSuperPanelMouseThreshold(value);
    }
    catch (e) {
      logger.error('super-panel-settings', '设置超级面板阈值失败', e);
    }
  }

  /** 请求辅助功能权限 */
  async function handleRequestAccessibility(): Promise<void> {
    try {
      const granted = await requestAccessibilityPermission();
      accessibilityGranted.value = granted;
      await refreshAccessibilityStatus();
    }
    catch (e) {
      logger.error('super-panel-settings', '请求辅助功能权限失败', e);
    }
  }

  /** 刷新权限状态（含可执行路径诊断） */
  async function refreshAccessibilityStatus(): Promise<void> {
    try {
      const status = await getAccessibilityStatus();
      accessibilityStatus.value = status;
      accessibilityGranted.value = status.trusted;
    }
    catch (e) {
      logger.error('super-panel-settings', '检查权限失败', e);
    }
  }

  /** 打开系统辅助功能设置 */
  async function handleOpenAccessibilitySettings(): Promise<void> {
    try {
      await openAccessibilitySettings();
    }
    catch (e) {
      logger.error('super-panel-settings', '打开辅助功能设置失败', e);
    }
  }

  /** 清空最近使用记录 */
  const clearRecentSuccess = ref(false);
  async function handleClearRecentUsage(): Promise<void> {
    try {
      await settingsStore.updateSetting('recent_usage', '[]');
      clearRecentSuccess.value = true;
      setTimeout(() => {
        clearRecentSuccess.value = false;
      }, 2500);
    }
    catch (e) {
      logger.error('super-panel-settings', '清空最近使用记录失败', e);
    }
  }

  /** 更新面板不透明度 */
  async function updateSuperPanelOpacity(val: number): Promise<void> {
    await settingsStore.updateSetting('super_panel_opacity', String(val));
  }

  /** 更新背景模糊度 */
  async function updateSuperPanelBlur(val: number): Promise<void> {
    await settingsStore.updateSetting('super_panel_blur', String(val));
  }

  /** 切换最近使用展示开关 */
  async function toggleSuperPanelShowRecents(enabled: boolean): Promise<void> {
    await settingsStore.updateSetting('super_panel_show_recents', String(enabled));
  }

  /** 切换剪贴板预览卡片展示开关 */
  async function toggleSuperPanelShowClipboard(enabled: boolean): Promise<void> {
    await settingsStore.updateSetting('super_panel_show_clipboard', String(enabled));
  }

  // ── 超级面板常用工具管理 ──
  const selectedToolToAdd = ref('');
  const resetQuickToolsSuccess = ref(false);

  /** 获取当前配置的常用工具完整列表（含插件信息） */
  const activeQuickTools = computed(() => {
    return settingsStore.superPanelQuickTools.map((id) => {
      const plugin = pluginsStore.plugins.find(p => p.id === id);
      return {
        id,
        name: plugin?.name || id,
        icon: plugin?.icon || 'puzzle',
      };
    });
  });

  /** 可供添加到常用的候选插件列表（排除已添加项） */
  const availableToolsToAdd = computed(() => {
    const currentSet = new Set(settingsStore.superPanelQuickTools);
    return pluginsStore.plugins.filter(p => !currentSet.has(p.id));
  });

  /** AppSelect 选项（预计算，避免模板内 .map()） */
  const availableToolSelectOptions = computed(() =>
    availableToolsToAdd.value.map(p => ({ value: p.id, label: `${p.name} (${p.id})` })),
  );

  /** 上移常用工具 */
  async function moveQuickToolUp(index: number): Promise<void> {
    if (index <= 0)
      return;
    const list = [...settingsStore.superPanelQuickTools];
    const [item] = list.splice(index, 1);
    list.splice(index - 1, 0, item);
    await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
  }

  /** 下移常用工具 */
  async function moveQuickToolDown(index: number): Promise<void> {
    if (index >= settingsStore.superPanelQuickTools.length - 1)
      return;
    const list = [...settingsStore.superPanelQuickTools];
    const [item] = list.splice(index, 1);
    list.splice(index + 1, 0, item);
    await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
  }

  /** 移除常用工具 */
  async function removeQuickTool(id: string): Promise<void> {
    if (settingsStore.superPanelQuickTools.length <= 1)
      return;
    const list = settingsStore.superPanelQuickTools.filter(t => t !== id);
    await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
  }

  /** 添加常用工具 */
  async function addQuickTool(): Promise<void> {
    if (!selectedToolToAdd.value)
      return;
    const list = [...settingsStore.superPanelQuickTools, selectedToolToAdd.value];
    await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
    selectedToolToAdd.value = '';
  }

  /** 恢复默认常用工具 */
  async function resetDefaultQuickTools(): Promise<void> {
    const defaults = [
      'screenshot',
      'clipboard-history',
      'translator',
      'ai-chat',
      'memo',
      'calc-pad',
      'system-info',
      'json-formatter',
    ];
    await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(defaults));
    resetQuickToolsSuccess.value = true;
    setTimeout(() => {
      resetQuickToolsSuccess.value = false;
    }, 2500);
  }

  /** 更新超级面板快捷键 */
  async function handleSetSuperPanelShortcut(shortcut: string): Promise<void> {
    try {
      await settingsStore.updateSuperPanelShortcut(shortcut);
    }
    catch (e) {
      logger.error('super-panel-settings', '设置超级面板快捷键失败', e);
    }
  }

  /** 获取插件图标组件 */
  function getPluginIcon(iconName: string): Component {
    return getPluginIconComponent(iconName);
  }

  onMounted(() => {
    void loadSuperPanelConfig();
  });

  return {
    settingsStore,
    superPanelEnabled,
    superPanelMouseEnabled,
    superPanelMouseThreshold,
    superPanelMiddleClickEnabled,
    accessibilityGranted,
    accessibilityStatus,
    clearRecentSuccess,
    selectedToolToAdd,
    resetQuickToolsSuccess,
    activeQuickTools,
    availableToolsToAdd,
    availableToolSelectOptions,
    toggleSuperPanel,
    toggleSuperPanelMouse,
    toggleSuperPanelMiddleClick,
    updateMouseThreshold,
    handleRequestAccessibility,
    refreshAccessibilityStatus,
    handleOpenAccessibilitySettings,
    handleClearRecentUsage,
    updateSuperPanelOpacity,
    updateSuperPanelBlur,
    toggleSuperPanelShowRecents,
    toggleSuperPanelShowClipboard,
    moveQuickToolUp,
    moveQuickToolDown,
    removeQuickTool,
    addQuickTool,
    resetDefaultQuickTools,
    handleSetSuperPanelShortcut,
    getPluginIcon,
  };
}
