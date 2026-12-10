// @author ixxxxoooo
// Tauri 命令桥接层（barrel re-export）

export type { WordDefinition } from './tauri/tauri-background';

export { dictLookup, stopBackgroundTasks } from './tauri/tauri-background';

export { getClipboardHistory } from './tauri/tauri-clipboard';

export {
  disablePlugin,
  enablePlugin,
  getDefaultPluginItems,
  getPluginBasePath,
  getPlugins,
  getRecentUsage,
  installThirdPartyPlugin,
  matchContentAll,
  matchFiles,
  matchImage,
  pickPluginDirectory,
  reinstallPlugin,
  uninstallPlugin,
} from './tauri/tauri-plugins';

export { getAppIcon, openApp, searchFiles, searchItems } from './tauri/tauri-search';

export { getAllSettings, setSetting } from './tauri/tauri-settings';

export type { AccessibilityStatus, SmartPreview } from './tauri/tauri-super-panel';
export {
  getAccessibilityStatus,
  getSuperPanelEnabled,
  getSuperPanelMiddleClickEnabled,
  getSuperPanelMouseEnabled,
  getSuperPanelMouseThreshold,
  openAccessibilitySettings,
  pasteAndReplaceText,
  requestAccessibilityPermission,
  setSuperPanelEnabled,
  setSuperPanelMiddleClickEnabled,
  setSuperPanelMouseEnabled,
  setSuperPanelMouseThreshold,
} from './tauri/tauri-super-panel';

export type { UnitConvertResult } from './tauri/tauri-tools';
export { calculate, convertUnits } from './tauri/tauri-tools';

export type { UpdateErrorStage, UpdatePhase, UpdateState } from './tauri/tauri-update';
export { applyUpdate, checkForUpdate, downloadUpdate, getUpdateState } from './tauri/tauri-update';
export { getPluginShortcuts, hideWindow, setLauncherShortcut, setPluginShortcut } from './tauri/tauri-window';
